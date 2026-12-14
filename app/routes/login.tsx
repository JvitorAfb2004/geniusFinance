import { useEffect, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { data, redirect, useSearchParams } from "react-router";
import { eq } from "drizzle-orm";
import { db } from "~/db/index.server";
import { users } from "~/db/schema/users";
import { accounts, accountMembers } from "~/db/schema/accounts";
import {
  authenticateUser,
  createUserSession,
  getUserId,
  hashPassword,
} from "~/services/auth-direct.server";
import { LoginEmailForm } from "~/components/LoginEmailForm";
import { LoginVisualPanel } from "~/components/LoginVisualPanel";
import LegalModal from "~/components/LegalModal";
import { TERMOS_DE_USO } from "~/lib/termos-de-uso";
import { POLITICA_PRIVACIDADE } from "~/lib/politica-privacidade";
import { getLoginRedirectPath } from "~/lib/authRedirect";
import { isValidEmail } from "~/lib/validation";
import { isUniqueViolation } from "~/lib/errors";

const TERMS_KEY = "gh_terms_accepted";

export async function loader({ request }: LoaderFunctionArgs) {
  const userId = await getUserId(request);
  if (userId) {
    const url = new URL(request.url);
    const redirectPath = getLoginRedirectPath(url.searchParams.get("redirect"));
    return redirect(redirectPath);
  }
  return null;
}

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const termsAccepted = formData.get("termsAccepted");
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const name = String(formData.get("name") || "").trim();

  const url = new URL(request.url);
  const redirectPath = getLoginRedirectPath(url.searchParams.get("redirect"));

  if (termsAccepted !== "true") {
    return data(
      { error: "Você precisa aceitar os Termos de Uso e Política de Privacidade." },
      { status: 400 }
    );
  }

  if (intent === "login") {
    if (!email || !password) {
      return data(
        { error: "Email ou senha incorretos." },
        { status: 400 }
      );
    }

    const user = await authenticateUser(email, password);
    if (!user) {
      return data(
        { error: "Email ou senha incorretos." },
        { status: 400 }
      );
    }

    return createUserSession(user.id, redirectPath);
  }

  if (intent === "register") {
    if (!name) {
      return data(
        { error: "Nome completo é obrigatório." },
        { status: 400 }
      );
    }

    if (!email) {
      return data(
        { error: "Email é obrigatório." },
        { status: 400 }
      );
    }

    if (!isValidEmail(email)) {
      return data(
        { error: "Informe um email válido." },
        { status: 400 }
      );
    }

    if (!password || password.length < 8) {
      return data(
        { error: "A senha deve ter no mínimo 8 caracteres." },
        { status: 400 }
      );
    }

    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existingUser) {
      return data(
        { error: "Este email já está em uso." },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(password);

    try {
      const newUser = await db.transaction(async (tx) => {
        const [createdUser] = await tx
          .insert(users)
          .values({
            name,
            email,
            passwordHash,
            role: "user",
          })
          .returning();

        const [account] = await tx
          .insert(accounts)
          .values({
            name: "Pessoal",
            type: "PERSONAL",
            ownerId: createdUser.id,
          })
          .returning();

        await tx.insert(accountMembers).values({
          accountId: account.id,
          userId: createdUser.id,
          role: "owner",
        });

        return createdUser;
      });

      return createUserSession(newUser.id, redirectPath);
    } catch (error) {
      // Concurrent registrations can pass the pre-check and hit the unique index.
      if (isUniqueViolation(error)) {
        return data({ error: "Este email já está em uso." }, { status: 400 });
      }
      throw error;
    }
  }

  return data({ error: "Ação inválida." }, { status: 400 });
}

export default function Login() {
  const [searchParams] = useSearchParams();
  const passwordReset = searchParams.get("reset") === "ok";
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [legalModal, setLegalModal] = useState<"terms" | "privacy" | null>(null);

  useEffect(() => {
    try {
      setTermsAccepted(localStorage.getItem(TERMS_KEY) === "true");
    } catch {
      // ignore local storage errors
    }
  }, []);

  const handleTermsChange = (accepted: boolean) => {
    setTermsAccepted(accepted);
    try {
      localStorage.setItem(TERMS_KEY, accepted ? "true" : "false");
    } catch {
      // ignore local storage errors
    }
  };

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
            <h1 className="mt-10 mb-8 text-3xl font-bold tracking-tight text-text-primary lg:mt-0">
              Acesse sua conta
            </h1>

            {passwordReset && (
              <p className="mb-5 rounded-xl border border-green-200 bg-green-50 p-3 text-xs text-green-800">
                Senha redefinida com sucesso. Faça login com a nova senha.
              </p>
            )}

            <LoginEmailForm
              termsAccepted={termsAccepted}
              onTermsChange={handleTermsChange}
              onOpenTerms={() => setLegalModal("terms")}
              onOpenPrivacy={() => setLegalModal("privacy")}
            />

            <p className="mt-8 text-center text-[0.7rem] text-text-muted font-medium tracking-wide">
              Projeto feito por{" "}
              <a
                href="https://jvitorafb.site/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
              >
                João Vitor
              </a>
            </p>
          </div>
        </div>
        <LoginVisualPanel />
      </div>

      {legalModal === "terms" && (
        <LegalModal
          title="Termos de Uso"
          content={TERMOS_DE_USO}
          onClose={() => setLegalModal(null)}
        />
      )}
      {legalModal === "privacy" && (
        <LegalModal
          title="Política de Privacidade"
          content={POLITICA_PRIVACIDADE}
          onClose={() => setLegalModal(null)}
        />
      )}
    </div>
  );
}
