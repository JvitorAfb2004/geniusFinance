import "dotenv/config";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { cleanupUser, registerNewUser, uniqueEmail } from "./helpers";

test.skip(!process.env.DATABASE_URL, "requer DATABASE_URL para criar/limpar usuário de teste");

test.describe("qualidade de UX e acessibilidade", () => {
  let email = "";

  test.afterEach(async () => {
    await cleanupUser(email);
    email = "";
  });

  test("mostra estado vazio correto e distingue filtros", async ({ page }) => {
    email = uniqueEmail("qa_empty");
    await registerNewUser(page, email);

    await page.goto("/transactions");
    await expect(page.getByText("Nenhum lançamento neste mês.", { exact: true }).first()).toBeVisible();

    await page.getByLabel("Filtrar categoria").selectOption("");
    await page.getByPlaceholder("Buscar...").fill("inexistente-xyz");
    await expect(page.getByText("Nenhum resultado para os filtros selecionados.", { exact: true }).first()).toBeVisible();
  });

  test("cria lançamento e persiste após recarregar", async ({ page }) => {
    email = uniqueEmail("qa_tx");
    await registerNewUser(page, email);

    await page.goto("/transactions");
    await page.getByRole("button", { name: "+ Lançamento" }).click();
    await page.getByLabel("Descrição").fill("Compra QA persistida");
    await page.getByPlaceholder("0,00").fill("12345");
    await page.getByRole("button", { name: "Salvar Lançamento" }).click();

    await expect(page.getByText("Lançamento salvo.")).toBeVisible({ timeout: 10_000 });
    await page.reload();
    await expect(page.getByText("Compra QA persistida", { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("123,45", { exact: false }).first()).toBeVisible();
  });

  test("sessão expirada redireciona para o login em vez de mostrar tela vazia", async ({ page, context }) => {
    email = uniqueEmail("qa_session");
    await registerNewUser(page, email);

    await context.clearCookies();
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: "Acesse sua conta" })).toBeVisible();
  });

  test("login exibe erro acessível para credenciais inválidas", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("Email").fill("nao-existe@example.com");
    await page.getByPlaceholder("Senha", { exact: true }).fill("senha-errada-123");
    await page.getByRole("checkbox").check();
    await page.locator("form").getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("Email ou senha incorretos.")).toBeVisible();
  });

  test("sem violações críticas de acessibilidade no login e no dashboard", async ({ page }) => {
    email = uniqueEmail("qa_axe");
    await page.goto("/login");
    const loginResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      loginResults.violations.filter((violation) => violation.impact === "critical"),
      JSON.stringify(loginResults.violations, null, 2),
    ).toEqual([]);

    await registerNewUser(page, email);
    const dashboardResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      dashboardResults.violations.filter((violation) => violation.impact === "critical"),
      JSON.stringify(dashboardResults.violations, null, 2),
    ).toEqual([]);
  });
});
