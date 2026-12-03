import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

export function uniqueEmail(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export async function registerNewUser(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  const nameInput = page.getByPlaceholder("Nome completo");
  const registerToggle = page.getByRole("button", { name: "Criar conta" }).first();
  for (let attempt = 0; attempt < 10; attempt++) {
    await registerToggle.click();
    if (await nameInput.isVisible().catch(() => false)) break;
    await page.waitForTimeout(500);
  }
  await expect(nameInput).toBeVisible({ timeout: 10_000 });
  await nameInput.fill("QA Browser");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder("Senha", { exact: true }).fill("Teste123456");
  await page.getByPlaceholder("Confirmar senha").fill("Teste123456");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await page.waitForURL("**/dashboard", { timeout: 30_000 });
}

export async function cleanupUser(email: string): Promise<void> {
  if (!process.env.DATABASE_URL || !email) return;
  const sql = postgres(process.env.DATABASE_URL);
  try {
    const users = await sql`select id from users where email = ${email}`;
    for (const user of users) {
      await sql`delete from accounts where owner_id = ${user.id}`;
    }
    await sql`delete from users where email = ${email}`;
  } finally {
    await sql.end();
  }
}
