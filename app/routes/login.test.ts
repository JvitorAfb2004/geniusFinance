import { describe, expect, it, vi, beforeEach } from "vitest";
import { loader, action } from "./login";
import { authenticateUser, createUserSession, getUserId, hashPassword } from "~/services/auth-direct.server";
import { db } from "~/db/index.server";

vi.mock("~/services/auth-direct.server", () => ({
  authenticateUser: vi.fn(),
  createUserSession: vi.fn(),
  getUserId: vi.fn(),
  hashPassword: vi.fn(),
}));

vi.mock("~/db/index.server", () => ({
  db: {
    select: vi.fn(),
    insert: vi.fn(),
    transaction: vi.fn(),
  },
}));

type ActionDataResult = { data?: { error?: string }; init?: { status?: number } };

async function readActionResult(result: unknown): Promise<{ status: number; body: { error?: string } }> {
  if (result instanceof Response) {
    const text = await result.text();
    return { status: result.status, body: text ? JSON.parse(text) : {} };
  }
  const value = result as ActionDataResult;
  return { status: value.init?.status ?? 200, body: value.data ?? {} };
}

describe("routes/login SSR handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.transaction).mockImplementation(async (callback: any) => callback(db));
  });

  describe("loader", () => {
    it("redirects to default dashboard if authenticated", async () => {
      vi.mocked(getUserId).mockResolvedValue("user-1");

      const request = new Request("http://localhost:3000/login");
      const response = await loader({ request, params: {}, context: {} } as any);

      expect(response).toBeInstanceOf(Response);
      expect(response?.status).toBe(302);
      expect(response?.headers.get("Location")).toBe("/dashboard");
    });

    it("redirects to target redirect query param if authenticated", async () => {
      vi.mocked(getUserId).mockResolvedValue("user-1");

      const request = new Request("http://localhost:3000/login?redirect=%2Fconfiguracoes");
      const response = await loader({ request, params: {}, context: {} } as any);

      expect(response).toBeInstanceOf(Response);
      expect(response?.status).toBe(302);
      expect(response?.headers.get("Location")).toBe("/configuracoes");
    });

    it("returns null if not authenticated", async () => {
      vi.mocked(getUserId).mockResolvedValue(null);

      const request = new Request("http://localhost:3000/login");
      const result = await loader({ request, params: {}, context: {} } as any);

      expect(result).toBeNull();
    });
  });

  describe("action", () => {
    it("rejects if terms are not accepted", async () => {
      const formData = new FormData();
      formData.set("intent", "login");
      formData.set("email", "test@example.com");
      formData.set("password", "secret123");
      formData.set("termsAccepted", "false");

      const request = new Request("http://localhost:3000/login", {
        method: "POST",
        body: formData,
      });

      const { status, body } = await readActionResult(await action({ request, params: {}, context: {} } as any));

      expect(status).toBe(400);
      expect(body.error).toBe("Você precisa aceitar os Termos de Uso e Política de Privacidade.");
    });

    describe("intent === login", () => {
      it("returns 400 if credentials are wrong", async () => {
        vi.mocked(authenticateUser).mockResolvedValue(null);

        const formData = new FormData();
        formData.set("intent", "login");
        formData.set("email", "wrong@example.com");
        formData.set("password", "wrongpass");
        formData.set("termsAccepted", "true");

        const request = new Request("http://localhost:3000/login", {
          method: "POST",
          body: formData,
        });

        const { status, body } = await readActionResult(await action({ request, params: {}, context: {} } as any));

        expect(status).toBe(400);
        expect(body.error).toBe("Email ou senha incorretos.");
      });

      it("authenticates and creates user session", async () => {
        const mockUser = { id: "user-123" } as any;
        vi.mocked(authenticateUser).mockResolvedValue(mockUser);
        vi.mocked(createUserSession).mockResolvedValue(
          new Response(null, { status: 302, headers: { Location: "/dashboard" } })
        );

        const formData = new FormData();
        formData.set("intent", "login");
        formData.set("email", "user@example.com");
        formData.set("password", "password123");
        formData.set("termsAccepted", "true");

        const request = new Request("http://localhost:3000/login?redirect=%2Fdashboard", {
          method: "POST",
          body: formData,
        });

        const { status, body } = await readActionResult(await action({ request, params: {}, context: {} } as any));

        expect(authenticateUser).toHaveBeenCalledWith("user@example.com", "password123");
        expect(createUserSession).toHaveBeenCalledWith("user-123", "/dashboard");
        expect(status).toBe(302);
      });
    });

    describe("intent === register", () => {
      it("validates required name and password length", async () => {
        const formData = new FormData();
        formData.set("intent", "register");
        formData.set("name", "");
        formData.set("email", "user@example.com");
        formData.set("password", "123");
        formData.set("termsAccepted", "true");

        const request = new Request("http://localhost:3000/login", {
          method: "POST",
          body: formData,
        });

        const { status, body } = await readActionResult(await action({ request, params: {}, context: {} } as any));

        expect(status).toBe(400);
        expect(body.error).toBe("Nome completo é obrigatório.");
      });

      it("validates password length >= 8", async () => {
        const formData = new FormData();
        formData.set("intent", "register");
        formData.set("name", "Test User");
        formData.set("email", "user@example.com");
        formData.set("password", "12345");
        formData.set("termsAccepted", "true");

        const request = new Request("http://localhost:3000/login", {
          method: "POST",
          body: formData,
        });

        const { status, body } = await readActionResult(await action({ request, params: {}, context: {} } as any));

        expect(status).toBe(400);
        expect(body.error).toBe("A senha deve ter no mínimo 8 caracteres.");
      });

      it("rejects malformed emails before querying the database", async () => {
        const formData = new FormData();
        formData.set("intent", "register");
        formData.set("name", "Test User");
        formData.set("email", "email-invalido");
        formData.set("password", "12345678");
        formData.set("termsAccepted", "true");

        const request = new Request("http://localhost:3000/login", {
          method: "POST",
          body: formData,
        });

        const { status, body } = await readActionResult(await action({ request, params: {}, context: {} } as any));

        expect(status).toBe(400);
        expect(body.error).toBe("Informe um email válido.");
        expect(db.select).not.toHaveBeenCalled();
      });

      it("checks if email already exists", async () => {
        const limitMock = vi.fn().mockResolvedValue([{ id: "existing-id" }]);
        const whereMock = vi.fn().mockReturnValue({ limit: limitMock });
        const fromMock = vi.fn().mockReturnValue({ where: whereMock });
        vi.mocked(db.select).mockReturnValue({ from: fromMock } as any);

        const formData = new FormData();
        formData.set("intent", "register");
        formData.set("name", "Test User");
        formData.set("email", "existing@example.com");
        formData.set("password", "12345678");
        formData.set("termsAccepted", "true");

        const request = new Request("http://localhost:3000/login", {
          method: "POST",
          body: formData,
        });

        const { status, body } = await readActionResult(await action({ request, params: {}, context: {} } as any));

        expect(status).toBe(400);
        expect(body.error).toBe("Este email já está em uso.");
      });

      it("creates user, account, membership and creates session", async () => {
        const limitMock = vi.fn().mockResolvedValue([]);
        const whereMock = vi.fn().mockReturnValue({ limit: limitMock });
        const fromMock = vi.fn().mockReturnValue({ where: whereMock });
        vi.mocked(db.select).mockReturnValue({ from: fromMock } as any);

        vi.mocked(hashPassword).mockResolvedValue("hashed_pwd");

        const newUser = { id: "new-user-id", email: "new@example.com", name: "New User" };
        const newAccount = { id: "new-account-id", name: "Pessoal", type: "PERSONAL" };

        let insertCallCount = 0;
        vi.mocked(db.insert).mockImplementation(() => {
          insertCallCount++;
          if (insertCallCount === 1) {
            // users
            return {
              values: vi.fn().mockReturnValue({
                returning: vi.fn().mockResolvedValue([newUser]),
              }),
            } as any;
          } else if (insertCallCount === 2) {
            // accounts
            return {
              values: vi.fn().mockReturnValue({
                returning: vi.fn().mockResolvedValue([newAccount]),
              }),
            } as any;
          } else {
            // accountMembers
            return {
              values: vi.fn().mockResolvedValue([]),
            } as any;
          }
        });

        vi.mocked(createUserSession).mockResolvedValue(
          new Response(null, { status: 302, headers: { Location: "/dashboard" } })
        );

        const formData = new FormData();
        formData.set("intent", "register");
        formData.set("name", "New User");
        formData.set("email", "new@example.com");
        formData.set("password", "secret123");
        formData.set("termsAccepted", "true");

        const request = new Request("http://localhost:3000/login", {
          method: "POST",
          body: formData,
        });

        const { status, body } = await readActionResult(await action({ request, params: {}, context: {} } as any));

        expect(hashPassword).toHaveBeenCalledWith("secret123");
        expect(createUserSession).toHaveBeenCalledWith("new-user-id", "/dashboard");
        expect(status).toBe(302);
      });
    });
  });
});
