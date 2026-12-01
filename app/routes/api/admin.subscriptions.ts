import type { LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { eq } from "drizzle-orm";
import { requireAuth, isSuperadmin } from "~/lib/api-helpers.server";
import { getSubscriptionByEmail, getAllSubscriptions, setSubscriptionByEmail } from "~/services/subscription-store.server";
import { db } from "~/db/index.server";
import { plans } from "~/db/schema";

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireAuth(request);
  if (!isSuperadmin(user)) {
    return Response.json({ error: "restrito" }, { status: 403 });
  }
  const subs = await getAllSubscriptions();
  return Response.json({ success: true, data: subs });
}

export async function action({ request }: ActionFunctionArgs) {
  const user = await requireAuth(request);
  if (!isSuperadmin(user)) {
    return Response.json({ error: "restrito" }, { status: 403 });
  }
  const body = await request.json();

  if (request.method === "POST" && body.action === "assign") {
    const targetEmail = String(body.targetEmail || "").trim().toLowerCase();
    const planId = String(body.planId || "").trim();
    if (!targetEmail || !planId) {
      return Response.json({ error: "targetEmail e planId obrigatorios" }, { status: 400 });
    }
    const [plan] = await db.select().from(plans).where(eq(plans.id, planId)).limit(1);
    if (!plan) {
      return Response.json({ error: "plano nao encontrado" }, { status: 404 });
    }
    let periodEnd: string;
    if (body.indefinite) {
      periodEnd = new Date(Date.now() + 100 * 365 * 86400000).toISOString();
    } else if (body.endDate) {
      periodEnd = new Date(body.endDate).toISOString();
    } else if (body.durationMonths > 0) {
      periodEnd = new Date(Date.now() + body.durationMonths * 30 * 86400000).toISOString();
    } else {
      periodEnd = new Date(Date.now() + 30 * 86400000).toISOString();
    }
    const now = new Date().toISOString();
    await setSubscriptionByEmail(targetEmail, {
      status: "active",
      paymentMethod: null,
      items: [{ planId, quantity: 1, unitPrice: Number(plan.basePrice) }],
      totalAmount: Number(plan.basePrice),
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
      updatedAt: now,
    });
    return Response.json({ success: true });
  }

  if (request.method === "POST" && body.action === "revoke") {
    const targetEmail = String(body.targetEmail || "").trim().toLowerCase();
    const sub = await getSubscriptionByEmail(targetEmail);
    if (!sub) {
      return Response.json({ error: "assinatura nao encontrada" }, { status: 404 });
    }
    await setSubscriptionByEmail(targetEmail, {
      ...sub,
      status: "cancelled",
      canceledAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    return Response.json({ success: true });
  }

  return Response.json({ error: "acao invalida" }, { status: 400 });
}
