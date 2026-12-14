const RESEND_API_KEY = process.env.RESEND_API_KEY;
const RESEND_FROM = process.env.RESEND_FROM || "CESST Finance <onboarding@geniusfinance.app>";

export async function sendWelcomeEmail(email: string, displayName: string) {
  if (!RESEND_API_KEY) {
    console.log("[welcome] RESEND_API_KEY not set");
    return { skipped: true };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: RESEND_FROM,
      to: [email],
      subject: "Bem-vindo ao CESST Finance!",
      html: `<p>Olá ${displayName || "!"}</p><p>Seu trial de 7 dias começou.</p>`,
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    console.error("[welcome] erro:", res.status, err.slice(0, 300));
    throw new Error("falha ao enviar email");
  }
  return { ok: true };
}

export function escapeHtml(str: string) {
  return String(str).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c
  );
}

export async function sendPasswordResetEmail(email: string, displayName: string, resetUrl: string) {
  const safeName = escapeHtml(displayName || "olá");
  const safeUrl = escapeHtml(resetUrl);
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1a1d21">
      <h2 style="margin:0 0 16px">Redefinir senha — CESST Finance</h2>
      <p>Olá, ${safeName}.</p>
      <p>Recebemos uma solicitação para redefinir a senha da sua conta.</p>
      <p style="margin:24px 0">
        <a href="${safeUrl}" style="background:#1a1d21;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">
          Criar nova senha
        </a>
      </p>
      <p>Ou copie e cole este link no navegador:</p>
      <p style="word-break:break-all">${safeUrl}</p>
      <p style="color:#666;font-size:13px">O link é válido por 1 hora e só pode ser usado uma vez. Se você não solicitou esta alteração, ignore este e-mail.</p>
    </div>
  `;
  return sendEmail([email], "Redefinição de senha — CESST Finance", html);
}

export async function sendEmail(to: string[], subject: string, html: string) {
  if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY nao configurada");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: RESEND_FROM, to, subject, html }),
  });
  if (!res.ok) {
    const err = await res.text();
    console.error("[email] erro:", res.status, err.slice(0, 300));
    throw new Error("falha ao enviar email");
  }
  return { ok: true };
}
