import type { LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { desc, eq } from "drizzle-orm";
import { requireAuth, isSuperadmin } from "~/lib/api-helpers.server";
import { db } from "~/db/index.server";
import { plans } from "~/db/schema";

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireAuth(request);
  if (!isSuperadmin(user)) {
    return Response.json({ error: "restrito" }, { status: 403 });
  }
  const rows = await db.select().from(plans).orderBy(desc(plans.createdAt));
  return Response.json({
    success: true,
    data: rows.map((row) => ({ ...row, basePrice: Number(row.basePrice) })),
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const user = await requireAuth(request);
  if (!isSuperadmin(user)) {
    return Response.json({ error: "restrito" }, { status: 403 });
  }
  const body = await request.json();

  if (request.method === "POST") {
    const [created] = await db
      .insert(plans)
      .values({
        name: body.name,
        basePrice: String(Number(body.basePrice || 0)),
        type: body.type || "PERSONAL",
        abacateProductId: body.abacateProductId || "",
        isPublic: body.isPublic !== false,
        assignedTo: body.assignedTo || null,
        createdBy: user.uid,
      })
      .returning({ id: plans.id });
    return Response.json({ success: true, data: { id: created.id } }, { status: 201 });
  }

  if (request.method === "PUT") {
    const planId = body.id;
    if (!planId) return Response.json({ error: "id obrigatorio" }, { status: 400 });
    const update: Partial<typeof plans.$inferInsert> = { updatedAt: new Date() };
    if (body.name !== undefined) update.name = body.name;
    if (body.basePrice !== undefined) update.basePrice = String(Number(body.basePrice));
    if (body.type !== undefined) update.type = body.type;
    if (body.abacateProductId !== undefined) update.abacateProductId = body.abacateProductId;
    if (body.isPublic !== undefined) update.isPublic = body.isPublic;
    if (body.assignedTo !== undefined) update.assignedTo = body.assignedTo;
    await db.update(plans).set(update).where(eq(plans.id, planId));
    return Response.json({ success: true });
  }

  if (request.method === "DELETE") {
    const planId = body.id;
    if (!planId) return Response.json({ error: "id obrigatorio" }, { status: 400 });
    await db.delete(plans).where(eq(plans.id, planId));
    return Response.json({ success: true });
  }

  return Response.json({ error: "metodo nao suportado" }, { status: 405 });
}
