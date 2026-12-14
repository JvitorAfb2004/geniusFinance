import { describe, expect, it, vi } from "vitest";
import { loader } from "./_index";
import { getUserId } from "~/services/auth-direct.server";

vi.mock("~/services/auth-direct.server", () => ({
  getUserId: vi.fn(),
}));

describe("routes/_index loader", () => {
  it("redirects visitors without session to /login (landing page removed)", async () => {
    vi.mocked(getUserId).mockResolvedValue(null);

    const response = await loader({
      request: new Request("http://localhost:3000/"),
      params: {},
      context: {},
    } as any);

    expect(response).toBeInstanceOf(Response);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/login");
  });

  it("redirects authenticated users to /dashboard", async () => {
    vi.mocked(getUserId).mockResolvedValue("user-1");

    const response = await loader({
      request: new Request("http://localhost:3000/"),
      params: {},
      context: {},
    } as any);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/dashboard");
  });
});
