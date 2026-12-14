import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useFinance } from '../hooks/useFinance';
import { formatCurrency, cn } from '../lib/utils';
import { getPaidAmount } from '../lib/transactionActions';
import type { Transaction } from '../types';
import { addDays, endOfDay, format, isSameMonth, isWithinInterval, parseISO, startOfDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Settings2, Wallet, TrendingUp, TrendingDown, DollarSign, Percent, ArrowDownToLine, ArrowUpToLine, CalendarDays, CheckCircle2, Clock3 } from 'lucide-react';
import { motion } from 'motion/react';

const DEFAULT_WIDGETS = [
  'month_balance',
  'income_received',
  'income_pending',
  'expense_paid',
  'expense_pending',
  'payable_7d',
  'receivable_7d',
];

function loadWidgets(): string[] {
  try { const saved = localStorage.getItem('dashboard_widgets'); return saved ? JSON.parse(saved) : DEFAULT_WIDGETS; }
  catch { return DEFAULT_WIDGETS; }
}

function saveWidgets(ids: string[]) { localStorage.setItem('dashboard_widgets', JSON.stringify(ids)); }

const ALL_WIDGETS = [
  { id: 'month_balance', label: 'Saldo do Mês' },
  { id: 'balance', label: 'Saldo Disponível' },
  { id: 'income', label: 'Receitas (Mês)' },
  { id: 'income_received', label: 'Recebidos (Mês)' },
  { id: 'income_pending', label: 'Não recebidos (Mês)' },
  { id: 'expense', label: 'Despesas (Mês)' },
  { id: 'expense_paid', label: 'Pagos (Mês)' },
  { id: 'expense_pending', label: 'Não pagos (Mês)' },

  { id: 'payable_7d', label: 'A pagar (7 dias)' },
  { id: 'receivable_7d', label: 'A receber (7 dias)' },
  { id: 'net_profit', label: 'Lucro Líquido' },
  { id: 'margin', label: 'Margem Líquida' },
];

export function DashboardCards({ valuesVisible = true }: { valuesVisible?: boolean }) {
  const { transactions, activeContext, selectedMonth, activeScope, monthlyClosings } = useFinance();
  const navigate = useNavigate();
  const [widgets, setWidgets] = useState<string[]>(DEFAULT_WIDGETS);
  useEffect(() => {
    setWidgets(loadWidgets());
  }, []);
  const [editing, setEditing] = useState(false);
  const [draggingWidgetId, setDraggingWidgetId] = useState<string | null>(null);
  const scopeLabel = activeScope.type === 'PERSONAL' ? 'Pessoal' : 'Empresa';

  const currentMonthTxs = transactions.filter((t) =>
    t.type !== 'CREDIT_CARD' && t.context === activeContext && isSameMonth(parseISO(t.date), selectedMonth)
  );

  // Valor pago/recebido considera pagamentos parciais: registrou R$ 40 de R$ 100 → 40 contam como pago
  const paidPart = (t: Transaction) => {
    const paid = getPaidAmount(t);
    if (paid > 0) return Math.min(paid, t.amount);
    return t.status === 'PAID' ? t.amount : 0;
  };
  const incomes = currentMonthTxs.filter((t) => t.type === 'INCOME').reduce((s, t) => s + t.amount, 0);
  const expenses = currentMonthTxs.filter((t) => t.type === 'EXPENSE').reduce((s, t) => s + t.amount, 0);
  const incomesReceived = currentMonthTxs
    .filter((t) => t.type === 'INCOME')
    .reduce((sum, t) => sum + paidPart(t), 0);
  const incomesPending = currentMonthTxs
    .filter((t) => t.type === 'INCOME')
    .reduce((sum, t) => sum + Math.max(0, t.amount - paidPart(t)), 0);
  const expensesPaid = currentMonthTxs
    .filter((t) => t.type !== 'INCOME')
    .reduce((sum, t) => sum + paidPart(t), 0);
  const expensesPending = currentMonthTxs
    .filter((t) => t.type !== 'INCOME')
    .reduce((sum, t) => sum + Math.max(0, t.amount - paidPart(t)), 0);
  const totalExpenses = expenses;
  const monthBalance = incomes - totalExpenses;

  const today = startOfDay(new Date());
  const nextWeek = endOfDay(addDays(today, 7));
  const upcomingTxs = transactions.filter((t) =>
    t.context === activeContext &&
    t.status === 'PENDING' &&
    isWithinInterval(parseISO(t.date), { start: today, end: nextWeek })
  );
  const payable7d = upcomingTxs.filter((t) => t.type !== 'INCOME').reduce((sum, t) => sum + Math.max(0, t.amount - paidPart(t)), 0);
  const receivable7d = upcomingTxs.filter((t) => t.type === 'INCOME').reduce((sum, t) => sum + Math.max(0, t.amount - paidPart(t)), 0);

  const toggleWidget = (id: string) => {
    const next = widgets.includes(id) ? widgets.filter((w) => w !== id) : [...widgets, id];
    setWidgets(next); saveWidgets(next);
  };

  const reorderWidgets = (draggedId: string, targetId: string) => {
    if (draggedId === targetId) return;
    const fromIndex = widgets.indexOf(draggedId);
    const toIndex = widgets.indexOf(targetId);
    if (fromIndex === -1 || toIndex === -1) return;
    const next = [...widgets];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setWidgets(next);
    saveWidgets(next);
  };

  function getCard(id: string) {
    switch (id) {
      case 'month_balance': return {
        title: `Saldo do Mês (${scopeLabel})`, value: monthBalance,
        color: monthBalance >= 0 ? 'text-emerald-600' : 'text-rose-600', icon: Wallet,
        iconBg: monthBalance >= 0 ? 'bg-emerald-50' : 'bg-rose-50',
        iconColor: monthBalance >= 0 ? 'text-emerald-600' : 'text-rose-600',
        accentBar: monthBalance >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
      };
      case 'balance': return {
        title: `Saldo Disponível (${scopeLabel})`, value: incomesReceived - expensesPaid,
        color: 'text-slate-800', icon: Wallet,
        iconBg: 'bg-blue-50', iconColor: 'text-blue-600',
        accentBar: 'bg-blue-500'
      };
      case 'income': return {
        title: 'Receitas (Mês)', value: incomes,
        color: 'text-emerald-600', icon: TrendingUp,
        iconBg: 'bg-emerald-50', iconColor: 'text-emerald-600',
        accentBar: 'bg-emerald-500'
      };
      case 'income_received': return {
        title: 'Já recebidos (Mês)', value: incomesReceived,
        color: 'text-emerald-600', icon: ArrowUpToLine,
        iconBg: 'bg-emerald-50', iconColor: 'text-emerald-600',
        accentBar: 'bg-emerald-500'
      };
      case 'income_pending': return {
        title: 'Não recebidos (Mês)', value: incomesPending,
        color: 'text-amber-600', icon: CalendarDays,
        iconBg: 'bg-amber-50', iconColor: 'text-amber-600',
        accentBar: 'bg-amber-500'
      };
      case 'expense': return {
        title: 'Despesas (Mês)', value: totalExpenses,
        color: 'text-rose-600', icon: TrendingDown,
        iconBg: 'bg-rose-50', iconColor: 'text-rose-600',
        accentBar: 'bg-rose-500'
      };
      case 'expense_paid': return {
        title: 'Já pagos (Mês)', value: expensesPaid,
        color: 'text-rose-600', icon: CheckCircle2,
        iconBg: 'bg-rose-50', iconColor: 'text-rose-600',
        accentBar: 'bg-rose-500'
      };
      case 'expense_pending': return {
        title: 'Não pagos (Mês)', value: expensesPending,
        color: 'text-amber-600', icon: Clock3,
        iconBg: 'bg-amber-50', iconColor: 'text-amber-600',
        accentBar: 'bg-amber-500'
      };

      case 'payable_7d': return {
        title: 'A pagar (7 dias)', value: payable7d,
        color: 'text-rose-600', icon: ArrowDownToLine,
        iconBg: 'bg-rose-50', iconColor: 'text-rose-600',
        accentBar: 'bg-rose-500'
      };
      case 'receivable_7d': return {
        title: 'A receber (7 dias)', value: receivable7d,
        color: 'text-emerald-600', icon: ArrowUpToLine,
        iconBg: 'bg-emerald-50', iconColor: 'text-emerald-600',
        accentBar: 'bg-emerald-500'
      };
      case 'net_profit': return {
        title: 'Lucro Líquido', value: incomes - totalExpenses,
        color: incomes - totalExpenses >= 0 ? 'text-emerald-600' : 'text-rose-600',
        icon: DollarSign,
        iconBg: incomes - totalExpenses >= 0 ? 'bg-emerald-50' : 'bg-rose-50',
        iconColor: incomes - totalExpenses >= 0 ? 'text-emerald-600' : 'text-rose-600',
        accentBar: incomes - totalExpenses >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
      };
      case 'margin': return {
        title: 'Margem Líquida', value: incomes > 0 ? ((incomes - totalExpenses) / incomes) * 100 : 0,
        color: 'text-[#1a1d21]', isPercent: true,
        icon: Percent,
        iconBg: 'bg-white', iconColor: 'text-[#1a1d21]',
        accentBar: 'bg-[#1a1d21]'
      };
      default: return null;
    }
  }

  const cards = widgets
    .map((id) => {
      const card = getCard(id);
      return card ? { id, ...card } : null;
    })
    .filter(Boolean) as { id: string; title: string; value: number; color: string; isPercent?: boolean; icon: React.ElementType; iconBg: string; iconColor: string; accentBar: string }[];
  const [animatedValues, setAnimatedValues] = useState<number[]>(cards.map(() => 0));

  useEffect(() => {
    setAnimatedValues(cards.map((card) => (valuesVisible ? card.value : 0)));
  }, [cards.length]);

  useEffect(() => {
    if (!valuesVisible) {
      setAnimatedValues(cards.map(() => 0));
      return;
    }

    let rafId = 0;
    const duration = 650;
    const start = performance.now();
    const targets = cards.map((card) => card.value);

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedValues(targets.map((target) => target * eased));
      if (progress < 1) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [valuesVisible, transactions, activeContext, selectedMonth, widgets.join('|'), scopeLabel]);

  return (
    <div>
      <button
        onClick={() => setEditing(!editing)}
        className="text-[0.72rem] font-semibold text-slate-400 hover:text-slate-600 cursor-pointer flex items-center gap-1.5 mb-4 ml-auto transition-colors"
      >
        <Settings2 className="w-3.5 h-3.5" />
        {editing ? 'Concluir Personalização' : 'Personalizar Dashboard'}
      </button>

      {(() => {
        const year = selectedMonth.getFullYear();
        const month = selectedMonth.getMonth() + 1;
        const currentClosing = monthlyClosings.find(
          (c) => c.context === activeContext && c.year === year && c.month === month
        );
        if (!currentClosing) {
          return (
            <button onClick={() => navigate('/monthly-closing')} className="block w-full text-left mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 font-medium hover:bg-amber-100 transition-colors cursor-pointer border-none">
              Mês de {format(selectedMonth, 'MMMM/yyyy', { locale: ptBR })} ainda não foi fechado. Clique para registrar.
            </button>
          );
        }
        if (currentClosing.status === 'CLOSED') {
          return (
            <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              Mês de {format(selectedMonth, 'MMMM/yyyy', { locale: ptBR })} fechado em {format(new Date(currentClosing.closedAt), "dd/MM/yyyy", { locale: ptBR })}.
            </div>
          );
        }
        return null;
      })()}

      {editing && (
        <div className="flex flex-wrap gap-1.5 mb-4 clay">
          {ALL_WIDGETS.map((w) => (
            <button
              key={w.id}
              onClick={() => toggleWidget(w.id)}
              className={`text-[0.72rem] font-semibold px-3 py-1.5 rounded-2xl border cursor-pointer transition-all duration-200 ${
                widgets.includes(w.id)
                  ? 'clay-btn-primary'
                  : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:text-slate-700 hover:shadow-[0_1px_3px_rgba(0,0,0,0.04)]'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      )}

      <div className={`grid gap-4 ${cards.length <= 2 ? 'grid-cols-1 md:grid-cols-2' : cards.length === 3 ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'}`}>
        {cards.map((card, index) => {
          const isHero = index === 0;
          return (
          <motion.div
            key={card.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: index * 0.05, ease: 'easeOut' }}
            draggable
            onDragStart={() => setDraggingWidgetId(card.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (draggingWidgetId) reorderWidgets(draggingWidgetId, card.id);
              setDraggingWidgetId(null);
            }}
            onDragEnd={() => setDraggingWidgetId(null)}
            className={cn(
              "p-6 transition-colors duration-200 relative overflow-hidden rounded-2xl",
              isHero ? "bg-[#1c1f23] text-white" : "bg-[#f7f8f7] text-[#1a1d21]",
              "cursor-grab active:cursor-grabbing",
              draggingWidgetId === card.id && "opacity-60"
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className={cn("text-[0.8rem] mb-2 font-medium select-none", isHero ? "text-white/60" : "text-[#9aa1ac]")}>{card.title}</div>
                <div className={cn('text-[1.7rem] font-bold tracking-tight leading-none tabular-nums', isHero ? 'text-white' : 'text-[#1a1d21]')}>
                  {valuesVisible
                    ? (card.isPercent ? `${(animatedValues[index] ?? 0).toFixed(1)}%` : formatCurrency(animatedValues[index] ?? 0))
                    : '••••••'}
                </div>
              </div>
              <div className={cn(`w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0`, isHero ? 'bg-white/10' : 'bg-white')}>
                <card.icon className={cn(`w-5 h-5`, isHero ? 'text-white' : card.iconColor)} />
              </div>
            </div>
          </motion.div>
          );
        })}
      </div>
    </div>
  );
}
