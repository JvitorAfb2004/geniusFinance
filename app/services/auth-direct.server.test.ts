import { describe, expect, it, vi } from "vitest";
import {
  authenticateUser,
  createUserSession,
  getUser,
  getUserId,
  hashPassword,
  logout,
  requireUserId,
  verifyPassword,
} from "./auth-direct.server";
import { db } from "../db/index.server";
import type { UserSelect } from "../db/schema/users";
import { computeFirebaseScryptHash, encodeFirebaseScryptHash } from "../lib/firebaseScrypt.server";

vi.mock("../db/index.server", () => ({
  db: {
    select: vi.fn(),
    update: vi.fn(),
  },
}));

describe("auth-direct.server", () => {
  describe("password hashing and verification", () => {
    it("hashes password and verifies successfully for correct password", async () => {
      const password = "mySecurePassword123!";
      const hash = await hashPassword(password);

      expect(hash).toBeDefined();
      expect(hash).not.toBe(password);

      const isValid = await verifyPassword(password, hash);
      expect(isValid).toBe(true);
    });

    it("fails verification for incorrect password", async () => {
      const password = "mySecurePassword123!";
      const wrongPassword = "wrongPassword123!";
      const hash = await hashPassword(password);

      const isValid = await verifyPassword(wrongPassword, hash);
      expect(isValid).toBe(false);
    });
  });

  describe("authenticateUser", () => {
    it("authenticates user with valid credentials and normalized email", async () => {
      const rawPassword = "correctPassword123";
      const hashedPassword = await hashPassword(rawPassword);

      const mockUser: UserSelect = {
        id: "11111111-1111-1111-1111-111111111111",
        email: "user@example.com",
        name: "Test User",
        passwordHash: hashedPassword,
        role: "user",
        mustChangePassword: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const limitMock = vi.fn().mockResolvedValue([mockUser]);
      const whereMock = vi.fn().mockReturnValue({ limit: limitMock });
      const fromMock = vi.fn().mockReturnValue({ where: whereMock });
      vi.mocked(db.select).mockReturnValue({ from: fromMock } as unknown as ReturnType<typeof db.select>);

      const result = await authenticateUser("  User@Example.com  ", rawPassword);

      expect(result).toEqual(mockUser);
    });

    it("returns null if user does not exist", async () => {
      const limitMock = vi.fn().mockResolvedValue([]);
      const whereMock = vi.fn().mockReturnValue({ limit: limitMock });
      const fromMock = vi.fn().mockReturnValue({ where: whereMock });
      vi.mocked(db.select).mockReturnValue({ from: fromMock } as unknown as ReturnType<typeof db.select>);

      const result = await authenticateUser("nonexistent@example.com", "password");

      expect(result).toBeNull();
    });

    it("returns null if password does not match", async () => {
      const hashedPassword = await hashPassword("actualPassword");

      const mockUser: UserSelect = {
        id: "11111111-1111-1111-1111-111111111111",
        email: "user@example.com",
        name: "Test User",
        passwordHash: hashedPassword,
        role: "user",
        mustChangePassword: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const limitMock = vi.fn().mockResolvedValue([mockUser]);
      const whereMock = vi.fn().mockReturnValue({ limit: limitMock });
      const fromMock = vi.fn().mockReturnValue({ where: whereMock });
      vi.mocked(db.select).mockReturnValue({ from: fromMock } as unknown as ReturnType<typeof db.select>);

      const result = await authenticateUser("user@example.com", "wrongPassword");

      expect(result).toBeNull();
    });

    it("authenticates Firebase-imported passwords and upgrades the hash to bcrypt", async () => {
      const rawPassword = "firebasePassword123";
      const config = {
        memCost: 10,
        rounds: 8,
        signerKeyB64: Buffer.alloc(64, 7).toString("base64"),
        saltSeparatorB64: "Bw==",
      };
      const saltB64 = Buffer.from("0123456789").toString("base64");
      const firebaseHash = encodeFirebaseScryptHash(
        config,
        saltB64,
        computeFirebaseScryptHash(rawPassword, saltB64, config),
      );
      const mockUser: UserSelect = {
        id: "22222222-2222-2222-2222-222222222222",
        email: "migrated@example.com",
        name: "Migrated",
        passwordHash: firebaseHash,
        role: "user",
        mustChangePassword: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const limitMock = vi.fn().mockResolvedValue([mockUser]);
      const whereMock = vi.fn().mockReturnValue({ limit: limitMock });
      const fromMock = vi.fn().mockReturnValue({ where: whereMock });
      vi.mocked(db.select).mockReturnValue({ from: fromMock } as unknown as ReturnType<typeof db.select>);
      const setMock = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
      vi.mocked(db.update).mockReturnValue({ set: setMock } as unknown as ReturnType<typeof db.update>);

      const result = await authenticateUser("migrated@example.com", rawPassword);

      expect(result).not.toBeNull();
      expect(result?.passwordHash.startsWith("$2")).toBe(true);
      expect(setMock).toHaveBeenCalledOnce();
    });
  });

  describe("session helpers", () => {
    it("creates a session response with redirect and Set-Cookie header", async () => {
      const response = await createUserSession("user-123", "/dashboard");

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/dashboard");

      const cookieHeader = response.headers.get("Set-Cookie");
      expect(cookieHeader).toBeDefined();
      expect(cookieHeader).toContain("__session=");
    });

    it("extracts userId from request Cookie header", async () => {
      const sessionResponse = await createUserSession("user-123", "/dashboard");
      const cookieHeader = sessionResponse.headers.get("Set-Cookie")!;

      const request = new Request("http://localhost:3000/dashboard", {
        headers: {
          Cookie: cookieHeader,
        },
      });

      const userId = await getUserId(request);
      expect(userId).toBe("user-123");
    });

    it("returns null if no session cookie in request", async () => {
      const request = new Request("http://localhost:3000/dashboard");
      const userId = await getUserId(request);
      expect(userId).toBeNull();
    });

    it("getUser returns user from db when session contains valid userId", async () => {
      const sessionResponse = await createUserSession("user-123", "/dashboard");
      const cookieHeader = sessionResponse.headers.get("Set-Cookie")!;

      const mockUser: UserSelect = {
        id: "user-123",
        email: "user@example.com",
        name: "Test User",
        passwordHash: "hash",
        role: "user",
        mustChangePassword: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const limitMock = vi.fn().mockResolvedValue([mockUser]);
      const whereMock = vi.fn().mockReturnValue({ limit: limitMock });
      const fromMock = vi.fn().mockReturnValue({ where: whereMock });
      vi.mocked(db.select).mockReturnValue({ from: fromMock } as unknown as ReturnType<typeof db.select>);

      const request = new Request("http://localhost:3000/dashboard", {
        headers: {
          Cookie: cookieHeader,
        },
      });

      const user = await getUser(request);
      expect(user).toEqual(mockUser);
    });

    it("requireUserId returns userId when authenticated", async () => {
      const sessionResponse = await createUserSession("user-123", "/dashboard");
      const cookieHeader = sessionResponse.headers.get("Set-Cookie")!;

      const request = new Request("http://localhost:3000/dashboard", {
        headers: {
          Cookie: cookieHeader,
        },
      });

      const userId = await requireUserId(request);
      expect(userId).toBe("user-123");
    });

    it("requireUserId throws redirect response when not authenticated", async () => {
      const request = new Request("http://localhost:3000/dashboard");

      await expect(requireUserId(request, "/login")).rejects.toSatisfy((err) => {
        if (err instanceof Response) {
          expect(err.status).toBe(302);
          expect(err.headers.get("Location")).toBe("/login");
          return true;
        }
        return false;
      });
    });

    it("logout destroys session and redirects with expired cookie", async () => {
      const sessionResponse = await createUserSession("user-123", "/dashboard");
      const cookieHeader = sessionResponse.headers.get("Set-Cookie")!;

      const request = new Request("http://localhost:3000/dashboard", {
        headers: {
          Cookie: cookieHeader,
        },
      });

      const logoutResponse = await logout(request, "/login");
      expect(logoutResponse.status).toBe(302);
      expect(logoutResponse.headers.get("Location")).toBe("/login");

      const logoutCookie = logoutResponse.headers.get("Set-Cookie");
      expect(logoutCookie).toBeDefined();
      // react-router / cookie destroys session by clearing or setting max-age <= 0 / expires in past
      expect(logoutCookie).toMatch(/__session=;.*(Max-Age=0|Expires=)/i);
    });
  });
});
