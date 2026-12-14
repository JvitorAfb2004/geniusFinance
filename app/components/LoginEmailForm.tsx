import React, { useEffect, useState } from "react";
import { Link, useFetcher } from "react-router";
import { Eye, EyeOff } from "lucide-react";

type LoginMode = "login" | "register";

const REMEMBERED_EMAIL_KEY = "gh_remembered_email";

function readRememberedEmail(): string {
  try {
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem(REMEMBERED_EMAIL_KEY) || "";
  } catch {
    return "";
  }
}

function persistRememberedEmail(email: string, remember: boolean) {
  try {
    if (remember) window.localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
    else window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
  } catch {
    // ignore local storage errors
  }
}

interface LoginEmailFormProps {
  termsAccepted: boolean;
  onTermsChange: (accepted: boolean) => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
}

interface ActionData {
  error?: string;
  success?: boolean;
}

export function LoginEmailForm({
  termsAccepted,
  onTermsChange,
  onOpenTerms,
  onOpenPrivacy,
}: LoginEmailFormProps) {
  const fetcher = useFetcher<ActionData>();
  const [mode, setMode] = useState<LoginMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [rememberAccount, setRememberAccount] = useState(false);
  const [password, setPassword] = useState("");

  useEffect(() => {
    const saved = readRememberedEmail();
    if (!saved) return;
    setEmail((prev) => prev || saved);
    setRememberAccount(true);
  }, []);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [clientError, setClientError] = useState("");

  const isSubmitting = fetcher.state === "submitting" || fetcher.state === "loading";
  const errorMessage = clientError || fetcher.data?.error || "";

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    setClientError("");

    if (!termsAccepted) {
      event.preventDefault();
      setClientError("Você precisa aceitar os Termos de Uso e Política de Privacidade.");
      return;
    }

    if (mode === "register" && password !== confirmPassword) {
      event.preventDefault();
      setClientError("As senhas não conferem.");
      return;
    }

    if (mode === "login") {
      persistRememberedEmail(email.trim().toLowerCase(), rememberAccount);
    }
  };

  return (
    <div>
      <div className="flex gap-1 mb-5 p-1 bg-[#f6f7f9] rounded-full">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setClientError("");
          }}
          className={`flex-1 px-4 py-2 rounded-full cursor-pointer text-sm font-semibold transition-colors ${
            mode === "login"
              ? "bg-[#1a1d21] text-white"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          Entrar
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("register");
            setClientError("");
          }}
          className={`flex-1 px-4 py-2 rounded-full cursor-pointer text-sm font-semibold transition-colors ${
            mode === "register"
              ? "bg-[#1a1d21] text-white"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          Criar conta
        </button>
      </div>

      <fetcher.Form method="post" onSubmit={handleSubmit} className="flex flex-col gap-4">
        <input type="hidden" name="intent" value={mode} />
        <input type="hidden" name="termsAccepted" value={termsAccepted ? "true" : "false"} />

        {mode === "register" && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-name" className="text-[13px] text-text-secondary">
              Nome completo
            </label>
            <input
              id="login-name"
              name="name"
              type="text"
              placeholder="Nome completo"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full h-12 px-4 border border-[#e5e7eb] rounded-xl text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-[#1a1d21] transition-colors bg-white"
            />
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="login-email" className="text-[13px] text-text-secondary">
            E-mail
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full h-12 px-4 border border-[#e5e7eb] rounded-xl text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-[#1a1d21] transition-colors bg-white"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="login-password" className="text-[13px] text-text-secondary">
            Senha
          </label>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              placeholder="Senha"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={mode === "register" ? 8 : undefined}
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

        {mode === "login" && (
          <div className="flex items-center justify-between gap-2 -mt-1">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberAccount}
                onChange={(e) => setRememberAccount(e.target.checked)}
                className="w-4 h-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
              />
              <span className="text-xs text-text-secondary">Lembrar conta</span>
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-text-secondary hover:text-text-primary hover:underline"
            >
              Esqueci minha senha
            </Link>
          </div>
        )}

        {mode === "register" && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-confirm" className="text-[13px] text-text-secondary">
              Confirmar senha
            </label>
            <input
              id="login-confirm"
              type={showPassword ? "text" : "password"}
              placeholder="Confirmar senha"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={mode === "register" ? 8 : undefined}
              className="w-full h-12 px-4 border border-[#e5e7eb] rounded-xl text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-[#1a1d21] transition-colors bg-white"
            />
          </div>
        )}

        <label
          className={`flex items-start gap-2 cursor-pointer mt-1 p-2 rounded-lg transition-colors ${
            !termsAccepted && errorMessage ? "bg-red-50 border border-red-200" : ""
          }`}
        >
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => onTermsChange(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-border text-primary focus:ring-primary cursor-pointer shrink-0"
          />
          <span
            className={`text-xs leading-relaxed select-none text-left ${
              !termsAccepted && errorMessage
                ? "text-red-600 font-medium"
                : "text-text-secondary"
            }`}
          >
            Li e concordo com os{" "}
            <span
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenTerms();
              }}
              className="text-primary font-medium cursor-pointer hover:underline"
            >
              Termos de Uso
            </span>{" "}
            e a{" "}
            <span
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenPrivacy();
              }}
              className="text-primary font-medium cursor-pointer hover:underline"
            >
              Política de Privacidade
            </span>
          </span>
        </label>

        {errorMessage && <p className="text-xs text-red-500 -mt-1 mb-1">{errorMessage}</p>}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full h-12 px-4 bg-[#1a1d21] hover:opacity-90 text-white rounded-xl cursor-pointer text-sm font-semibold disabled:opacity-50 transition-opacity mt-1"
        >
          {isSubmitting && (
            <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-1" />
          )}
          {isSubmitting
            ? "Processando..."
            : mode === "register"
            ? "Criar conta"
            : "Entrar"}
        </button>
      </fetcher.Form>
    </div>
  );
}
