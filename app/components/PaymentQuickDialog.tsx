import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { format } from 'date-fns';
import { formatCurrency } from '../lib/utils';

interface PaymentQuickDialogProps {
  tx: { title: string; amount: number; type: string; payments?: { amount: number }[] };
  onConfirm: (amount: number, date: string) => Promise<void> | void;
  onClose: () => void;
}

/** Diálogo rápido: registra o valor pago/recebido parcial de um lançamento direto na lista. */
export default function PaymentQuickDialog({ tx, onConfirm, onClose }: PaymentQuickDialogProps) {
  const paid = (tx.payments || []).reduce((sum, p) => sum + p.amount, 0);
  const remaining = Math.max(0, tx.amount - paid);
  const today = format(new Date(), 'yyyy-MM-dd');
  const label = tx.type === 'INCOME' ? 'recebido' : 'pago';
  const titleId = useId();
  const [valueStr, setValueStr] = useState(
    () => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(remaining)
  );
  const [dateStr, setDateStr] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '');
    if (!digits) {
      setValueStr('');
      return;
    }
    setValueStr(
      new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(parseInt(digits, 10) / 100)
    );
  };

  const handleConfirm = async () => {
    const value = parseFloat(valueStr.replace(/\./g, '').replace(',', '.'));
    if (Number.isNaN(value) || value <= 0) {
      setError(`Informe um valor ${label} maior que zero.`);
      return;
    }
    if (value > remaining + 0.005) {
      setError(`O valor máximo é ${formatCurrency(remaining)}.`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(value, dateStr || today);
      onClose();
    } catch (submitError) {
      // Keep the dialog open with the same values so the user can retry.
      setError(submitError instanceof Error ? submitError.message : 'Não foi possível registrar o pagamento.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] bg-black/35 flex flex-col items-center justify-center p-4"
      onClick={submitting ? undefined : onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        initial={{ opacity: 0, scale: 0.96, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 15 }}
        transition={{ type: 'spring', duration: 0.3 }}
        className="bg-surface rounded-2xl shadow-xl w-full max-w-sm overflow-hidden relative border border-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <button
            onClick={onClose}
            disabled={submitting}
            aria-label="Fechar"
            className="absolute top-4 right-4 w-9 h-9 shrink-0 flex items-center justify-center bg-[#f6f7f9] hover:bg-[#eef0f2] rounded-full text-[#5f6672] hover:text-[#1a1d21] transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
          <h3 id={titleId} className="text-[1.05rem] font-bold text-slate-800 tracking-tight pr-10">Valor {label}</h3>
          <p className="text-[0.85rem] text-slate-500 mt-1 leading-relaxed">
            {tx.title} — {label} {formatCurrency(paid)} de {formatCurrency(tx.amount)} · resta {formatCurrency(remaining)}
          </p>
          <label className="block mt-4">
            <span className="text-[0.68rem] font-bold text-slate-400 uppercase tracking-[0.06em]">Valor {label} (R$)</span>
            <input
              ref={inputRef}
              type="text"
              inputMode="numeric"
              aria-label={`Valor ${label}`}
              aria-invalid={Boolean(error)}
              value={valueStr}
              onChange={handleChange}
              className="clay-input mt-1 w-full px-4 py-2.5 outline-none transition-all"
            />
          </label>
          <label className="block mt-3">
            <span className="text-[0.68rem] font-bold text-slate-400 uppercase tracking-[0.06em]">Data</span>
            <input
              type="date"
              aria-label={`Data do valor ${label}`}
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="clay-input mt-1 w-full px-4 py-2.5 outline-none transition-all"
            />
          </label>
          {error && (
            <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </p>
          )}
        </div>
        <div className="flex gap-2.5 px-6 pb-6">
          <button
            onClick={onClose}
            disabled={submitting}
            className="flex-1 px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer text-sm font-medium disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            onClick={() => void handleConfirm()}
            disabled={submitting}
            className={`flex-1 px-4 py-2 text-white rounded-lg cursor-pointer text-sm font-medium disabled:opacity-60 ${tx.type === 'INCOME' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {submitting ? 'Registrando...' : `Registrar ${label}`}
          </button>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
}
