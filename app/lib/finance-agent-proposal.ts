export const CATEGORY_SECTIONS = ["RECEITA", "CUSTOS", "DESPESAS"] as const;
export type CategorySection = (typeof CATEGORY_SECTIONS)[number];

export function normalizeCategoryKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function normalizeCategorySection(value: unknown): CategorySection | null {
  if (typeof value !== "string") return null;
  const section = value.trim().toUpperCase();
  return (CATEGORY_SECTIONS as readonly string[]).includes(section) ? (section as CategorySection) : null;
}

export function categorySectionForTransaction(type: unknown): CategorySection {
  return String(type ?? "").trim().toUpperCase() === "INCOME" ? "RECEITA" : "DESPESAS";
}

export function categoryNameFromArguments(args: Record<string, unknown>): string {
  for (const key of ["category", "categoryName"]) {
    const value = args[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/**
 * Normalizes model-produced arguments before showing and executing a proposal.
 * Ex.: normalizeProposalArguments("create_category", { name: " Alimentação " })
 *   => { name: "Alimentação", section: "DESPESAS" }
 */
export function normalizeProposalArguments(action: string, args: Record<string, unknown>): Record<string, unknown> {
  const next = { ...args };

  if (action === "create_category" || action === "update_category") {
    if (typeof next.name === "string") next.name = next.name.trim();
    if (action === "create_category") {
      const missing = next.section === undefined || next.section === null
        || (typeof next.section === "string" && !next.section.trim());
      if (missing) next.section = "DESPESAS";
      else if (normalizeCategorySection(next.section)) next.section = normalizeCategorySection(next.section);
    } else if (next.section !== undefined) {
      const section = normalizeCategorySection(next.section);
      if (section) next.section = section;
      else delete next.section;
    }
  }

  if (action === "create_transaction" || action === "update_transaction") {
    const category = categoryNameFromArguments(next);
    if (category) {
      next.category = category;
      delete next.categoryName;
    }
    if (typeof next.title === "string") next.title = next.title.trim();
    if (typeof next.type === "string") next.type = next.type.trim().toUpperCase();
    if (typeof next.status === "string") next.status = next.status.trim().toUpperCase();
    if (typeof next.date === "string") next.date = next.date.trim();
  }

  return next;
}
