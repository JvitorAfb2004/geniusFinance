import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { requireAuth } from "~/lib/api-helpers.server";
import { resolveAccountId, scopeFromInput } from "~/services/finance-repo.server";
import { deleteAttachment, listAttachments, readAttachment, saveAttachment } from "~/services/attachments.server";
import { isPublicError } from "~/lib/errors";

function scopeAccount(userId: string, url: URL): Promise<string> {
  return resolveAccountId(
    userId,
    scopeFromInput(url.searchParams.get("scopeType"), url.searchParams.get("accountId")),
  );
}

export async function loader({ request }: LoaderFunctionArgs) {
  const { uid: userId } = await requireAuth(request);
  const url = new URL(request.url);
  const accountId = await scopeAccount(userId, url);

  const fileId = url.searchParams.get("file");
  if (fileId) {
    const file = await readAttachment(accountId, fileId);
    if (!file) return Response.json({ error: "Arquivo não encontrado." }, { status: 404 });
    return new Response(file.content, {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const transactionRef = url.searchParams.get("transactionRef") ?? "";
  return Response.json({ ok: true, data: await listAttachments(accountId, transactionRef) });
}

export async function action({ request }: ActionFunctionArgs) {
  try {
    const { uid: userId } = await requireAuth(request);
    const url = new URL(request.url);
    const accountId = await scopeAccount(userId, url);

    if (request.method === "DELETE") {
      let body: { id?: unknown };
      try {
        body = (await request.json()) as { id?: unknown };
      } catch {
        return Response.json({ ok: false, error: "Corpo da requisição inválido." }, { status: 400 });
      }
      const removed = await deleteAttachment(accountId, String(body.id ?? ""));
      if (!removed) return Response.json({ ok: false, error: "Anexo não encontrado." }, { status: 404 });
      return Response.json({ ok: true });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const transactionRef = String(formData.get("transactionRef") ?? "");
    if (!(file instanceof File) || !transactionRef) {
      return Response.json(
        { ok: false, error: "Envie um arquivo e informe a transação." },
        { status: 400 },
      );
    }

    const created = await saveAttachment(accountId, transactionRef, file);
    return Response.json({ ok: true, data: created });
  } catch (error) {
    if (error instanceof Response) return error;
    if (isPublicError(error)) {
      return Response.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error("attachment upload failed", error);
    return Response.json(
      { ok: false, error: "Não foi possível salvar o anexo. Tente novamente." },
      { status: 500 },
    );
  }
}
