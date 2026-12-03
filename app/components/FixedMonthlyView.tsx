import React, { useMemo, useState } from 'react';
import { useFinance } from '../hooks/useFinance';
import { TransactionTable } from './TransactionTable';
import { TrendingUp, TrendingDown, Sparkles } from 'lucide-react';
import { formatCurrency } from '../lib/utils';
import { detectRecurring } from '../lib/recurrenceDetector';
import { format, isSameMonth, parseISO } from 'date-fns';
import { useAnimatedValue } from '../hooks/useAnimatedValue';


export function FixedMonthlyView() {
  const { transactions, activeContext, selectedMonth, addTransaction, notify } = useFinance();
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [confirmingTitle, setConfirmingTitle] = useState<string | null>(null);

  const currentTxs = transactions.filter((t) =>
    t.type !== 'CREDIT_CARD' && t.context === activeContext &&
    t.isFixed &&
    isSameMonth(parseISO(t.date), selectedMonth)
  );

  const totalFixedIncomes = currentTxs.filter((t) => t.type === 'INCOME').reduce((acc, t) => acc + t.amount, 0);
  const totalFixedExpenses = currentTxs.filter((t) => t.type === 'EXPENSE').reduce((acc, t) => acc + t.amount, 0);

  const animIncomes = useAnimatedValue(totalFixedIncomes);
  const animExpenses = useAnimatedValue(totalFixedExpenses);

  const suggestions = useMemo(() => {
    const filtered = transactions.filter((t) => t.context === activeContext);
    return detectRecurring(filtered).filter((s) => !confirmed.has(s.title));
  }, [transactions, activeContext, confirmed]);

  async function handleConfirm(s: typeof suggestions[0]) {
    if (confirmingTitle) return;
    setConfirmingTitle(s.title);
    try {
      // Use the month the user is viewing (local time), not "today" in UTC.
      await addTransaction(
        { title: s.title, amount: s.amount, date: format(selectedMonth, 'yyyy-MM-01'), type: s.type, status: 'PENDING', context: activeContext },
        'FIXED',
      );
      setConfirmed((prev) => new Set(prev).add(s.title));
      notify(`Recorrência "${s.title}" adicionada.`, 'success');
    } catch {
      // The provider already surfaced the error toast.
    } finally {
      setConfirmingTitle(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="p-5 flex items-center gap-4">
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-lg"><TrendingUp className="w-6 h-6" /></div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Lançamentos Fixos (Receitas)</p>
            <p className="text-xl font-bold text-gray-900">{formatCurrency(animIncomes)}</p>
          </div>
        </div>
        <div className="p-5 flex items-center gap-4">
          <div className="p-3 bg-rose-50 text-rose-600 rounded-lg"><TrendingDown className="w-6 h-6" /></div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Lançamentos Fixos (Despesas)</p>
            <p className="text-xl font-bold text-gray-900">{formatCurrency(animExpenses)}</p>
          </div>
        </div>
      </div>

      {suggestions.length > 0 && (
        <div className="clay p-5 space-y-3">
          <div className="flex items-center gap-2 text-purple-700">
            <Sparkles className="w-5 h-5" />
            <h3 className="font-semibold text-sm">Transações que parecem recorrentes</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {suggestions.slice(0, 6).map((s) => (
              <div key={s.title} className="border border-slate-100 rounded-lg p-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-700 truncate max-w-[180px]">{s.title}</p>
                  <p className="text-xs text-slate-500">{formatCurrency(s.amount)} • {s.confidence >= 0.8 ? 'Muito provável' : 'Provável'}</p>
                </div>
                <button
                  onClick={() => void handleConfirm(s)}
                  disabled={confirmingTitle !== null}
                  className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer text-sm font-medium flex-shrink-0 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {confirmingTitle === s.title ? 'Adicionando...' : 'Confirmar'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="clay flex flex-col">
        <div className="p-6 border-b border-slate-100">
          <h2 className="text-xl font-bold font-sans text-gray-900">Lançamentos Fixos do Mês</h2>
          <p className="text-sm text-gray-500 mt-1">Contas e assinaturas que se repetem todos os meses.</p>
        </div>
        <div className="p-4">
          <TransactionTable hideHeaderTitle fixedOnly />
        </div>
      </div>
    </div>
  );
}
