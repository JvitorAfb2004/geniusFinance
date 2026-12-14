import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Save, HandCoins } from 'lucide-react';
import { useFinance } from '../hooks/useFinance';
import { formatCurrency } from '../lib/utils';
import { Modal } from './Modal';

interface Partner {
  id: string;
  name: string;
  commissionType: 'percent' | 'fixed';
  commissionValue: number;
}

interface Commission {
  id: string;
  partnerId: string | null;
  transactionRef: string | null;
  amount: number;
  status: string;
  createdAt: string;
}

function scopeQuery(scope: ReturnType<typeof useFinance>['activeScope']): string {
  const params = new URLSearchParams({ scopeType: scope.type });
  if (scope.type === 'ACCOUNT') params.set('accountId', scope.accountId);
  return params.toString();
}

export function PartnersView() {
  const { activeScope } = useFinance();
  const [partners, setPartners] = useState<Partner[]>([]);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [name, setName] = useState('');
  const [commissionType, setCommissionType] = useState<'percent' | 'fixed'>('percent');
  const [commissionValue, setCommissionValue] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = scopeQuery(activeScope);

  const load = useCallback(async () => {
    const [partnerResponse, commissionResponse] = await Promise.all([
      fetch(`/api/finance?${query}&resource=partners`),
      fetch(`/api/finance?${query}&resource=commissions`),
    ]);
    if (partnerResponse.ok) {
      const json = await partnerResponse.json();
      if (json?.ok) setPartners(json.data as Partner[]);
    }
    if (commissionResponse.ok) {
      const json = await commissionResponse.json();
      if (json?.ok) setCommissions(json.data as Commission[]);
    }
  }, [query]);

  useEffect(() => { load(); }, [load]);

  const closeModal = () => {
    setName('');
    setCommissionType('percent');
    setCommissionValue('');
    setEditingId(null);
    setError(null);
    setShowModal(false);
  };

  const openNew = () => {
    setName('');
    setCommissionType('percent');
    setCommissionValue('');
    setEditingId(null);
    setError(null);
    setShowModal(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const numericValue = Number(commissionValue.replace(',', '.'));
    if (!name.trim() || !Number.isFinite(numericValue) || numericValue < 0) {
      setError('Informe nome e comissão válidos.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/finance?${query}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'partners',
          intent: editingId ? 'update' : 'create',
          id: editingId ?? undefined,
          name: name.trim(),
          commissionType,
          commissionValue: numericValue,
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
      body: JSON.stringify({ resource: 'partners', intent: 'delete', id }),
    });
    await load();
  };

  const startEdit = (partner: Partner) => {
    setEditingId(partner.id);
    setName(partner.name);
    setCommissionType(partner.commissionType);
    setCommissionValue(String(partner.commissionValue));
    setError(null);
    setShowModal(true);
  };

  const partnerName = (id: string | null) => partners.find((partner) => partner.id === id)?.name ?? 'Parceiro';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1a1d21] px-4 py-2.5 text-sm font-bold text-white cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Novo parceiro
        </button>
      </div>

      <div className="clay divide-y divide-[#f3f4f2]">
        {partners.length === 0 && <p className="p-5 text-sm text-[#9aa1ac]">Nenhum parceiro cadastrado ainda.</p>}
        {partners.map((partner) => (
          <div key={partner.id} className="flex items-center gap-3 px-5 py-3">
            <span className="flex-1 text-sm font-medium text-[#1a1d21]">{partner.name}</span>
            <span className="text-sm text-[#5f6672]">
              {partner.commissionType === 'percent' ? `${partner.commissionValue}%` : formatCurrency(partner.commissionValue)}
            </span>
            <button type="button" onClick={() => startEdit(partner)} aria-label={`Editar ${partner.name}`} className="text-[#9aa1ac] hover:text-[#1a1d21] cursor-pointer border-none bg-transparent">
              <Pencil className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => remove(partner.id)} aria-label={`Excluir ${partner.name}`} className="text-[#9aa1ac] hover:text-rose-600 cursor-pointer border-none bg-transparent">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="clay p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-[#1a1d21]"><HandCoins className="w-4 h-4" /> Comissões geradas</h2>
        <p className="mt-1 text-xs text-[#9aa1ac]">Geradas automaticamente quando uma receita vinculada a um parceiro é marcada como paga.</p>
        <div className="mt-3 divide-y divide-[#f3f4f2]">
          {commissions.length === 0 && <p className="py-3 text-sm text-[#9aa1ac]">Nenhuma comissão gerada ainda.</p>}
          {commissions.map((commission) => (
            <div key={commission.id} className="flex items-center gap-3 py-2.5">
              <span className="flex-1 text-sm text-[#1a1d21]">{partnerName(commission.partnerId)}</span>
              <span className="text-xs uppercase tracking-wide text-[#9aa1ac]">{commission.status}</span>
              <span className="text-sm font-bold text-[#1a1d21]">{formatCurrency(commission.amount)}</span>
            </div>
          ))}
        </div>
      </div>

      {showModal && (
        <Modal title={editingId ? 'Editar parceiro' : 'Novo parceiro'} onClose={closeModal} maxWidth="max-w-md">
          <form onSubmit={save} className="flex flex-col gap-4">
            {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
            <div>
              <label className="text-[0.68rem] font-bold text-[#9aa1ac] uppercase tracking-[0.06em]">Parceiro / indicador</label>
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Breno" autoFocus className="mt-1 w-full clay-input px-4 py-2.5 outline-none text-sm" />
            </div>
            <div>
              <label className="text-[0.68rem] font-bold text-[#9aa1ac] uppercase tracking-[0.06em]">Tipo</label>
              <select value={commissionType} onChange={(event) => setCommissionType(event.target.value === 'fixed' ? 'fixed' : 'percent')} className="mt-1 w-full clay-input px-3 py-2.5 outline-none text-sm">
                <option value="percent">Percentual (%)</option>
                <option value="fixed">Valor fixo (R$)</option>
              </select>
            </div>
            <div>
              <label className="text-[0.68rem] font-bold text-[#9aa1ac] uppercase tracking-[0.06em]">{commissionType === 'percent' ? 'Comissão (%)' : 'Comissão (R$)'}</label>
              <input value={commissionValue} onChange={(event) => setCommissionValue(event.target.value)} inputMode="decimal" placeholder="0" className="mt-1 w-full clay-input px-4 py-2.5 outline-none text-sm" />
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
              <button type="button" onClick={closeModal} disabled={saving} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 cursor-pointer disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1a1d21] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60 cursor-pointer">
                <Save className="w-4 h-4" /> {saving ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
