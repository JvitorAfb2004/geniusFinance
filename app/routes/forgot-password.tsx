import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { data, Link, redirect, useActionData } from "react-router";
import { eq } from "drizzle-orm";
import { db } from "~/db/index.server";
import { users } from "~/db/schema/users";
import { getUserId } from "~/services/auth-direct.server";
import { sendPasswordResetEmail } from "~/services/email.server";
import { createPasswordResetToken, hasRecentResetToken } from "~/lib/passwordReset.server";
import { getPublicOrigin } from "~/lib/publicOrigin";
import { isValidEmail } from "~/lib/validation";
import { LoginVisualPanel } from "~/components/LoginVisualPanel";

export async function loader({ request }: LoaderFunctionArgs) {
  const userId = await getUserId(request);
  if (userId) return redirect("/dashboard");
  return null;
}

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const email = String(formData.get("email") || "").trim().toLowerCase();

  if (!email || !isValidEmail(email)) {
    return data({ error: "Informe um email válido." }, { status: 400 });
  }

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (user && !(await hasRecentResetToken(user.id))) {
    try {
      const rawToken = await createPasswordResetToken(user.id);
      const resetUrl = `${getPublicOrigin(request)}/reset-password?token=${rawToken}`;
      await sendPasswordResetEmail(user.email, user.name, resetUrl);
    } catch (error) {
      console.error("[forgot-password] falha ao enviar email:", error instanceof Error ? error.message : error);
    }
  }

  // Always the same response so the form cannot be used to discover registered emails.
  return data({ sent: true });
}

export default function ForgotPassword() {
  const actionData = useActionData<{ error?: string; sent?: boolean }>();
  const [email, setEmail] = useState("");

  return (
    <div className="min-h-dvh flex bg-white p-4 sm:p-6 lg:p-0">
      <div className="w-full overflow-hidden bg-white lg:grid lg:min-h-dvh lg:grid-cols-[0.9fr_1.1fr]">
        <div className="flex items-center justify-center p-6 sm:p-10 lg:p-14">
          <div className="w-full max-w-md">
            <div className="lg:hidden flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-primary text-white text-base font-bold flex items-center justify-center shrink-0">
                C
              </span>
              <span className="font-bold tracking-tight text-lg text-text-primary">
                CESST Finance
              </span>
            </div>
            <h1 className="mt-10 mb-3 text-3xl font-bold tracking-tight text-text-primary lg:mt-0">
              Esqueci minha senha
            </h1>
            <p className="mb-8 text-sm text-text-secondary">
              Informe o e-mail da sua conta e enviaremos um link para criar uma nova senha.
            </p>

            {actionData?.sent ? (
              <div className="flex flex-col gap-4">
                <p className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                  Se este e-mail estiver cadastrado, você receberá um link para redefinir a senha em instantes. Verifique também a caixa de spam.
                </p>
                <Link to="/login" className="text-sm font-semibold text-text-primary hover:underline">
                  Voltar para o login
                </Link>
              </div>
            ) : (
              <form method="post" className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="forgot-email" className="text-[13px] text-text-secondary">
                    E-mail
                  </label>
                  <input
                    id="forgot-email"
                    name="email"
                    type="email"
                    placeholder="Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full h-12 px-4 border border-[#e5e7eb] rounded-xl text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-[#1a1d21] transition-colors bg-white"
                  />
                </div>

                {actionData?.error && <p className="text-xs text-red-500">{actionData.error}</p>}

                <button
                  type="submit"
                  className="w-full h-12 px-4 bg-[#1a1d21] hover:opacity-90 text-white rounded-xl cursor-pointer text-sm font-semibold transition-opacity"
                >
                  Enviar link
                </button>

                <Link to="/login" className="text-center text-sm text-text-secondary hover:text-text-primary hover:underline">
                  Voltar para o login
                </Link>
              </form>
            )}
          </div>
        </div>
        <LoginVisualPanel />
      </div>
    </div>
  );
}
