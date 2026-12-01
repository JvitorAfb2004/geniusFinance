import type { LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { desc, eq } from "drizzle-orm";
import { requireAuth } from "~/lib/api-helpers.server";
import { db } from "~/db/index.server";
import { reports } from "~/db/schema";
import { escapeHtml, sendEmail } from "~/services/email.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const authUser = await requireAuth(request);
  const rows = await db
    .select()
    .from(reports)
    .where(eq(reports.reporterId, authUser.uid))
    .orderBy(desc(reports.createdAt));
  return Response.json({ success: true, data: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() })) });
}

export async function action({ request }: ActionFunctionArgs) {
  const authUser = await requireAuth(request);
  const body = await request.json();

  const [created] = await db
    .insert(reports)
    .values({
      type: body.type || "bug",
      title: body.title || "",
      description: body.description || "",
      severity: body.type === "bug" ? (body.severity || "medium") : null,
      screenshot: body.screenshot || null,
      module: body.module || null,
      reporterId: authUser.uid,
      reporterEmail: authUser.email,
      reporterName: authUser.displayName || authUser.email,
      status: "open",
    })
    .returning({ id: reports.id });

  const superadminEmail = process.env.SUPERADMIN_EMAIL;
  if (superadminEmail) {
    sendEmail(
      [superadminEmail],
      `Novo Report: ${escapeHtml(body.title || "Sem título")}`,
      `<p><strong>Tipo:</strong> ${escapeHtml(body.type || "bug")}</p><p><strong>Título:</strong> ${escapeHtml(body.title || "")}</p><p>${escapeHtml(body.description || "")}</p><p>Por: ${authUser.email}</p>`,
    ).catch(() => {});
  }

  return Response.json({ success: true, data: { id: created.id } }, { status: 201 });
}
