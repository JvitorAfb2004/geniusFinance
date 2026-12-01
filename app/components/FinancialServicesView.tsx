import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Save, X } from 'lucide-react';
import { useFinance } from '../hooks/useFinance';
import { formatCurrency } from '../lib/utils';

interface FinancialService {
  id: string;
  name: string;
  value: number;
}

function scopeQuery(scope: ReturnType<typeof useFinance>['activeScope']): string {
  const params = new URLSearchParams({ scopeType: scope.type });
  if (scope.type === 'ACCOUNT') params.set('accountId', scope.accountId);
  return params.toString();
}

export function FinancialServicesView() {
  const { activeScope } = useFinance();
  const [items, setItems] = useState<FinancialService[]>([]);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = scopeQuery(activeScope);

  const load = useCallback(async () => {
    const response = await fetch(`/api/finance?${query}&resource=financial-services`);
    if (!response.ok) return;
    const json = await response.json();
    if (json?.ok) setItems(json.data as FinancialService[]);
  }, [query]);

  useEffect(() => { load(); }, [load]);

  const reset = () => {
    setName('');
    setValue('');
    setEditingId(null);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const numericValue = Number(value.replace(',', '.'));
    if (!name.trim() || !Number.isFinite(numericValue)) {
      setError('Informe nome e valor do serviço.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/finance?${query}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'financial-services',
          intent: editingId ? 'update' : 'create',
          id: editingId ?? undefined,
          name: name.trim(),
          value: numericValue,
        }),
      });
      const json = await response.json().catch(() => ({ ok: false, error: `HTTP ${response.status}` }));
      if (!response.ok || !json.ok) throw new Error(json.error || 'Falha ao salvar');
      reset();
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Falha ao salvar');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    await fetch(`/api/finance?${query}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resource: 'financial-services', intent: 'delete', id }),
    });
    await load();
  };

  const startEdit = (item: FinancialService) => {
    setEditingId(item.id);
    setName(item.name);
    setValue(String(item.value));
  };

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={save} className="clay p-5 flex flex-col sm:flex-row sm:items-end gap-3">
        <div className="flex-1">
          <label className="text-[0.68rem] font-bold text-[#9aa1ac] uppercase tracking-[0.06em]">Serviço / procedimento</label>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ex.: Limpeza de pele"
            className="mt-1 w-full clay-input px-4 py-2.5 outline-none text-sm"
          />
        </div>
        <div className="w-full sm:w-40">
          <label className="text-[0.68rem] font-bold text-[#9aa1ac] uppercase tracking-[0.06em]">Valor (R$)</label>
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            inputMode="decimal"
            placeholder="0,00"
            className="mt-1 w-full clay-input px-4 py-2.5 outline-none text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1a1d21] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60 cursor-pointer"
        >
          {editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {editingId ? 'Salvar' : 'Adicionar'}
        </button>
        {editingId && (
          <button type="button" onClick={reset} className="inline-flex items-center justify-center rounded-xl bg-[#f6f7f9] px-4 py-2.5 text-sm font-bold text-[#5f6672] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        )}
      </form>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      <div className="clay divide-y divide-[#f3f4f2]">
        {items.length === 0 && <p className="p-5 text-sm text-[#9aa1ac]">Nenhum serviço cadastrado ainda.</p>}
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-3 px-5 py-3">
            <span className="flex-1 text-sm font-medium text-[#1a1d21]">{item.name}</span>
            <span className="text-sm font-bold text-[#1a1d21]">{formatCurrency(item.value)}</span>
            <button type="button" onClick={() => startEdit(item)} aria-label={`Editar ${item.name}`} className="text-[#9aa1ac] hover:text-[#1a1d21] cursor-pointer border-none bg-transparent">
              <Pencil className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => remove(item.id)} aria-label={`Excluir ${item.name}`} className="text-[#9aa1ac] hover:text-rose-600 cursor-pointer border-none bg-transparent">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
