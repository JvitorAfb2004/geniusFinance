import { randomUUID } from "node:crypto";
import { and, eq, or } from "drizzle-orm";
import { db } from "~/db/index.server";
import { accountMembers, accounts, aiActionNonces } from "~/db/schema";
import { completeWithDeepSeek, type DeepSeekTool } from "~/services/deepseek.server";
import { computeDRE } from "~/lib/dre";
import { detectRecurring } from "~/lib/recurrenceDetector";
import { buildScopedReadContext, createProposal, validateAgentScope } from "~/lib/finance-agent";
import { PublicError } from "~/lib/errors";
import {
  CATEGORY_SECTIONS,
  categoryNameFromArguments,
  categorySectionForTransaction,
  normalizeCategoryKey,
  normalizeCategorySection,
  normalizeProposalArguments,
} from "~/lib/finance-agent-proposal";
import type { AgentMessage, ValidatedAgentScope } from "~/lib/finance-agent-types";
import { requireDate, requireOneOf, requirePositiveAmount, requireText } from "~/lib/validation";
import {
  groupByCategory,
  periodBounds,
  summarizeTransactions,
  txEffectiveStatus,
  txPaidAmount,
  type AgentTransaction,
} from "~/lib/finance-agent-analysis";
import {
  closeMonth,
  createResource,
  deleteResource,
  listResource,
  moveTransaction,
  reopenMonth,
  resolveAccountId,
  updateResource,
  type FinanceResource,
} from "~/services/finance-repo.server";

const MAX_RESULTS = 80;
let collectionCache = new Map<string, Record<string, unknown>[]>();

const SYSTEM_PROMPT = `Você é o Assistente Financeiro do CESST Finance: um analista financeiro sênior, direto e confiável.
Responda em português brasileiro. Seja objetivo e organizado: no máximo ~10 linhas de texto corrido; use bullets curtos para listas e tabelas Markdown compactas (máximo 15 linhas) apenas quando o usuário pedir listagem/extrato. Se houver mais linhas que isso, resuma os totais e os principais itens e ofereça detalhar.
Nunca invente números: use SEMPRE as ferramentas para consultar dados reais. Se uma consulta vier vazia, diga que não há registros no período/filtro e informe o período consultado.
Formate valores em reais (R$ 1.234,56) e datas em dd/mm/aaaa. Explique em uma linha o período/filtros usados.
Quando houver mais de uma conta consultada, use um título "## Nome da conta" para cada e nunca misture valores.
Considere pagamentos parciais: uma transação pode estar PAGA, PARCIAL ou PENDENTE. Valores "pagos/recebidos" usam o que já foi pago; "pendentes/em aberto" usam o saldo restante.
Cada transação retornada tem id real — use esse id em propostas de edição/exclusão/pagamento. O escopo ativo é onde alterações são executadas; se o usuário pedir algo em outra conta, use propose_switch_scope antes.
Toda alteração (criar, editar, excluir, registrar pagamento, fechar mês) passa por uma ferramenta propose_* e só acontece após confirmação explícita do usuário. Nunca diga que algo foi alterado sem confirmação posterior.
Se faltar informação obrigatória (valor, descrição, data, conta), faça UMA pergunta curta antes de propor. Se o usuário pedir várias tarefas na mesma mensagem, execute todas em sequência.
Para pagamentos parciais ou quitar um lançamento, use propose_register_payment com id, amount (valor pago agora) e date (YYYY-MM-DD). Não use update_transaction para pagamentos.
Ao criar uma transação, proponha-a diretamente com propose_create_transaction e inclua category com o nome da categoria citada pelo usuário; o sistema associa uma categoria existente ou cria automaticamente (seção inferida pelo tipo). Não proponha create_category separado antes de uma transação. Só use propose_create_category quando o usuário pedir explicitamente para criar uma categoria.
Ao listar contas ou trocar de escopo, use list_accounts para obter os ids/nomes exatos.`;

const PENDING_INSTRUCTION = "REGRA OBRIGATÓRIA: PENDING/PARCIAL significa que ainda há saldo em aberto. Em perguntas sobre pendências/contas a pagar, inclua as vencidas também. Só filtre datas futuras se o usuário pedir.";

const parameter = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object", properties, required, additionalProperties: false,
});

export const FINANCE_AGENT_TOOLS: DeepSeekTool[] = [
  { type: "function", function: { name: "list_transactions", description: "Lista transações do escopo ativo com filtros, ordenadas por data desc. Traz status efetivo (PAID/PARTIAL/PENDING), valor pago e saldo restante. Status PENDING inclui vencidas e futuras.", parameters: parameter({ startDate: { type: "string", description: "YYYY-MM-DD" }, endDate: { type: "string", description: "YYYY-MM-DD" }, type: { type: "string", enum: ["INCOME", "EXPENSE", "CREDIT_CARD"] }, status: { type: "string", enum: ["PAID", "PARTIAL", "PENDING"] }, search: { type: "string", description: "Trecho do título" }, categoryId: { type: "string" }, limit: { type: "number" } }) } },
  { type: "function", function: { name: "list_pending_transactions", description: "Lista TODAS as transações com saldo em aberto (pendentes e parciais), incluindo vencidas, ordenadas por data asc.", parameters: parameter({ startDate: { type: "string" }, endDate: { type: "string" }, limit: { type: "number" } }) } },
  { type: "function", function: { name: "get_financial_summary", description: "Resumo financeiro do período: total de receitas/despesas, saldo, margem, recebido, pago, pendências e contagem. Se omitir datas, usa o mês atual.", parameters: parameter({ startDate: { type: "string" }, endDate: { type: "string" } }) } },
  { type: "function", function: { name: "get_spending_by_category", description: "Agrupa despesas (ou receitas) por categoria no período, com total, quantidade e participação (%).", parameters: parameter({ startDate: { type: "string" }, endDate: { type: "string" }, kind: { type: "string", enum: ["EXPENSE", "INCOME"] } }) } },
  { type: "function", function: { name: "compare_periods", description: "Compara um período com o período imediatamente anterior de mesmo tamanho (variação de receitas, despesas e saldo).", parameters: parameter({ startDate: { type: "string" }, endDate: { type: "string" } }, ["startDate", "endDate"]) } },
  { type: "function", function: { name: "get_upcoming_bills", description: "Lista despesas pendentes/parciais vencidas e a vencer nos próximos N dias (padrão 7), com saldo restante.", parameters: parameter({ days: { type: "number" } }) } },
  { type: "function", function: { name: "list_accounts", description: "Lista as contas/escopos ativos do usuário com id, nome e papel (para trocar de escopo).", parameters: parameter({}) } },
  { type: "function", function: { name: "get_dre", description: "Calcula o DRE (orçado vs realizado) do ano e mês informados.", parameters: parameter({ year: { type: "number" }, month: { type: "number" } }, ["year"]) } },
  { type: "function", function: { name: "get_cash_flow", description: "Projeta o fluxo de caixa dos próximos meses com base nos lançamentos cadastrados.", parameters: parameter({ months: { type: "number" } }) } },
  { type: "function", function: { name: "detect_recurring", description: "Detecta possíveis receitas e despesas recorrentes no escopo ativo.", parameters: parameter({}) } },
  ...(["categories", "tags", "budgets", "spending-limits", "goals", "monthly-closings", "fixed-monthly", "sales"] as const).map((name) => ({ type: "function" as const, function: { name: `list_${name.replace("-", "_")}`, description: `Lista ${name} do escopo ativo.`, parameters: parameter({}) } })),
  { type: "function", function: { name: "get_budget_status", description: "Mostra orçamento planejado vs realizado no mês/ano, por categoria, com percentual usado.", parameters: parameter({ year: { type: "number" }, month: { type: "number" } }) } },
  { type: "function", function: { name: "get_goals_progress", description: "Mostra o progresso das metas financeiras (valor atual, alvo, percentual e valor restante).", parameters: parameter({}) } },
  {
    type: "function",
    function: {
      name: "propose_create_transaction",
      description: "Prepara a criação de uma transação para confirmação explícita do usuário. Nunca executa diretamente. Inclua category quando o usuário citar uma categoria; ela é associada à existente ou criada automaticamente.",
      parameters: parameter({
        arguments: parameter({
          title: { type: "string", description: "Descrição do lançamento" },
          amount: { type: "number", description: "Valor positivo em reais" },
          date: { type: "string", description: "Data no formato YYYY-MM-DD" },
          type: { type: "string", enum: ["INCOME", "EXPENSE", "CREDIT_CARD"], description: "INCOME=receita, EXPENSE=despesa, CREDIT_CARD=cartão de crédito" },
          status: { type: "string", enum: ["PENDING", "PAID"], description: "PAID=já pago/recebido; PENDING=pendente/agendado" },
          category: { type: "string", description: "Nome da categoria mencionada pelo usuário; associa à existente ou cria automaticamente" },
          isFixed: { type: "boolean", description: "Se é lançamento fixo mensal" },
          endDate: { type: "string", description: "Data final (YYYY-MM-DD) para lançamento fixo" },
        }, ["title", "amount", "date", "type", "status"]),
      }, ["arguments"]),
    },
  },
  {
    type: "function",
    function: {
      name: "propose_create_category",
      description: "Prepara a criação de uma categoria para confirmação explícita do usuário. Nunca executa diretamente.",
      parameters: parameter({
        arguments: parameter({
          name: { type: "string", description: "Nome da categoria" },
          section: { type: "string", enum: ["RECEITA", "CUSTOS", "DESPESAS"], description: "Seção do DRE; padrão DESPESAS" },
          color: { type: "string", description: "Cor opcional" },
        }, ["name"]),
      }, ["arguments"]),
    },
  },
  ...(["update_transaction", "delete_transaction", "register_payment", "update_category", "delete_category", "create_budget", "update_budget", "delete_budget", "create_goal", "update_goal", "delete_goal", "create_spending_limit", "update_spending_limit", "delete_spending_limit"] as const).map((name) => ({ type: "function" as const, function: { name: `propose_${name}`, description: `Prepara ${name.replaceAll("_", " ")} para confirmação explícita do usuário. Nunca executa diretamente.`, parameters: parameter({ arguments: { type: "object" } }, ["arguments"]) } })),
  ...(["create_tag", "update_tag", "delete_tag", "close_month", "reopen_month"] as const).map((name) => ({ type: "function" as const, function: { name: `propose_${name}`, description: `Prepara ${name.replaceAll("_", " ")} para confirmação explícita. Nunca executa diretamente.`, parameters: parameter({ arguments: { type: "object" } }, ["arguments"]) } })),
  { type: "function" as const, function: { name: "propose_move_transaction", description: "Move uma transação de outra conta para a conta ativa. Use quando o usuário pedir para mover/transferir transação entre contas.", parameters: parameter({ arguments: { type: "object", properties: { id: { type: "string", description: "ID da transação de origem" }, fromScopeType: { type: "string", enum: ["PERSONAL", "ACCOUNT"] }, fromAccountId: { type: "string", description: "ID da conta de origem (se ACCOUNT)" } } } }, ["arguments"]) } },
  { type: "function" as const, function: { name: "propose_switch_scope", description: "Propõe trocar a conta/escopo ativo. Use quando a operação precisa ser feita em outra conta.", parameters: parameter({ arguments: { type: "object", properties: { scopeType: { type: "string", enum: ["PERSONAL", "ACCOUNT"] }, accountId: { type: "string" }, accountName: { type: "string" } } } }, ["arguments"]) } },
];

export type AgentContext = { uid: string; scope: ValidatedAgentScope; context: "PERSONAL" | "BUSINESS" };
export type ReadScope = { label: string; context: AgentContext };

const COLLECTION_RESOURCES: Record<string, FinanceResource> = {
  transactions: "transactions",
  categories: "categories",
  tags: "tags",
  budgets: "budgets",
  "spending-limits": "spending-limits",
  goals: "goals",
  "monthly-closings": "monthly-closings",
  "sales-targets": "sales-targets",
};

async function accountIdOf(context: AgentContext): Promise<string> {
  return resolveAccountId(
    context.uid,
    context.scope.type === "ACCOUNT"
      ? { scopeType: "ACCOUNT", accountId: context.scope.accountId ?? "" }
      : { scopeType: "PERSONAL" },
  );
}

async function listCollection(name: string, context: AgentContext): Promise<Record<string, unknown>[]> {
  const cacheKey = `${context.scope.type}:${context.scope.accountId || context.scope.userId}:${name}`;
  if (collectionCache.has(cacheKey)) return collectionCache.get(cacheKey)!;
  const resource = COLLECTION_RESOURCES[name];
  if (!resource) return [];
  const rows = await listResource(resource, await accountIdOf(context));
  const result = rows
    .map((row) => JSON.parse(JSON.stringify(row)) as Record<string, unknown>)
    .filter((item) => item.context === context.context || name === "tags" || name === "monthly-closings");
  collectionCache.set(cacheKey, result);
  return result;
}

async function categoryNameMap(context: AgentContext) {
  const cats = await listCollection("categories", context);
  return new Map(cats.map((c) => [String(c.id), String(c.name || "Sem categoria")]));
}

function compactTransaction(tx: Record<string, unknown>, categories: Map<string, string>) {
  const typed = tx as AgentTransaction;
  const amount = Number(typed.amount || 0);
  const paid = Math.min(txPaidAmount(typed), amount);
  return {
    id: tx.id,
    title: tx.title,
    date: tx.date,
    amount,
    type: tx.type,
    status: txEffectiveStatus(typed),
    paid: Math.round(paid * 100) / 100,
    remaining: Math.round(Math.max(0, amount - paid) * 100) / 100,
    category: tx.categoryId ? categories.get(String(tx.categoryId)) || null : null,
    isFixed: Boolean(tx.isFixed),
    installmentInfo: tx.installmentInfo || null,
  };
}

function inPeriod(date: unknown, startDate?: string, endDate?: string) {
  const value = String(date || "").slice(0, 10);
  if (startDate && value < startDate) return false;
  if (endDate && value > endDate) return false;
  return true;
}

function monthRange(now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 0);
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { startDate: fmt(start), endDate: fmt(end) };
}

async function listTransactions(args: Record<string, unknown>, context: AgentContext) {
  const rows = (await listCollection("transactions", context)) as Record<string, unknown>[];
  const categories = await categoryNameMap(context);
  const statusFilter = typeof args.status === "string" ? args.status : undefined;
  const search = typeof args.search === "string" ? args.search.toLowerCase().trim() : "";
  const limit = Math.min(Math.max(Number(args.limit) || 40, 1), MAX_RESULTS);

  const filtered = rows
    .filter((item) => inPeriod(item.date, args.startDate ? String(args.startDate) : undefined, args.endDate ? String(args.endDate) : undefined))
    .filter((item) => !args.type || item.type === args.type)
    .filter((item) => !args.categoryId || item.categoryId === args.categoryId)
    .filter((item) => !search || String(item.title || "").toLowerCase().includes(search))
    .map((item) => compactTransaction(item, categories))
    .filter((item) => !statusFilter || item.status === statusFilter)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return {
    startDate: args.startDate || null,
    endDate: args.endDate || null,
    totalCount: filtered.length,
    returned: Math.min(filtered.length, limit),
    transactions: filtered.slice(0, limit),
  };
}

function computeSummary(transactions: AgentTransaction[]) {
  return summarizeTransactions(transactions);
}

async function listTransactionsRaw(args: Record<string, unknown>, context: AgentContext): Promise<AgentTransaction[]> {
  const rows = (await listCollection("transactions", context)) as Record<string, unknown>[];
  const categories = await categoryNameMap(context);
  return rows
    .filter((item) => inPeriod(item.date, args.startDate ? String(args.startDate) : undefined, args.endDate ? String(args.endDate) : undefined))
    .map((item) => ({ ...(item as AgentTransaction), categoryName: item.categoryId ? categories.get(String(item.categoryId)) || "Sem categoria" : "Sem categoria" }));
}

export async function readTool(name: string, args: Record<string, unknown>, context: AgentContext): Promise<unknown> {
  if (name === "list_transactions") return listTransactions(args, context);
  if (name === "list_pending_transactions") {
    const categories = await categoryNameMap(context);
    const rows = (await listCollection("transactions", context)) as Record<string, unknown>[];
    const limit = Math.min(Math.max(Number(args.limit) || MAX_RESULTS, 1), MAX_RESULTS);
    const pending = rows
      .filter((item) => inPeriod(item.date, args.startDate ? String(args.startDate) : undefined, args.endDate ? String(args.endDate) : undefined))
      .map((item) => compactTransaction(item, categories))
      .filter((tx) => tx.status !== "PAID")
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return {
      rule: "Abaixo estão transações com saldo em aberto (PENDING e PARTIAL), incluindo vencidas. O campo remaining é o que falta pagar/receber.",
      count: pending.length,
      totalRemaining: Math.round(pending.reduce((sum, tx) => sum + tx.remaining, 0) * 100) / 100,
      transactions: pending.slice(0, limit),
    };
  }
  if (name === "list_fixed_monthly") {
    const rows = (await listCollection("transactions", context)) as Record<string, unknown>[];
    const categories = await categoryNameMap(context);
    return rows.filter((item) => item.isFixed === true).map((item) => compactTransaction(item, categories)).slice(0, MAX_RESULTS);
  }
  if (name === "list_sales") return listCollection("sales-targets", context);
  if (name === "list_accounts") {
    const memberships = await db
      .select({ account: accounts, role: accountMembers.role })
      .from(accountMembers)
      .innerJoin(accounts, eq(accountMembers.accountId, accounts.id))
      .where(or(eq(accountMembers.userId, context.uid), eq(accounts.ownerId, context.uid)));
    const map = new Map<string, { id: string; name: string; role: string; active: boolean }>();
    map.set("PERSONAL", { id: "PERSONAL", name: "Pessoal", role: "owner", active: context.scope.type === "PERSONAL" });
    for (const membership of memberships) {
      if (membership.account.type !== "BUSINESS" || membership.account.status !== "ACTIVE") continue;
      map.set(membership.account.id, {
        id: membership.account.id,
        name: membership.account.name,
        role: membership.role,
        active: context.scope.type === "ACCOUNT" && context.scope.accountId === membership.account.id,
      });
    }
    return { accounts: [...map.values()] };
  }
  if (name === "get_financial_summary") {
    const range = monthRange();
    const startDate = args.startDate ? String(args.startDate) : range.startDate;
    const endDate = args.endDate ? String(args.endDate) : range.endDate;
    const transactions = await listTransactionsRaw({ startDate, endDate }, context);
    return { period: { startDate, endDate }, ...computeSummary(transactions) };
  }
  if (name === "get_spending_by_category") {
    const range = monthRange();
    const startDate = args.startDate ? String(args.startDate) : range.startDate;
    const endDate = args.endDate ? String(args.endDate) : range.endDate;
    const kind = args.kind === "INCOME" ? "INCOME" : "EXPENSE";
    const transactions = await listTransactionsRaw({ startDate, endDate }, context);
    return { period: { startDate, endDate }, kind, categories: groupByCategory(transactions, kind).slice(0, 15) };
  }
  if (name === "compare_periods") {
    const startDate = String(args.startDate);
    const endDate = String(args.endDate);
    const previous = periodBounds(startDate, endDate);
    const currentSummary = computeSummary(await listTransactionsRaw({ startDate, endDate }, context));
    const previousSummary = computeSummary(await listTransactionsRaw(previous, context));
    const pct = (current: number, before: number) => (before !== 0 ? Math.round(((current - before) / Math.abs(before)) * 1000) / 10 : null);
    return {
      current: { period: { startDate, endDate }, ...currentSummary },
      previous: { period: previous, ...previousSummary },
      changePct: {
        income: pct(currentSummary.income, previousSummary.income),
        expense: pct(currentSummary.expense, previousSummary.expense),
        balance: pct(currentSummary.balance, previousSummary.balance),
      },
    };
  }
  if (name === "get_upcoming_bills") {
    const days = Math.min(Math.max(Number(args.days) || 7, 0), 90);
    const today = new Date();
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const todayStr = fmt(today);
    const until = new Date(today.getTime() + days * 24 * 60 * 60 * 1000);
    const untilStr = fmt(until);
    const transactions = (await listTransactionsRaw({ endDate: untilStr }, context))
      .map((tx) => compactTransaction(tx as Record<string, unknown>, new Map()))
      .filter((tx) => tx.type !== "INCOME" && tx.status !== "PAID" && String(tx.date) <= untilStr);
    return {
      today: todayStr,
      windowDays: days,
      overdueCount: transactions.filter((tx) => String(tx.date) < todayStr).length,
      totalRemaining: Math.round(transactions.reduce((sum, tx) => sum + tx.remaining, 0) * 100) / 100,
      bills: transactions.slice(0, MAX_RESULTS),
    };
  }
  if (name === "get_budget_status") {
    const now = new Date();
    const year = args.year ? Number(args.year) : now.getFullYear();
    const month = args.month ? Number(args.month) : now.getMonth() + 1;
    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = `${year}-${String(month).padStart(2, "0")}-31`;
    const budgets = (await listCollection("budgets", context)) as Record<string, unknown>[];
    const categories = await categoryNameMap(context);
    const transactions = await listTransactionsRaw({ startDate, endDate }, context);
    const rows = budgets
      .filter((b) => Number(b.year) === year && Number(b.month) === month)
      .map((b) => {
        const planned = Number(b.plannedAmount || 0);
        const actual = transactions
          .filter((tx) => tx.categoryId === b.categoryId)
          .reduce((sum, tx) => sum + (tx.type === "INCOME" ? Number(tx.amount || 0) : -Number(tx.amount || 0)), 0);
        const spent = Math.abs(Math.min(actual, 0));
        return {
          category: categories.get(String(b.categoryId)) || "Categoria",
          planned,
          actual: Math.round(actual * 100) / 100,
          usedPct: planned > 0 ? Math.round((spent / planned) * 1000) / 10 : null,
        };
      });
    return { year, month, budgets: rows };
  }
  if (name === "get_goals_progress") {
    const goals = (await listCollection("goals", context)) as Record<string, unknown>[];
    return goals.map((g) => {
      const target = Number(g.targetAmount || 0);
      const current = Number(g.currentAmount || 0);
      return {
        id: g.id,
        name: g.name,
        category: g.category,
        currentAmount: current,
        targetAmount: target,
        deadline: g.deadline,
        progressPct: target > 0 ? Math.round((current / target) * 1000) / 10 : 0,
        remaining: Math.max(0, Math.round((target - current) * 100) / 100),
      };
    });
  }
  if (name.startsWith("list_")) return listCollection(name.slice(5).replace("_", "-"), context);
  if (name === "detect_recurring") return detectRecurring((await listTransactionsRaw({}, context)) as never);
  if (name === "get_dre") {
    const year = Number(args.year);
    const month = args.month ? Number(args.month) : undefined;
    const prefix = month ? `${year}-${String(month).padStart(2, "0")}` : `${year}-`;
    const transactions = (await listTransactionsRaw({}, context)).filter((tx) => String(tx.date || "").startsWith(prefix));
    const budgets = ((await listCollection("budgets", context)) as Record<string, unknown>[]).filter((b) => Number(b.year) === year && (!month || Number(b.month) === month));
    return computeDRE(transactions as never, budgets as never, (await listCollection("categories", context)) as never);
  }
  if (name === "get_cash_flow") {
    const transactions = await listTransactionsRaw({}, context);
    const months = Math.min(Math.max(Number(args.months) || 6, 1), 12);
    const now = new Date();
    return Array.from({ length: months }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() + index, 1);
      const year = date.getFullYear();
      const month = date.getMonth();
      const rows = transactions.filter((item) => {
        const value = String(item.date || "");
        return value.startsWith(`${year}-${String(month + 1).padStart(2, "0")}`);
      });
      const summary = computeSummary(rows);
      return { year, month: month + 1, income: summary.income, expense: summary.expense, balance: summary.balance };
    });
  }
  throw new Error("ferramenta de leitura não permitida");
}

function moduleForAction(action: string) {
  if (action.includes("transaction") || action.includes("payment")) return "transactions";
  if (action.includes("categor") || action.includes("tag")) return "transactions";
  if (action.includes("budget")) return "budget";
  if (action.includes("goal")) return "goals";
  if (action.includes("spending_limit")) return "spending-limits";
  if (action.includes("month")) return "monthly-closing";
  return "reports";
}

export function canUseAction(scope: ValidatedAgentScope, action: string, permission: "view" | "create" | "edit" | "delete") {
  if (scope.type === "PERSONAL" || scope.role === "owner" || scope.role === "admin") return true;
  const module = moduleForAction(action);
  return scope.permissions?.[module]?.includes(permission) === true;
}

export async function resolveFinanceScope(request: Request, uid: string): Promise<AgentContext> {
  const scope = validateAgentScope(request, uid);
  if (scope.type === "ACCOUNT") {
    const [member] = await db
      .select()
      .from(accountMembers)
      .where(and(eq(accountMembers.accountId, scope.accountId ?? ""), eq(accountMembers.userId, uid)))
      .limit(1);
    if (member) {
      scope.role = member.role as ValidatedAgentScope["role"];
      scope.permissions = member.permissions as Record<string, string[]> | undefined;
    } else {
      const [owned] = await db
        .select()
        .from(accounts)
        .where(and(eq(accounts.id, scope.accountId ?? ""), eq(accounts.ownerId, uid)))
        .limit(1);
      if (!owned) throw new Error("usuário não pertence a este escopo");
      scope.role = "owner";
    }
  }
  return { uid, scope, context: scope.type === "ACCOUNT" ? "BUSINESS" : "PERSONAL" };
}

export async function resolveFinanceReadScopes(uid: string): Promise<ReadScope[]> {
  const scopes: ReadScope[] = [{ label: "Pessoal", context: { uid, scope: { type: "PERSONAL", userId: uid }, context: "PERSONAL" } }];
  const memberships = await db
    .select({ account: accounts, role: accountMembers.role, permissions: accountMembers.permissions })
    .from(accountMembers)
    .innerJoin(accounts, eq(accountMembers.accountId, accounts.id))
    .where(eq(accountMembers.userId, uid));
  const owned = await db.select().from(accounts).where(eq(accounts.ownerId, uid));
  const seen = new Set<string>();
  for (const membership of memberships) {
    const account = membership.account;
    if (account.type !== "BUSINESS" || account.status === "ARCHIVED" || seen.has(account.id)) continue;
    seen.add(account.id);
    scopes.push({
      label: account.name,
      context: {
        uid,
        scope: {
          type: "ACCOUNT",
          userId: uid,
          accountId: account.id,
          accountName: account.name,
          role: membership.role as ValidatedAgentScope["role"],
          permissions: membership.permissions as Record<string, string[]> | undefined,
        },
        context: "BUSINESS",
      },
    });
  }
  for (const account of owned) {
    if (account.type !== "BUSINESS" || account.status === "ARCHIVED" || seen.has(account.id)) continue;
    seen.add(account.id);
    scopes.push({
      label: account.name,
      context: { uid, scope: { type: "ACCOUNT", userId: uid, accountId: account.id, accountName: account.name, role: "owner" }, context: "BUSINESS" },
    });
  }
  return scopes;
}

function resourceForAction(action: string): FinanceResource {
  if (action.includes("transaction") || action.includes("payment")) return "transactions";
  if (action.includes("categor")) return "categories";
  if (action.includes("budget")) return "budgets";
  if (action.includes("goal")) return "goals";
  if (action.includes("spending_limit")) return "spending-limits";
  return "tags";
}

function normalizeTransactionInput(input: Record<string, unknown>): Record<string, unknown> {
  const title = requireText(input.title, "uma descrição", 255);
  const amount = requirePositiveAmount(input.amount, "O valor");
  const date = requireDate(input.date, "A data");
  const type = requireOneOf(String(input.type ?? "").trim().toUpperCase(), ["INCOME", "EXPENSE", "CREDIT_CARD"] as const, "Tipo");
  const status = requireOneOf(String(input.status ?? "").trim().toUpperCase(), ["PENDING", "PAID"] as const, "Status");
  return { ...input, title, amount, date, type, status };
}

async function prepareCategoryCreate(input: Record<string, unknown>, accountId: string) {
  const name = requireText(input.name, "o nome da categoria", 100);
  const rawSection = input.section;
  const section = normalizeCategorySection(rawSection);
  if (!section) {
    throw new PublicError(`Seção inválida "${String(rawSection ?? "")}". Use uma destas: ${CATEGORY_SECTIONS.join(", ")}.`);
  }
  const existing = await listResource("categories", accountId);
  const key = normalizeCategoryKey(name);
  const duplicate = existing.find((row) => normalizeCategoryKey(String(row.name ?? "")) === key);
  if (duplicate) throw new PublicError(`Já existe uma categoria chamada "${String(duplicate.name)}".`, 409);
  const maxOrder = existing.reduce((max, row) => Math.max(max, Number(row.order) || 0), -1);
  const order = input.order === undefined || input.order === null || input.order === "" ? maxOrder + 1 : Number(input.order);
  if (!Number.isFinite(order)) throw new PublicError("Ordem da categoria inválida.");
  return { ...input, name, section, order };
}

async function resolveProposalCategory(
  args: Record<string, unknown>,
  accountId: string,
  userId: string,
  transactionType?: unknown,
): Promise<string | undefined> {
  const categoryId = typeof args.categoryId === "string" ? args.categoryId.trim() : "";
  const categoryName = categoryNameFromArguments(args);
  if (!categoryId && !categoryName) return undefined;
  const existing = await listResource("categories", accountId);
  if (categoryId) {
    if (!existing.some((row) => row.id === categoryId)) {
      throw new PublicError("Categoria informada não foi encontrada nesta conta.");
    }
    return categoryId;
  }
  const name = requireText(categoryName, "o nome da categoria", 100);
  const key = normalizeCategoryKey(name);
  const match = existing.find((row) => normalizeCategoryKey(String(row.name ?? "")) === key);
  if (match) return String(match.id);
  const maxOrder = existing.reduce((max, row) => Math.max(max, Number(row.order) || 0), -1);
  const created = await createResource("categories", accountId, userId, {
    name,
    section: categorySectionForTransaction(transactionType),
    order: maxOrder + 1,
  });
  return String(created.id);
}

export async function executeFinanceProposal(proposal: { action: string; arguments: Record<string, unknown> }, context: AgentContext) {
  const action = proposal.action;
  const args = normalizeProposalArguments(action, proposal.arguments);
  const accountId = await accountIdOf(context);

  if (action === "close_month" || action === "reopen_month") {
    const year = Number(args.year), month = Number(args.month);
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) throw new Error("competência inválida");
    if (action === "reopen_month") {
      await reopenMonth(accountId, year, month, context.context, context.uid);
      return { year, month, status: "OPEN" };
    }
    await closeMonth(accountId, context.uid, year, month, String(args.notes || ""), context.context);
    return { year, month, status: "CLOSED" };
  }

  if (action === "switch_scope") {
    const scopeType = typeof args.scopeType === "string" ? args.scopeType : "";
    const accountIdArg = typeof args.accountId === "string" ? args.accountId : "";
    const accountName = typeof args.accountName === "string" ? args.accountName : "";
    if (scopeType !== "PERSONAL" && scopeType !== "ACCOUNT") throw new Error("tipo de escopo inválido");
    if (scopeType === "ACCOUNT" && !accountIdArg) throw new Error("accountId obrigatório para ACCOUNT");
    const newScope = scopeType === "PERSONAL"
      ? { type: "PERSONAL" as const, userId: context.uid }
      : { type: "ACCOUNT" as const, userId: context.uid, accountId: accountIdArg, accountName };
    return { switched: true, scope: newScope, message: `Escopo alterado para ${scopeType === "PERSONAL" ? "Pessoal" : accountName}. Agora refaça a operação anterior.` };
  }

  if (action === "move_transaction") {
    const sourceId = typeof args.id === "string" ? args.id : "";
    const sourceScopeType = typeof args.fromScopeType === "string" ? args.fromScopeType : "";
    const sourceAccountId = typeof args.fromAccountId === "string" ? args.fromAccountId : "";
    if (!sourceId || !sourceScopeType) throw new Error("id e fromScopeType são obrigatórios");
    const resolvedSource = await resolveAccountId(
      context.uid,
      sourceScopeType === "ACCOUNT" ? { scopeType: "ACCOUNT", accountId: sourceAccountId } : { scopeType: "PERSONAL" },
    );
    await moveTransaction(resolvedSource, accountId, sourceId, context.uid, context.context, args.date ? String(args.date) : undefined);
    return { moved: true, from: sourceId, fromScope: sourceScopeType, toScope: context.scope.type };
  }

  if (action === "register_payment") {
    const id = typeof args.id === "string" ? args.id : "";
    const amount = Number(args.amount);
    const date = typeof args.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.date)
      ? args.date
      : new Date().toISOString().slice(0, 10);
    if (!id) throw new Error("ID da transação é obrigatório");
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("valor do pagamento inválido");
    const rows = (await listResource("transactions", accountId)) as unknown as AgentTransaction[];
    const tx = rows.find((row) => row.id === id);
    if (!tx) throw new Error("transação não encontrada no escopo ativo");
    const total = Number(tx.amount || 0);
    const remaining = Math.max(0, total - txPaidAmount(tx));
    if (amount > remaining + 0.005) throw new Error(`valor maior que o saldo restante (${remaining.toFixed(2)})`);
    const payments = [...(Array.isArray(tx.payments) ? tx.payments : []), { id: randomUUID(), amount, date }];
    const paidTotal = txPaidAmount(tx) + amount;
    const status = paidTotal >= total && total > 0 ? "PAID" : "PENDING";
    await updateResource("transactions", accountId, id, { payments, status });
    return { id, amount, date, status, remaining: Math.max(0, Math.round((total - paidTotal) * 100) / 100) };
  }

  const resource = resourceForAction(action);
  const allowed = new Set(["title", "amount", "date", "type", "status", "isFixed", "groupId", "installmentInfo", "categoryId", "endDate", "tagIds", "name", "section", "order", "year", "month", "plannedAmount", "targetAmount", "currentAmount", "deadline", "category", "color", "limitAmount", "categoryIds"]);

  if (action.startsWith("create_")) {
    if (typeof args.title !== "string" && typeof args.name !== "string") throw new PublicError("Informe a descrição ou o nome do registro.");
    if (args.amount !== undefined && (!Number.isFinite(Number(args.amount)) || Number(args.amount) <= 0)) throw new PublicError("O valor deve ser um número maior que zero.");
    const clean = Object.fromEntries(Object.entries(args).filter(([key]) => allowed.has(key)));
    if (resource === "categories") {
      return createResource(resource, accountId, context.uid, { ...(await prepareCategoryCreate(clean, accountId)), context: context.context });
    }
    if (resource === "transactions") {
      const normalized = normalizeTransactionInput(clean);
      delete normalized.category;
      delete normalized.categoryName;
      const categoryId = await resolveProposalCategory(clean, accountId, context.uid, normalized.type);
      if (categoryId) normalized.categoryId = categoryId;
      return createResource(resource, accountId, context.uid, { ...normalized, context: context.context });
    }
    return createResource(resource, accountId, context.uid, { ...clean, context: context.context });
  }

  const id = typeof args.id === "string" ? args.id : "";
  if (!id) throw new PublicError("ID inválido.");

  if (action.startsWith("delete_")) {
    await deleteResource(resource, accountId, id);
    return { id, deleted: true };
  }

  const updates = Object.fromEntries(Object.entries(args).filter(([key]) => allowed.has(key)));
  if (resource === "transactions" && (categoryNameFromArguments(updates) || typeof updates.categoryId === "string")) {
    const rows = await listResource("transactions", accountId);
    const current = rows.find((row) => row.id === id);
    const categoryId = await resolveProposalCategory(updates, accountId, context.uid, current?.type);
    delete updates.category;
    delete updates.categoryName;
    if (categoryId) updates.categoryId = categoryId;
  }
  const updated = await updateResource(resource, accountId, id, updates);
  if (!updated) throw new PublicError("Registro não encontrado.", 404);
  return updated;
}

export async function consumeProposal(id: string, uid: string, expiresAt: number) {
  const inserted = await db
    .insert(aiActionNonces)
    .values({ id, uid, expiresAt: new Date(expiresAt) })
    .onConflictDoNothing()
    .returning({ id: aiActionNonces.id });
  if (inserted.length === 0) throw new Error("proposta já utilizada");
}

export async function runFinanceAgent(messages: AgentMessage[], active: AgentContext, readScopes: ReadScope[] = [{ label: active.scope.type === "PERSONAL" ? "Pessoal" : active.scope.accountName || "Empresa", context: active }]) {
  collectionCache = new Map();
  const currentDate = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const activeLabel = active.scope.type === "PERSONAL" ? "Pessoal" : active.scope.accountName || "Empresa";
  const conversation: AgentMessage[] = [
    { role: "system", content: `Hoje é ${currentDate} (horário de Brasília). Escopo ativo: ${activeLabel}.\n\n${SYSTEM_PROMPT}\n${PENDING_INSTRUCTION}` },
    ...messages.filter((message) => message.role === "user" || message.role === "assistant").slice(-12),
  ];

  for (let iteration = 0; iteration < 6; iteration++) {
    const response = await completeWithDeepSeek(conversation, FINANCE_AGENT_TOOLS);
    if (!response.toolCalls.length) return { content: response.content };
    conversation.push(response.assistantMessage);
    for (const call of response.toolCalls) {
      if (call.name.startsWith("propose_")) {
        const action = call.name.slice(8);
        const operation = action.startsWith("create_") ? "create" : action.startsWith("delete_") ? "delete" : "edit";
        if (!canUseAction(active.scope, action, operation)) throw new Error("sem permissão para esta operação");
        const rawArgs = (call.arguments.arguments as Record<string, unknown>) || call.arguments;
        const args = normalizeProposalArguments(action, rawArgs);
        if ((operation === "edit" || operation === "delete") && !["move_transaction", "register_payment"].includes(action)) {
          const id = typeof args.id === "string" ? args.id : "";
          if (id) {
            const resource = resourceForAction(action);
            const rows = await listResource(resource, await accountIdOf(active));
            if (!rows.some((row) => row.id === id)) throw new Error("registro não encontrado no escopo ativo. Verifique se o ID pertence à conta corrente.");
          }
        }
        return { content: "Preparei esta alteração para sua confirmação.", proposal: createProposal({ uid: active.uid, scope: active.scope, action, arguments: args, preview: { operation, action } }) };
      }
      try {
        const results = [];
        for (const readScope of readScopes) {
          if (!canUseAction(readScope.context.scope, call.name, "view")) continue;
          results.push({ label: readScope.label, data: await readTool(call.name, call.arguments, readScope.context) });
        }
        if (!results.length) throw new Error("sem permissão para consultar este módulo");
        conversation.push({ role: "tool", content: buildScopedReadContext(results), tool_call_id: call.id });
      } catch (error) {
        conversation.push({
          role: "tool",
          content: JSON.stringify({ error: error instanceof Error ? error.message : "falha ao executar ferramenta" }),
          tool_call_id: call.id,
        });
      }
    }
  }
  const lastAssistant = [...conversation].reverse().find((m) => m.role === "assistant");
  return { content: lastAssistant?.content || "Consulta processada. Se não obteve o resultado esperado, tente um pedido mais simples." };
}
