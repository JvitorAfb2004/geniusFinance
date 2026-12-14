import type { ActionFunctionArgs } from "react-router";
import crypto from "node:crypto";
import { createTransparentPix } from "~/services/abacate.server";
import {
  applySubscriptionEvent,
  getSubscriptionByEmail,
  isWebhookEventProcessed,
  markWebhookEventProcessed,
} from "~/services/subscription-store.server";

const ABACATE_PUBLIC_HMAC_KEY = process.env.ABACATE_PUBLIC_HMAC_KEY || "";

function verifyAbacateSignature(rawBody: string, sig: string): boolean {
  if (!sig) return false;
  const expected = crypto
    .createHmac("sha256", ABACATE_PUBLIC_HMAC_KEY)
    .update(Buffer.from(rawBody, "utf8"))
    .digest("base64");
  const received = Buffer.from(sig);
  const expectedBuffer = Buffer.from(expected);
  return expectedBuffer.length === received.length && crypto.timingSafeEqual(expectedBuffer, received);
}

export async function action({ request }: ActionFunctionArgs) {
  if (!ABACATE_PUBLIC_HMAC_KEY) {
    console.error("[webhook/abacate] ABACATE_PUBLIC_HMAC_KEY is not configured; refusing the request");
    return Response.json({ error: "webhook não configurado" }, { status: 500 });
  }

  const rawBody = await request.text();

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(rawBody || "{}");
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }

  const eventId = String(event?.id ?? "");
  if (!eventId || !event?.event) {
    return Response.json({ error: "payload inválido" }, { status: 400 });
  }

  const sigHeader =
    request.headers.get("x-webhook-signature") || request.headers.get("x-abacate-signature") || "";
  if (!verifyAbacateSignature(rawBody, sigHeader)) {
    return Response.json({ error: "assinatura inválida" }, { status: 401 });
  }

  // Fast path only: the event is marked as processed after the work succeeds,
  // so a failure never turns a retry into a silently lost payment.
  if (await isWebhookEventProcessed(eventId)) {
    return Response.json({ success: true, deduplicated: true });
  }

  const eventData = (event.data as Record<string, unknown>) || {};
  const eventMetadata = (eventData.metadata as Record<string, unknown>) || {};
  const eventCustomer = (eventData.customer as Record<string, unknown>) || {};
  const eventEmail = String(eventMetadata.userEmail || eventCustomer.email || "").trim().toLowerCase();

  const ignore = async () => {
    await markWebhookEventProcessed(eventId);
    return Response.json({ success: true, ignored: true });
  };

  if (!eventEmail) return ignore();

  const previous = await getSubscriptionByEmail(eventEmail);
  if (!previous) return ignore();

  const now = new Date().toISOString();
  const eventType = event.event as string;
  const previousData = previous as unknown as Record<string, unknown>;

  try {
    if (eventType === "subscription.completed" || eventType === "transparent.completed") {
      await applySubscriptionEvent(
        eventEmail,
        {
          ...previousData,
          status: "active",
          pendingPix: null,
          currentPeriodStart: now,
          currentPeriodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
          updatedAt: now,
        },
        {
          eventId,
          userEmail: eventEmail,
          type: "payment_paid",
          amount: eventData.amount || previousData.totalAmount || 0,
          status: "PAID",
          createdAt: now,
        },
      );
    } else if (eventType === "subscription.renewed") {
      let newPendingPix = previousData.pendingPix || null;
      if (previousData.paymentMethod === "PIX" && previousData.totalAmount) {
        // Do not mark a renewal as active when the new charge could not be created.
        const pix = await createTransparentPix({
          amount: previousData.totalAmount,
          description: "CESST Finance - Renovação",
          customer: { email: eventEmail },
          expiresIn: 3600,
          metadata: { userEmail: eventEmail },
        });
        newPendingPix = { id: pix.id, brCode: pix.brCode, brCodeBase64: pix.brCodeBase64, expiresAt: pix.expiresAt };
      }
      await applySubscriptionEvent(
        eventEmail,
        {
          ...previousData,
          status: "active",
          pendingPix: newPendingPix,
          currentPeriodStart: now,
          currentPeriodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
          updatedAt: now,
        },
        {
          eventId,
          userEmail: eventEmail,
          type: "payment_paid",
          amount: eventData.amount || previousData.totalAmount || 0,
          status: "PAID",
          createdAt: now,
        },
      );
    } else if (eventType === "subscription.cancelled") {
      await applySubscriptionEvent(
        eventEmail,
        { ...previousData, status: "cancelled", canceledAt: now, updatedAt: now },
        {
          eventId,
          userEmail: eventEmail,
          type: "subscription_cancelled",
          amount: previousData.totalAmount || 0,
          status: "CANCELLED",
          createdAt: now,
        },
      );
    } else if (eventType === "subscription.past_due") {
      await applySubscriptionEvent(
        eventEmail,
        { ...previousData, status: "past_due", updatedAt: now },
        {
          eventId,
          userEmail: eventEmail,
          type: "payment_failed",
          amount: previousData.totalAmount || 0,
          status: "FAILED",
          createdAt: now,
        },
      );
    }
  } catch (error) {
    console.error("[webhook/abacate] failed to process event", { eventId, eventType, error });
    return Response.json({ error: "falha ao processar evento" }, { status: 500 });
  }

  await markWebhookEventProcessed(eventId);
  return Response.json({ success: true });
}
