import { createPortal } from 'react-dom';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useFinance } from '../hooks/useFinance';
import { SpendingLimit, ContextType } from '../types';
import { SECTION_LABELS } from '../lib/categories';
import { X, Search } from 'lucide-react';
import { motion } from 'motion/react';

export function SpendingLimitModal({
  onClose,
  initialData,
}: {
  onClose: () => void;
  initialData?: SpendingLimit;
}) {
  const { addSpendingLimit, updateSpendingLimit, deleteSpendingLimit, categories, activeScope, notify } = useFinance();
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState(initialData?.name || '');
  const [amountStr, setAmountStr] = useState(() => {
    if (initialData?.limitAmount) {
      return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(initialData.limitAmount);
    }
    return '';
  });
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>(initialData?.categoryIds || []);
  const [categorySearch, setCategorySearch] = useState('');
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const categoryDropdownRef = useRef<HTMLDivElement>(null);
  const [hasMonthLimit, setHasMonthLimit] = useState(!!initialData?.month);
  const [limitMonth, setLimitMonth] = useState(initialData?.month || new Date().getMonth() + 1);
  const [limitYear, setLimitYear] = useState(initialData?.year || new Date().getFullYear());

  const context: ContextType = activeScope.type === 'PERSONAL' ? 'PERSONAL' : 'BUSINESS';

  const filteredCategories = useMemo(() => {
    if (!categorySearch) return categories;
    const q = categorySearch.toLowerCase();
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, categorySearch]);

  const groupedCategories = useMemo(() => {
    const sections = ['RECEITA', 'CUSTOS', 'DESPESAS'] as const;
    return sections.map((section) => ({
      section,
      label: SECTION_LABELS[section],
      items: filteredCategories
        .filter((c) => c.section === section)
        .sort((a, b) => a.order - b.order),
    }));
  }, [filteredCategories]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(e.target as Node)) {
        setShowCategoryDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const numericValue = e.target.value.replace(/\D/g, '');
    if (!numericValue) {
      setAmountStr('');
      return;
    }
    const formatted = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(parseInt(numericValue, 10) / 100);
    setAmountStr(formatted);
  };

  const getNumericAmount = () => {
    if (!amountStr) return 0;
    return parseFloat(amountStr.replace(/\./g, '').replace(',', '.'));
  };

  const toggleCategory = (catId: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Informe um nome para o limite.');
      return;
    }
    if (selectedCategoryIds.length === 0) {
      setFormError('Selecione ao menos uma categoria.');
      return;
    }
    const val = getNumericAmount();
    if (isNaN(val) || val <= 0) {
      setFormError('Informe um valor maior que zero.');
      return;
    }

    setSubmitting(true);
    try {
      const data = {
        name: name.trim(),
        limitAmount: val,
        categoryIds: selectedCategoryIds,
        ...(hasMonthLimit ? { month: limitMonth, year: limitYear } : { month: undefined, year: undefined }),
      };
      if (initialData) {
        await updateSpendingLimit(initialData.id, data);
      } else {
        await addSpendingLimit({ ...data, context });
      }
      notify(initialData ? 'Limite atualizado.' : 'Limite criado.', 'success');
      onClose();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Não foi possível salvar o limite.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!initialData) return;
    if (!confirm('Excluir este limite de gasto?')) return;
    setSubmitting(true);
    try {
      await deleteSpendingLimit(initialData.id);
      notify('Limite excluído.', 'success');
      onClose();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Não foi possível excluir o limite.');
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
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', duration: 0.3 }}
        className="bg-surface rounded-2xl shadow-xl border border-slate-100 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-lg font-bold font-sans text-text-primary">
              {initialData ? 'Editar Limite' : 'Novo Limite de Gasto'}
            </h3>
            <p className="text-xs text-text-secondary mt-0.5 font-medium">
              {initialData ? 'Atualize os dados do limite' : 'Defina um teto de gastos por categoria'}
            </p>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="border-b border-slate-100 mx-6" />

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {formError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {formError}
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Nome do Limite</label>
            <input
              required
              type="text"
              placeholder="Ex: Alimentação, Lazer..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-border rounded-lg px-4 py-2.5 focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none transition-all placeholder:text-text-muted bg-surface"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Valor Limite (R$)</label>
            <input
              required
              type="text"
              inputMode="numeric"
              placeholder="0,00"
              value={amountStr}
              onChange={handleAmountChange}
              className="w-full border border-border rounded-lg px-4 py-2.5 focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none transition-all placeholder:text-text-muted bg-surface"
            />
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasMonthLimit}
                onChange={(e) => setHasMonthLimit(e.target.checked)}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Limitar a um mês específico</span>
            </label>
            {hasMonthLimit && (
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={limitMonth}
                  onChange={(e) => setLimitMonth(parseInt(e.target.value))}
                  className="border border-border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-surface"
                >
                  {['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'].map((label, i) => (
                    <option key={i + 1} value={i + 1}>{label}</option>
                  ))}
                </select>
                <select
                  value={limitYear}
                  onChange={(e) => setLimitYear(parseInt(e.target.value))}
                  className="border border-border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-surface"
                >
                  {[new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1].map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="space-y-1.5" ref={categoryDropdownRef}>
            <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Categorias</label>
            <div className="relative">
              <div className="flex items-center border border-border rounded-lg focus-within:ring-2 focus-within:ring-primary/30 focus-within:border-primary transition-all bg-surface">
                <Search className="w-4 h-4 text-gray-400 ml-3 flex-shrink-0" />
                <input
                  type="text"
                  placeholder="Buscar categorias..."
                  value={showCategoryDropdown ? categorySearch : ''}
                  onChange={(e) => {
                    setCategorySearch(e.target.value);
                    if (!showCategoryDropdown) setShowCategoryDropdown(true);
                  }}
                  onFocus={() => {
                    setShowCategoryDropdown(true);
                    setCategorySearch('');
                  }}
                  className="w-full px-3 py-2.5 outline-none text-sm bg-transparent"
                />
              </div>

              {showCategoryDropdown && (
                <div className="absolute z-20 mt-1 w-full bg-surface border border-border rounded-xl shadow-lg max-h-56 overflow-y-auto">
                  {groupedCategories.map((group) =>
                    group.items.length > 0 ? (
                      <div key={group.section}>
                        <div className="px-3 py-1.5 text-xs font-semibold text-gray-400 uppercase bg-gray-50">
                          {group.label}
                        </div>
                        {group.items.map((cat) => {
                          const selected = selectedCategoryIds.includes(cat.id);
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => toggleCategory(cat.id)}
                              className={`w-full px-3 py-2 text-sm text-left hover:bg-blue-50 cursor-pointer transition-colors flex items-center gap-2 ${
                                selected ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700'
                              }`}
                            >
                              <input type="checkbox" checked={selected} readOnly className="rounded" />
                              {cat.name}
                            </button>
                          );
                        })}
                      </div>
                    ) : null
                  )}
                  {filteredCategories.length === 0 && categorySearch && (
                    <div className="px-3 py-3 text-sm text-gray-400 text-center">
                      Nenhuma categoria encontrada.
                    </div>
                  )}
                </div>
              )}
            </div>

            {selectedCategoryIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-2">
                {selectedCategoryIds.map((id) => {
                  const cat = categories.find((c) => c.id === id);
                  if (!cat) return null;
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-700"
                    >
                      {cat.name}
                      <button
                        type="button"
                        onClick={() => setSelectedCategoryIds((prev) => prev.filter((cid) => cid !== id))}
                        className="hover:text-blue-900 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-6 pb-2 flex gap-3">
            {initialData && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={submitting}
                className="px-4 py-3.5 rounded-xl border border-red-100 text-red-600 hover:bg-red-50/50 hover:text-red-700 disabled:opacity-60 disabled:cursor-not-allowed font-semibold text-sm transition-all cursor-pointer active:scale-[0.98]"
              >
                Excluir
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 disabled:cursor-not-allowed border-none text-white font-semibold py-3.5 rounded-xl shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:shadow-md transition-all focus:ring-4 focus:ring-slate-900/5 active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
            >
              {submitting && (
                <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              )}
              {submitting ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>,
    document.body
  );
}
