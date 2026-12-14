import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Save } from 'lucide-react';
import { useFinance } from '../hooks/useFinance';
import { formatCurrency } from '../lib/utils';
import { Modal } from './Modal';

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
  const [showModal, setShowModal] = useState(false);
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

  const closeModal = () => {
    setName('');
    setValue('');
    setEditingId(null);
    setError(null);
    setShowModal(false);
  };

  const openNew = () => {
    setName('');
    setValue('');
    setEditingId(null);
    setError(null);
    setShowModal(true);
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
      closeModal();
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
    setError(null);
    setShowModal(true);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1a1d21] px-4 py-2.5 text-sm font-bold text-white cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Novo serviço
        </button>
      </div>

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

      {showModal && (
        <Modal title={editingId ? 'Editar serviço' : 'Novo serviço'} onClose={closeModal} maxWidth="max-w-md">
          <form onSubmit={save} className="flex flex-col gap-4">
            {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
            <div>
              <label className="text-[0.68rem] font-bold text-[#9aa1ac] uppercase tracking-[0.06em]">Serviço / procedimento</label>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ex.: Limpeza de pele"
                autoFocus
                className="mt-1 w-full clay-input px-4 py-2.5 outline-none text-sm"
              />
            </div>
            <div>
              <label className="text-[0.68rem] font-bold text-[#9aa1ac] uppercase tracking-[0.06em]">Valor (R$)</label>
              <input
                value={value}
                onChange={(event) => setValue(event.target.value)}
                inputMode="decimal"
                placeholder="0,00"
                className="mt-1 w-full clay-input px-4 py-2.5 outline-none text-sm"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
              <button type="button" onClick={closeModal} disabled={saving} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 cursor-pointer disabled:opacity-50">Cancelar</button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1a1d21] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-4 h-4" /> {saving ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
