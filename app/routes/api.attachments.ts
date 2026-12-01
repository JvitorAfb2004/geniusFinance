import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { requireUserId } from "~/services/auth-direct.server";
import { resolveAccountId, scopeFromInput } from "~/services/finance-repo.server";
import { deleteAttachment, listAttachments, readAttachment, saveAttachment } from "~/services/attachments.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const userId = await requireUserId(request);
  const url = new URL(request.url);
  const accountId = await resolveAccountId(userId, scopeFromInput(url.searchParams.get("scopeType"), url.searchParams.get("accountId")));

  const fileId = url.searchParams.get("file");
  if (fileId) {
    const file = await readAttachment(accountId, fileId);
    if (!file) return Response.json({ error: "arquivo não encontrado" }, { status: 404 });
    return new Response(file.content, {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `inline; filename="${encodeURIComponent(file.filename)}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const transactionRef = url.searchParams.get("transactionRef") ?? "";
  return Response.json({ ok: true, data: await listAttachments(accountId, transactionRef) });
}

export async function action({ request }: ActionFunctionArgs) {
  const userId = await requireUserId(request);
  const url = new URL(request.url);
  const accountId = await resolveAccountId(userId, scopeFromInput(url.searchParams.get("scopeType"), url.searchParams.get("accountId")));

  if (request.method === "DELETE") {
    const body = await request.json();
    const removed = await deleteAttachment(accountId, String(body.id ?? ""));
    return Response.json({ ok: removed });
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const transactionRef = String(formData.get("transactionRef") ?? "");
  if (!(file instanceof File) || !transactionRef) {
    return Response.json({ ok: false, error: "arquivo e transactionRef são obrigatórios" }, { status: 400 });
  }
  if (file.size > 15 * 1024 * 1024) {
    return Response.json({ ok: false, error: "arquivo maior que 15MB" }, { status: 400 });
  }

  const created = await saveAttachment(accountId, transactionRef, file);
  return Response.json({ ok: true, data: created });
}
