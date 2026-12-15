import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import {
  Account, AccountInvite, AccountMember, AccountRole, ActiveScope, AppUser, Budget, Category,
  ContextType, DRESection, DocTemplate, FinanceContextState, FinancialGoal, GeneratedDocument,
  Lead, LeadOption, MonthlyClosing, Project, ProjectKanbanColumn, ProjectKanbanSettings,
  SalesTarget, ServiceType, SpendingLimit, Supplier, Tag, Task, ToastMessage, ToastType, Transaction, ViewType,
} from '../types';
import { getEffectiveStatus } from '../lib/transactionActions';
import { normalizeProjectKanbanSettings } from '../lib/projectKanbanColumns';
import { getProtectedLoginPath } from '../lib/authRedirect';
import { FINANCE_REALTIME_EVENT, parseFinanceChange, type FinanceChange } from '../lib/realtime';
import { Toast } from '../components/Toast';

const ACTIVE_SCOPE_KEY = 'gh_active_scope';
const REQUEST_TIMEOUT_MS = 20_000;

class FinanceRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'FinanceRequestError';
    this.status = status;
  }
}

async function responseError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error || fallback;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.name === 'TimeoutError') {
    return 'O servidor demorou para responder. Tente novamente.';
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Não foi possível conectar ao servidor.';
}

function redirectToLogin() {
  if (typeof window === 'undefined') return;
  window.location.assign(getProtectedLoginPath(window.location.pathname, window.location.search));
}

function loadSavedScope(): ActiveScope | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SCOPE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.type === 'string') return parsed as ActiveScope;
  } catch {}
  return null;
}

function saveScope(scope: ActiveScope) {
  try {
    localStorage.setItem(ACTIVE_SCOPE_KEY, JSON.stringify(scope));
  } catch {}
}

function scopeParams(scope: ActiveScope): Record<string, string> {
  if (scope.type === 'ACCOUNT') return { scopeType: 'ACCOUNT', accountId: scope.accountId };
  return { scopeType: 'PERSONAL' };
}

interface BootstrapData {
  user: AppUser;
  accounts: Account[];
  accountMembers: AccountMember[];
  accountInvites: AccountInvite[];
  pendingInvites: AccountInvite[];
  projectKanbanSettings: { columns: ProjectKanbanColumn[] };
  transactions: Transaction[];
  categories: Category[];
  budgets: Budget[];
  'spending-limits': SpendingLimit[];
  'sales-targets': SalesTarget[];
  tags: Tag[];
  suppliers: Supplier[];
  templates: DocTemplate[];
  documents: GeneratedDocument[];
  goals: FinancialGoal[];
  leads: Lead[];
  'lead-options': LeadOption[];
  'service-types': ServiceType[];
  projects: Project[];
  'monthly-closings': MonthlyClosing[];
}

const EMPTY: Omit<BootstrapData, 'user' | 'accounts' | 'accountMembers' | 'accountInvites' | 'pendingInvites' | 'projectKanbanSettings'> = {
  transactions: [], categories: [], budgets: [], 'spending-limits': [], 'sales-targets': [],
  tags: [], suppliers: [], templates: [], documents: [], goals: [], leads: [],
  'lead-options': [], 'service-types': [], projects: [], 'monthly-closings': [],
};

const FinanceContext = createContext<FinanceContextState | undefined>(undefined);

export interface FinanceProviderProps {
  children: React.ReactNode;
  initialUser?: { id: string; email: string; name: string } | null;
  initialAccounts?: Array<{ account: { id: string; name: string; ownerId: string | null; type: string }; role: string }>;
  initialScope?: ActiveScope | null;
}

export function FinanceProvider({ children, initialUser, initialAccounts, initialScope }: FinanceProviderProps) {
  const [user, setUser] = useState<AppUser | null>(() =>
    initialUser ? { uid: initialUser.id, email: initialUser.email, displayName: initialUser.name, photoURL: null } : null
  );
  const [loading, setLoading] = useState(() => Boolean(initialUser));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [salesTargets, setSalesTargets] = useState<SalesTarget[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [templates, setTemplates] = useState<DocTemplate[]>([]);
  const [documents, setDocuments] = useState<GeneratedDocument[]>([]);
  const [goals, setGoals] = useState<FinancialGoal[]>([]);
  const [spendingLimits, setSpendingLimits] = useState<SpendingLimit[]>([]);
  const [monthlyClosings, setMonthlyClosings] = useState<MonthlyClosing[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadOptions, setLeadOptions] = useState<LeadOption[]>([]);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectKanbanSettings, setProjectKanbanSettings] = useState<ProjectKanbanSettings>(() => normalizeProjectKanbanSettings());
  const [tasksMap, setTasksMap] = useState<Record<string, Task[]>>({});
  const [accounts, setAccounts] = useState<Account[]>(() =>
    initialAccounts && initialAccounts.length > 0
      ? initialAccounts
          .filter((a) => a.account.type === 'BUSINESS')
          .map((a) => ({
          id: a.account.id,
          name: a.account.name,
          ownerId: a.account.ownerId || '',
          memberRole: (a.role === 'owner' || a.role === 'admin' ? a.role : 'member') as AccountRole,
          status: 'ACTIVE' as const,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }))
      : []
  );
  const [accountMembers, setAccountMembers] = useState<AccountMember[]>([]);
  const [accountInvites, setAccountInvites] = useState<AccountInvite[]>([]);
  const [pendingInvites, setPendingInvites] = useState<AccountInvite[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<Date>(new Date());
  const [currentView, setCurrentView] = useState<ViewType>('DASHBOARD');
  const [activeScope, setActiveScopeState] = useState<ActiveScope>(() => {
    if (initialUser && initialScope?.type === 'ACCOUNT' && initialAccounts?.some((a) => a.account.id === initialScope.accountId)) {
      return initialScope;
    }
    return { type: 'PERSONAL', userId: initialUser?.id ?? '' };
  });

  const activeScopeRef = useRef(activeScope);
  useEffect(() => { activeScopeRef.current = activeScope; }, [activeScope]);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const refreshQueuedRef = useRef(false);

  // After a client-side login/logout navigation the root loader revalidates; sync the
  // authenticated user into state so bootstrap runs without needing a full page reload.
  useEffect(() => {
    if (!initialUser) return;
    setUser((current) => current ?? {
      uid: initialUser.id,
      email: initialUser.email,
      displayName: initialUser.name,
      photoURL: null,
    });
    setActiveScopeState((current) =>
      current.type === "PERSONAL" && !current.userId
        ? { type: "PERSONAL", userId: initialUser.id }
        : current,
    );
  }, [initialUser]);

  const notify = useCallback((message: string, type: ToastType = 'info') => {
    setToast({ id: Date.now() + Math.random(), message, type });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.type === 'error' ? 8_000 : 5_000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const applyBootstrap = useCallback((data: BootstrapData) => {
    setUser(data.user);
    setAccounts(data.accounts);
    setAccountMembers(data.accountMembers);
    setAccountInvites(data.accountInvites);
    setPendingInvites(data.pendingInvites);
    setProjectKanbanSettings(normalizeProjectKanbanSettings(data.projectKanbanSettings));
    setTransactions(data.transactions);
    setCategories(data.categories);
    setBudgets(data.budgets);
    setSpendingLimits(data['spending-limits']);
    setSalesTargets(data['sales-targets']);
    setTags(data.tags);
    setSuppliers(data.suppliers);
    setTemplates(data.templates);
    setDocuments(data.documents);
    setGoals(data.goals);
    setLeads(data.leads);
    setLeadOptions(data['lead-options']);
    setServiceTypes(data['service-types']);
    setProjects(data.projects);
    setMonthlyClosings(data['monthly-closings']);
  }, []);

  const fetchBootstrap = useCallback(async (scope: ActiveScope): Promise<void> => {
    const params = new URLSearchParams(scopeParams(scope));
    const response = await fetch(`/api/finance?${params.toString()}`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 401) {
      redirectToLogin();
      throw new FinanceRequestError('Sua sessão expirou. Entre novamente.', 401);
    }
    if (!response.ok) {
      throw new FinanceRequestError(
        await responseError(response, `Não foi possível carregar os dados (HTTP ${response.status}).`),
        response.status,
      );
    }
    const json = await response.json().catch(() => null);
    if (!json?.data) throw new FinanceRequestError('Resposta inválida do servidor.', 502);
    applyBootstrap(json.data as BootstrapData);
  }, [applyBootstrap]);

  // Initial load and scope reload — every navigation uses SSR loaders, but the
  // provider keeps one client-side snapshot shared by all screens.
  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetchBootstrap(activeScope)
      .catch(async (error) => {
        if (cancelled) return;
        if (error instanceof FinanceRequestError && error.status === 401) return;

        // Only a scope that the user lost access to falls back to personal.
        // Any other failure must surface as an error instead of an empty dashboard.
        if (error instanceof FinanceRequestError && error.status === 403 && activeScopeRef.current.type === 'ACCOUNT') {
          const personal: ActiveScope = { type: 'PERSONAL', userId: user.uid };
          saveScope(personal);
          setActiveScopeState(personal);
          notify('Você não tem mais acesso à conta selecionada. Exibindo o perfil Pessoal.', 'info');
          try {
            await fetchBootstrap(personal);
            return;
          } catch (fallbackError) {
            const message = errorMessage(fallbackError);
            setLoadError(message);
            notify(message, 'error');
            return;
          }
        }

        const message = errorMessage(error);
        setLoadError(message);
        notify(message, 'error');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, activeScope.type, activeScope.type === 'ACCOUNT' ? activeScope.accountId : null]);

  const post = useCallback(async (body: Record<string, unknown>): Promise<unknown> => {
    const scope = activeScopeRef.current;
    const response = await fetch('/api/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...scopeParams(scope), ...body }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 401) {
      redirectToLogin();
      throw new FinanceRequestError('Sua sessão expirou. Entre novamente.', 401);
    }
    const json = (await response.json().catch(() => null)) as { ok?: boolean; data?: unknown; error?: string } | null;
    if (!response.ok || !json?.ok) {
      throw new FinanceRequestError(
        json?.error || `Não foi possível concluir a operação (HTTP ${response.status}).`,
        response.status,
      );
    }
    return json.data;
  }, []);

  useEffect(() => {
    refreshInFlightRef.current = null;
    refreshQueuedRef.current = false;
  }, [user?.uid]);

  const refresh = useCallback((): Promise<void> => {
    refreshQueuedRef.current = true;
    if (refreshInFlightRef.current) return refreshInFlightRef.current;
    const run = (async () => {
      try {
        while (refreshQueuedRef.current) {
          refreshQueuedRef.current = false;
          await fetchBootstrap(activeScopeRef.current);
        }
      } finally {
        refreshInFlightRef.current = null;
      }
    })();
    refreshInFlightRef.current = run;
    return run;
  }, [fetchBootstrap]);

  const syncRealtime = useCallback((change?: FinanceChange) => {
    void refresh().catch(() => {});
    window.dispatchEvent(new CustomEvent<FinanceChange | null>(FINANCE_REALTIME_EVENT, { detail: change ?? null }));
  }, [refresh]);

  // Server-Sent Events notify this tab whenever another user/session changes
  // any financial record in the active account. Reconnect/tab focus triggers a
  // full resync so changes missed while offline are also picked up.
  useEffect(() => {
    if (!user || typeof EventSource === "undefined") return;
    const params = new URLSearchParams(scopeParams(activeScope));
    const source = new EventSource(`/api/realtime?${params.toString()}`);
    let firstOpen = true;

    const onOpen = () => {
      if (firstOpen) {
        firstOpen = false;
        return;
      }
      syncRealtime();
    };
    const onChange = (event: Event) => {
      const change = parseFinanceChange((event as MessageEvent<string>).data);
      if (change) syncRealtime(change);
    };
    source.addEventListener("open", onOpen);
    source.addEventListener("change", onChange);
    return () => {
      source.removeEventListener("open", onOpen);
      source.removeEventListener("change", onChange);
      source.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, activeScope.type, activeScope.type === "ACCOUNT" ? activeScope.accountId : null, syncRealtime]);

  useEffect(() => {
    if (!user) return;
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncRealtime();
    };
    const onOnline = () => syncRealtime();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, [user, syncRealtime]);

  const mutate = useCallback(async (body: Record<string, unknown>): Promise<unknown> => {
    try {
      const data = await post(body);
      try {
        await refresh();
      } catch {
        notify('A alteração foi salva, mas a tela não pôde ser atualizada. Recarregue a página.', 'error');
      }
      return data;
    } catch (error) {
      if (!(error instanceof FinanceRequestError && error.status === 401)) {
        notify(errorMessage(error), 'error');
      }
      throw error;
    }
  }, [post, refresh, notify]);

  const setActiveScope = useCallback((scope: ActiveScope) => {
    const normalized: ActiveScope = scope.type === 'PERSONAL' ? { type: 'PERSONAL', userId: user?.uid ?? scope.userId } : scope;
    saveScope(normalized);
    activeScopeRef.current = normalized;
    setLoading(true);
    setActiveScopeState(normalized);
    // Keep the server session in sync with the client scope (used by route loaders).
    fetch('/api/switch-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: normalized }),
    })
      .then(async (response) => {
        if (response.status === 401) {
          redirectToLogin();
          return;
        }
        if (!response.ok) {
          notify(await responseError(response, 'Não foi possível sincronizar o escopo ativo.'), 'error');
        }
      })
      .catch(() => notify('Não foi possível sincronizar o escopo ativo. Recarregue a página.', 'error'));
  }, [user?.uid, notify]);

  const retryLoad = useCallback(async (): Promise<void> => {
    setLoading(true);
    setLoadError(null);
    try {
      await fetchBootstrap(activeScopeRef.current);
    } catch (error) {
      if (error instanceof FinanceRequestError && error.status === 401) return;
      const message = errorMessage(error);
      setLoadError(message);
      notify(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [fetchBootstrap, notify]);

  /* ---------------- Transactions ---------------- */

  const addTransaction = async (
    txData: Omit<Transaction, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
    generateMultiple?: 'INSTALLMENTS' | 'FIXED',
    count = 1,
  ): Promise<string | undefined> => {
    const ids = await mutate({
      resource: 'transactions', intent: 'create', ...txData,
      generateMultiple, count,
    }) as string[];
    return ids?.[0];
  };

  const updateTransaction = async (id: string, updates: Partial<Transaction>, applyToFuture?: boolean) => {
    await mutate({ resource: 'transactions', intent: 'update', id, ...updates, applyToFuture });
  };

  const deleteTransaction = async (id: string, deleteFuture?: boolean | 'ALL') => {
    await mutate({ resource: 'transactions', intent: 'delete', id, deleteFuture });
  };

  const toggleStatus = async (id: string) => {
    const tx = transactions.find((t) => t.id === id);
    if (!tx) return;
    if (getEffectiveStatus(tx) === 'PAID') {
      if (tx.groupId && !(tx.payments || []).length) {
        await updateTransaction(id, { status: 'PENDING' });
      } else {
        await updateTransaction(id, { payments: [], status: 'PENDING' });
      }
      return;
    }
    await updateTransaction(id, { status: tx.status === 'PAID' ? 'PENDING' : 'PAID' });
  };

  const registerPayment = async (id: string, payment: { amount: number; date: string }) => {
    const tx = transactions.find((t) => t.id === id);
    if (!tx) return;
    const nextPayments = [...(tx.payments || []), { id: uuidv4(), amount: payment.amount, date: payment.date }];
    const nextStatus = getEffectiveStatus({ amount: tx.amount, status: tx.status, payments: nextPayments }) === 'PAID' ? 'PAID' : 'PENDING';
    await updateTransaction(id, { payments: nextPayments, status: nextStatus });
  };

  const moveTransaction = async (id: string, targetScope: ActiveScope, date: string) => {
    const targetContext: ContextType = targetScope.type === 'PERSONAL' ? 'PERSONAL' : 'BUSINESS';
    await mutate({
      resource: 'transactions', intent: 'move', id, date, context: targetContext,
      targetScopeType: targetScope.type,
      targetAccountId: targetScope.type === 'ACCOUNT' ? targetScope.accountId : undefined,
    });
  };

  const closeMonth = async (year: number, month: number, notes?: string) => {
    const contextValue: ContextType = activeScope.type === 'PERSONAL' ? 'PERSONAL' : 'BUSINESS';
    await mutate({ resource: 'monthly-closings', intent: 'close', year, month, notes: notes || '', context: contextValue });
  };

  const reopenMonth = async (year: number, month: number) => {
    const contextValue: ContextType = activeScope.type === 'PERSONAL' ? 'PERSONAL' : 'BUSINESS';
    await mutate({ resource: 'monthly-closings', intent: 'reopen', year, month, context: contextValue });
  };

  const upsertBudget = async (categoryId: string, plannedAmount: number) => {
    const contextValue: ContextType = activeScope.type === 'PERSONAL' ? 'PERSONAL' : 'BUSINESS';
    await mutate({
      resource: 'budgets', intent: 'upsert', categoryId, plannedAmount,
      year: selectedMonth.getFullYear(), month: selectedMonth.getMonth() + 1, context: contextValue,
    });
  };

  const seedDefaultCategories = async () => {
    await mutate({ resource: 'categories', intent: 'seed' });
  };

  const addCategory = async (name: string, section: DRESection) => {
    const maxOrder = categories.reduce((max, c) => Math.max(max, c.order), 0);
    await mutate({ resource: 'categories', intent: 'create', name, section, order: maxOrder + 1, isDefault: false });
  };

  const updateCategory = async (id: string, updates: Partial<Pick<Category, 'name' | 'section' | 'order'>>) => {
    await mutate({ resource: 'categories', intent: 'update', id, ...updates });
  };

  const deleteCategory = async (id: string) => {
    const category = categories.find((c) => c.id === id);
    if (!category || category.isDefault) return;
    await mutate({ resource: 'categories', intent: 'delete', id });
  };

  const upsertSalesTarget = async (target: Omit<SalesTarget, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    await mutate({ resource: 'sales-targets', intent: 'upsert', ...target });
  };

  const deleteSalesTarget = async (id: string) => {
    await mutate({ resource: 'sales-targets', intent: 'delete', id });
  };

  const addTag = async (name: string, color: string) => {
    await mutate({ resource: 'tags', intent: 'create', name, color });
  };

  const updateTag = async (id: string, updates: Partial<Pick<Tag, 'name' | 'color'>>) => {
    await mutate({ resource: 'tags', intent: 'update', id, ...updates });
  };

  const deleteTag = async (id: string) => {
    await mutate({ resource: 'tags', intent: 'delete', id });
  };

  const addSupplier = async (data: Omit<Supplier, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    await mutate({ resource: 'suppliers', intent: 'create', ...data });
  };

  const addTemplate = async (data: Omit<DocTemplate, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    await mutate({ resource: 'templates', intent: 'create', ...data });
  };

  const updateTemplate = async (id: string, updates: Partial<Pick<DocTemplate, 'name' | 'description' | 'body'>>) => {
    await mutate({ resource: 'templates', intent: 'update', id, ...updates });
  };

  const deleteTemplate = async (id: string) => {
    await mutate({ resource: 'templates', intent: 'delete', id });
  };

  const addGeneratedDocument = async (data: Omit<GeneratedDocument, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const created = await mutate({ resource: 'documents', intent: 'create', ...data }) as GeneratedDocument;
    return created?.id;
  };

  const updateGeneratedDocument = async (id: string, updates: Partial<Pick<GeneratedDocument, 'title' | 'values' | 'bodyHtml' | 'notes'>>) => {
    await mutate({ resource: 'documents', intent: 'update', id, ...updates });
  };

  const deleteGeneratedDocument = async (id: string) => {
    await mutate({ resource: 'documents', intent: 'delete', id });
  };

  const addGoal = async (goal: Omit<FinancialGoal, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    await mutate({ resource: 'goals', intent: 'create', ...goal });
  };

  const updateGoal = async (id: string, updates: Partial<FinancialGoal>) => {
    await mutate({ resource: 'goals', intent: 'update', id, ...updates });
  };

  const deleteGoal = async (id: string) => {
    await mutate({ resource: 'goals', intent: 'delete', id });
  };

  const addSpendingLimit = async (data: Omit<SpendingLimit, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    await mutate({ resource: 'spending-limits', intent: 'create', ...data });
  };

  const updateSpendingLimit = async (id: string, updates: Partial<Pick<SpendingLimit, 'name' | 'limitAmount' | 'categoryIds' | 'month' | 'year'>>) => {
    await mutate({ resource: 'spending-limits', intent: 'update', id, ...updates });
  };

  const deleteSpendingLimit = async (id: string) => {
    await mutate({ resource: 'spending-limits', intent: 'delete', id });
  };

  const addLead = async (lead: Omit<Lead, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    await mutate({ resource: 'leads', intent: 'create', ...lead });
  };

  const updateLead = async (id: string, updates: Partial<Lead>) => {
    await mutate({ resource: 'leads', intent: 'update', id, ...updates });
  };

  const deleteLead = async (id: string) => {
    await mutate({ resource: 'leads', intent: 'delete', id });
  };

  const seedDefaultLeadOptions = async () => {
    await mutate({ resource: 'lead-options', intent: 'seed' });
  };

  const addLeadOption = async (field: LeadOption['field'], value: string, color?: string) => {
    const maxOrder = leadOptions.filter((o) => o.field === field).reduce((max, o) => Math.max(max, o.order), -1);
    await mutate({ resource: 'lead-options', intent: 'create', field, value, color, order: maxOrder + 1, isDefault: false });
  };

  const updateLeadOption = async (id: string, updates: Partial<Pick<LeadOption, 'value' | 'color'>>) => {
    await mutate({ resource: 'lead-options', intent: 'update', id, ...updates });
  };

  const deleteLeadOption = async (id: string) => {
    await mutate({ resource: 'lead-options', intent: 'delete', id });
  };

  const addServiceType = async (data: Omit<ServiceType, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    await mutate({ resource: 'service-types', intent: 'create', ...data });
  };

  const updateServiceType = async (id: string, updates: Partial<ServiceType>) => {
    await mutate({ resource: 'service-types', intent: 'update', id, ...updates });
  };

  const deleteServiceType = async (id: string) => {
    await mutate({ resource: 'service-types', intent: 'delete', id });
  };

  const addProject = async (data: Omit<Project, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    await mutate({ resource: 'projects', intent: 'create', ...data });
  };

  const updateProject = async (id: string, updates: Partial<Project>) => {
    await mutate({ resource: 'projects', intent: 'update', id, ...updates });
  };

  const deleteProject = async (id: string) => {
    await mutate({ resource: 'projects', intent: 'delete', id });
  };

  const updateProjectKanbanSettings = async (updates: Partial<ProjectKanbanSettings>) => {
    const normalized = normalizeProjectKanbanSettings({ ...projectKanbanSettings, ...updates });
    await mutate({ resource: 'kanban-settings', intent: 'update', columns: normalized.columns });
  };

  const loadTasks = useCallback(async (projectId: string) => {
    const scope = activeScopeRef.current;
    const params = new URLSearchParams(scopeParams(scope));
    params.set('resource', 'tasks');
    params.set('projectId', projectId);
    const response = await fetch(`/api/finance?${params.toString()}`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 401) {
      redirectToLogin();
      return;
    }
    if (!response.ok) {
      notify(await responseError(response, 'Não foi possível carregar as tarefas do projeto.'), 'error');
      return;
    }
    const json = await response.json();
    if (json?.ok) setTasksMap((prev) => ({ ...prev, [projectId]: json.data as Task[] }));
  }, [notify]);

  const unloadTasks = useCallback((projectId: string) => {
    setTasksMap((prev) => {
      if (!(projectId in prev)) return prev;
      const next = { ...prev };
      delete next[projectId];
      return next;
    });
  }, []);

  const addTask = async (projectId: string, data: Omit<Task, 'id' | 'projectId' | 'createdAt' | 'updatedAt'>) => {
    await mutate({ resource: 'tasks', intent: 'create', projectId, ...data });
    await loadTasks(projectId);
  };

  const updateTask = async (projectId: string, taskId: string, updates: Partial<Task>) => {
    await mutate({ resource: 'tasks', intent: 'update', projectId, id: taskId, ...updates });
    await loadTasks(projectId);
  };

  const deleteTask = async (projectId: string, taskId: string) => {
    await mutate({ resource: 'tasks', intent: 'delete', projectId, id: taskId });
    await loadTasks(projectId);
  };

  /* ---------------- Accounts ---------------- */

  const createAccount = async (name: string) => {
    const account = await post({ resource: 'accounts', intent: 'create_account', name }) as Account;
    await refresh();
    setActiveScope({ type: 'ACCOUNT', accountId: account.id, accountName: account.name, role: 'owner' });
  };

  const deleteAccount = async (accountId: string) => {
    const account = accounts.find((a) => a.id === accountId);
    if (!account || account.ownerId !== user?.uid) return;
    await mutate({ resource: 'accounts', intent: 'archive_account', accountId });
    if (activeScope.type === 'ACCOUNT' && activeScope.accountId === accountId) {
      setActiveScope({ type: 'PERSONAL', userId: user.uid });
    }
  };

  const migrateToAccount = async (accountId: string) => {
    return await mutate({ resource: 'accounts', intent: 'migrate_to_account', accountId }) as { collection: string; migrated: number; skipped: number; errors: number }[];
  };

  const inviteMember = async (email: string, role: Exclude<AccountRole, 'owner'>) => {
    if (activeScope.type !== 'ACCOUNT') return;
    await mutate({ resource: 'accounts', intent: 'invite_member', accountId: activeScope.accountId, email, role });
  };

  const acceptInvite = async (inviteId: string, accountId: string) => {
    await mutate({ resource: 'accounts', intent: 'accept_invite', inviteId, accountId });
  };

  const cancelInvite = async (inviteId: string) => {
    if (activeScope.type !== 'ACCOUNT') return;
    await mutate({ resource: 'accounts', intent: 'cancel_invite', accountId: activeScope.accountId, inviteId });
  };

  const updateAccountSettings = async (accountId: string, settings: Partial<Account['settings']>) => {
    await mutate({ resource: 'accounts', intent: 'update_account_settings', accountId, settings });
  };

  const signInWithGoogle = async () => {
    // Login é feito por email/senha em /login (Firebase removido).
  };

  const signOut = () => {
    try { localStorage.removeItem(ACTIVE_SCOPE_KEY); } catch {}
    window.location.assign('/logout');
  };

  return (
    <FinanceContext.Provider value={{
      user,
      loading,
      loadError,
      retryLoad,
      toast,
      notify,
      dismissToast,
      signInWithGoogle,
      signOut,
      transactions,
      categories,
      budgets,
      salesTargets,
      tags,
      suppliers,
      goals,
      spendingLimits,
      leads,
      leadOptions,
      serviceTypes,
      projects,
      projectKanbanSettings,
      projectKanbanColumns: projectKanbanSettings.columns,
      tasksMap,
      loadTasks,
      unloadTasks,
      accounts,
      accountMembers,
      accountInvites,
      monthlyClosings,
      closeMonth,
      reopenMonth,
      activeScope,
      activeContext: (activeScope.type === 'PERSONAL' ? 'PERSONAL' : 'BUSINESS') as ContextType,
      selectedMonth,
      currentView,
      setActiveScope,
      setSelectedMonth,
      setCurrentView,
      createAccount,
      deleteAccount,
      migrateToAccount,
      inviteMember,
      acceptInvite,
      cancelInvite,
      updateAccountSettings,
      pendingInvites,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      toggleStatus,
      registerPayment,
      moveTransaction,
      upsertBudget,
      seedDefaultCategories,
      addCategory,
      updateCategory,
      deleteCategory,
      upsertSalesTarget,
      deleteSalesTarget,
      addTag,
      addSupplier,
      templates,
      documents,
      addTemplate,
      updateTemplate,
      deleteTemplate,
      addGeneratedDocument,
      updateGeneratedDocument,
      deleteGeneratedDocument,
      updateTag,
      deleteTag,
      addGoal,
      updateGoal,
      deleteGoal,
      addSpendingLimit,
      updateSpendingLimit,
      deleteSpendingLimit,
      addLead,
      updateLead,
      deleteLead,
      addLeadOption,
      updateLeadOption,
      deleteLeadOption,
      seedDefaultLeadOptions,
      addServiceType,
      updateServiceType,
      deleteServiceType,
      addProject,
      updateProject,
      deleteProject,
      updateProjectKanbanSettings,
      addTask,
      updateTask,
      deleteTask,
    }}>
      {children}
      <Toast message={toast} onDismiss={dismissToast} />
    </FinanceContext.Provider>
  );
}

export function useFinance() {
  const context = useContext(FinanceContext);
  if (!context) throw new Error('useFinance must be used within FinanceProvider');
  return context;
}
