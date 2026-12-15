import { useCallback, useEffect, useRef, useState } from 'react';
import { Paperclip, Trash2, FileText } from 'lucide-react';
import { useFinance } from '../hooks/useFinance';
import { FINANCE_REALTIME_EVENT, type FinanceChange } from '../lib/realtime';
import type { AttachmentRecord } from '../services/attachments.server';

function scopeQuery(scope: ReturnType<typeof useFinance>['activeScope']): string {
  const params = new URLSearchParams();
  params.set('scopeType', scope.type);
  if (scope.type === 'ACCOUNT') params.set('accountId', scope.accountId);
  return params.toString();
}

export function TransactionAttachments({ transactionId }: { transactionId: string }) {
  const { activeScope, notify } = useFinance();
  const [items, setItems] = useState<AttachmentRecord[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const query = scopeQuery(activeScope);

  const load = useCallback(async () => {
    const response = await fetch(`/api/attachments?${query}&transactionRef=${encodeURIComponent(transactionId)}`);
    if (!response.ok) {
      const json = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(json?.error || 'Não foi possível carregar os anexos.');
      return;
    }
    const json = await response.json();
    if (json?.ok) {
      setItems(json.data as AttachmentRecord[]);
      setError(null);
    }
  }, [query, transactionId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const onSync = (event: Event) => {
      const change = (event as CustomEvent<FinanceChange | null>).detail;
      if (!change || change.table === 'transaction_attachments') void load();
    };
    window.addEventListener(FINANCE_REALTIME_EVENT, onSync);
    return () => window.removeEventListener(FINANCE_REALTIME_EVENT, onSync);
  }, [load]);

  const upload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.set('file', file);
      formData.set('transactionRef', transactionId);
      const response = await fetch(`/api/attachments?${query}`, { method: 'POST', body: formData });
      const json = await response.json().catch(() => ({ ok: false, error: `HTTP ${response.status}` }));
      if (!response.ok || !json.ok) throw new Error(json.error || 'Falha no upload');
      await load();
      notify('Anexo enviado.', 'success');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Falha no upload');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Remover este anexo? Esta ação não pode ser desfeita.')) return;
    setError(null);
    try {
      const response = await fetch(`/api/attachments?${query}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) {
        const json = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(json?.error || 'Não foi possível remover o anexo.');
      }
      await load();
      notify('Anexo removido.', 'success');
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'Não foi possível remover o anexo.');
    }
  };

  return (
    <div className="pt-2 border-t border-[#f3f4f2] space-y-2">
      <label className="text-[0.68rem] font-bold text-[#9aa1ac] uppercase tracking-[0.06em] flex items-center gap-1.5">
        <Paperclip className="w-3.5 h-3.5" /> Boletos e recibos
      </label>
      {items.map((item) => (
        <div key={item.id} className="flex items-center gap-2 rounded-xl bg-[#f6f7f9] px-3 py-2">
          <FileText className="w-4 h-4 text-[#9aa1ac] shrink-0" />
          <a
            href={`/api/attachments?${query}&file=${item.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 flex-1 truncate text-xs font-medium text-[#1a1d21] hover:underline"
          >
            {item.filename}
          </a>
          <button type="button" onClick={() => remove(item.id)} aria-label={`Remover ${item.filename}`} className="text-[#9aa1ac] hover:text-rose-600 cursor-pointer border-none bg-transparent">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp"
        disabled={uploading}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) upload(file);
        }}
        className="block w-full text-xs text-[#5f6672] file:mr-3 file:rounded-lg file:border-none file:bg-[#1a1d21] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:opacity-90 cursor-pointer"
      />
      {uploading && <p className="text-xs text-[#9aa1ac]">Enviando…</p>}
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
