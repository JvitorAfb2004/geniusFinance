import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { data, Link, redirect, useActionData, useLoaderData } from "react-router";
import { Eye, EyeOff } from "lucide-react";
import { resetPasswordWithToken } from "~/lib/passwordReset.server";
import { LoginVisualPanel } from "~/components/LoginVisualPanel";

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  return { token: url.searchParams.get("token") || "" };
}

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const token = String(formData.get("token") || "");
  const password = String(formData.get("password") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (!token) {
    return data({ error: "Link inválido ou expirado. Solicite um novo link." }, { status: 400 });
  }
  if (!password || password.length < 8) {
    return data({ error: "A senha deve ter no mínimo 8 caracteres." }, { status: 400 });
  }
  if (password !== confirmPassword) {
    return data({ error: "As senhas não conferem." }, { status: 400 });
  }

  const changed = await resetPasswordWithToken(token, password);
  if (!changed) {
    return data({ error: "Link inválido ou expirado. Solicite um novo link." }, { status: 400 });
  }
  return redirect("/login?reset=ok");
}

export default function ResetPassword() {
  const { token } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ error?: string }>();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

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
              Criar nova senha
            </h1>
            <p className="mb-8 text-sm text-text-secondary">
              Escolha uma nova senha com pelo menos 8 caracteres.
            </p>

            {!token ? (
              <div className="flex flex-col gap-4">
                <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  Link inválido ou expirado. Solicite um novo link para redefinir sua senha.
                </p>
                <Link to="/forgot-password" className="text-sm font-semibold text-text-primary hover:underline">
                  Solicitar novo link
                </Link>
              </div>
            ) : (
              <form method="post" className="flex flex-col gap-4">
                <input type="hidden" name="token" value={token} />

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reset-password" className="text-[13px] text-text-secondary">
                    Nova senha
                  </label>
                  <div className="relative">
                    <input
                      id="reset-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Nova senha"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={8}
                      className="w-full h-12 px-4 pr-12 border border-[#e5e7eb] rounded-xl text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-[#1a1d21] transition-colors bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-text-muted hover:text-text-primary cursor-pointer transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reset-confirm" className="text-[13px] text-text-secondary">
                    Confirmar senha
                  </label>
                  <input
                    id="reset-confirm"
                    name="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    placeholder="Confirmar senha"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={8}
                    className="w-full h-12 px-4 border border-[#e5e7eb] rounded-xl text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-[#1a1d21] transition-colors bg-white"
                  />
                </div>

                {actionData?.error && <p className="text-xs text-red-500">{actionData.error}</p>}

                <button
                  type="submit"
                  className="w-full h-12 px-4 bg-[#1a1d21] hover:opacity-90 text-white rounded-xl cursor-pointer text-sm font-semibold transition-opacity"
                >
                  Salvar nova senha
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
