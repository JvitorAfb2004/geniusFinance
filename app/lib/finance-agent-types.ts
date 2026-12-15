export type AgentRole = "system" | "user" | "assistant" | "tool";

export const confirmationActionLabels: Record<string, string> = {
  create_transaction: "Criar transação",
  update_transaction: "Atualizar transação",
  delete_transaction: "Excluir transação",
  register_payment: "Registrar pagamento/recebimento",
  move_transaction: "Mover transação entre contas",
  switch_scope: "Trocar de conta",
  create_category: "Criar categoria",
  update_category: "Atualizar categoria",
  delete_category: "Excluir categoria",
  create_budget: "Criar orçamento",
  update_budget: "Atualizar orçamento",
  delete_budget: "Excluir orçamento",
  create_goal: "Criar meta",
  update_goal: "Atualizar meta",
  delete_goal: "Excluir meta",
  create_spending_limit: "Criar limite de gasto",
  update_spending_limit: "Atualizar limite de gasto",
  delete_spending_limit: "Excluir limite de gasto",
  create_tag: "Criar tag",
  update_tag: "Atualizar tag",
  delete_tag: "Excluir tag",
  close_month: "Fechar mês",
  reopen_month: "Reabrir mês",
};

export const confirmationFieldLabels: Record<string, string> = {
  amount: "Valor",
  date: "Data",
  title: "Descrição",
  type: "Tipo",
  status: "Status",
  category: "Categoria",
  categoryName: "Categoria",
  name: "Nome",
  section: "Seção",
  color: "Cor",
  order: "Ordem",
  year: "Ano",
  month: "Mês",
  notes: "Observações",
  plannedAmount: "Valor planejado",
  targetAmount: "Valor alvo",
  currentAmount: "Valor atual",
  limitAmount: "Valor limite",
  deadline: "Prazo",
  isFixed: "Fixa",
  installmentInfo: "Parcela",
  scopeType: "Tipo de conta",
  accountName: "Conta",
  fromScopeType: "Conta de origem",
};

export function getConfirmationEntries(arguments_: Record<string, unknown>) {
  return Object.entries(arguments_).filter(([key]) => !/^(id|userId|categoryId|tagId|accountId)$/.test(key));
}

export interface AgentMessage {
  role: AgentRole;
  content: string;
  tool_call_id?: string;
  tool_calls?: unknown[];
}

export interface ValidatedAgentScope {
  type: "PERSONAL" | "ACCOUNT";
  userId: string;
  accountId?: string;
  accountName?: string;
  role?: "owner" | "admin" | "member";
  permissions?: Record<string, string[]>;
}

export interface ProposalInput {
  uid: string;
  scope: ValidatedAgentScope;
  action: string;
  arguments: Record<string, unknown>;
  preview: Record<string, unknown>;
}

export interface AgentProposal extends ProposalInput {
  id: string;
  scopeFingerprint: string;
  expiresAt: number;
  signature: string;
}

export interface AgentResponse {
  content: string;
  proposal?: AgentProposal;
}
