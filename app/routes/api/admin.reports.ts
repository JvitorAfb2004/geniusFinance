import type { LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { desc, eq } from "drizzle-orm";
import { requireAuth, isSuperadmin } from "~/lib/api-helpers.server";
import { db } from "~/db/index.server";
import { reports } from "~/db/schema";
import { escapeHtml, sendEmail } from "~/services/email.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireAuth(request);
  if (!isSuperadmin(user)) {
    return Response.json({ error: "restrito" }, { status: 403 });
  }
  const rows = await db.select().from(reports).orderBy(desc(reports.createdAt));
  return Response.json({
    success: true,
    data: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() })),
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const user = await requireAuth(request);
  if (!isSuperadmin(user)) {
    return Response.json({ error: "restrito" }, { status: 403 });
  }

  if (request.method === "PUT") {
    const body = await request.json();
    const reportId = body.id;
    if (!reportId) return Response.json({ error: "id obrigatorio" }, { status: 400 });

    const update: Partial<typeof reports.$inferInsert> = { updatedAt: new Date() };
    if (body.status) update.status = body.status;
    if (body.adminNotes !== undefined) update.adminNotes = body.adminNotes;
    const [row] = await db.update(reports).set(update).where(eq(reports.id, reportId)).returning();

    if (body.status && row?.reporterEmail) {
      sendEmail(
        [row.reporterEmail],
        `Report atualizado: ${escapeHtml(body.status)}`,
        `<p>Seu report <strong>"${escapeHtml(row.title || "")}"</strong> foi atualizado para: <strong>${escapeHtml(body.status)}</strong></p>`,
      ).catch(() => {});
    }
    return Response.json({ success: true });
  }

  return Response.json({ error: "metodo nao suportado" }, { status: 405 });
}
