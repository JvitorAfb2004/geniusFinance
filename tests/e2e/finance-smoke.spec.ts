import "dotenv/config";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

const PASSWORD = "Teste123456";

test.skip(!process.env.DATABASE_URL, "requer DATABASE_URL para criar/limpar usuário de teste");

let email = "";

test.afterEach(async () => {
  if (!process.env.DATABASE_URL || !email) return;
  const sql = postgres(process.env.DATABASE_URL);
  const users = await sql`select id from users where email = ${email}`;
  for (const user of users) {
    await sql`delete from accounts where owner_id = ${user.id}`;
  }
  await sql`delete from users where email = ${email}`;
  await sql.end();
  email = "";
});

test("fluxo financeiro pos-Postgres renderiza e persiste", async ({ page }) => {
  test.setTimeout(120_000);
  // Unique per attempt: Playwright retries reuse the module and would collide.
  email = `smoke_ui_${Date.now()}_${Math.random().toString(36).slice(2, 8)}@example.com`;
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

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
  await nameInput.fill("Smoke UI");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder("Senha", { exact: true }).fill(PASSWORD);
  await page.getByPlaceholder("Confirmar senha").fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Criar conta" }).last().click();

  await page.waitForURL("**/dashboard", { timeout: 30_000 });
  await expect(page.locator("h1", { hasText: "Visão Geral" })).toBeVisible({ timeout: 30_000 });

  const picker = page.getByRole("button", { name: "Selecionar mês e ano" });
  await picker.click();
  await page.getByRole("button", { name: "Próximo ano" }).click();
  await page.getByRole("button", { name: "dez", exact: true }).click();
  await expect(picker).toContainText("dez");

  await page.goto("/transactions");
  await expect(page.locator("h1", { hasText: "Entradas / Saídas" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "+ Lançamento" }).click();
  await expect(page.getByRole("heading", { name: "Novo Lançamento" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Novo Lançamento" })).toHaveCount(0);

  await page.goto("/financial-services");
  await page.getByPlaceholder("Ex.: Limpeza de pele").fill("Limpeza de pele");
  await page.getByPlaceholder("0,00").fill("250");
  await page.getByRole("button", { name: "Adicionar" }).click();
  await expect(page.getByText("Limpeza de pele", { exact: true })).toBeVisible({ timeout: 15_000 });

  await page.goto("/partners");
  await page.getByPlaceholder("Ex.: Breno").fill("Breno");
  await page.getByPlaceholder("0", { exact: true }).fill("10");
  await page.getByRole("button", { name: "Adicionar" }).click();
  await expect(page.getByText("Breno", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Comissões geradas")).toBeVisible();

  await page.goto("/fixed-monthly");
  await expect(page.locator("h1", { hasText: "Fixos Mensais" })).toBeVisible({ timeout: 30_000 });
  const canScroll = await page.evaluate(() => {
    const main = document.querySelector("main");
    if (!main) return false;
    return getComputedStyle(main).overflowY === "auto";
  });
  expect(canScroll).toBe(true);

  expect(pageErrors, `page errors: ${pageErrors.join(" | ")}`).toEqual([]);
});
