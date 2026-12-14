import { Link, useLoaderData, useParams } from 'react-router';
import { eq } from 'drizzle-orm';
import { db } from '~/db/index.server';
import { documentValidations } from '~/db/schema';
import { isValidValidationCode, normalizeValidationCode } from '~/lib/documentValidation';

interface ValidationRecord {
  code: string;
  title: string;
  templateName: string;
  issuedAt: string;
  issuerName?: string;
  status: 'VALID' | 'REVOKED';
}

type ValidationState =
  | { kind: 'loading'; code: string }
  | { kind: 'invalid'; code: string }
  | { kind: 'not-found'; code: string }
  | { kind: 'error'; code: string }
  | { kind: 'found'; code: string; record: ValidationRecord };

function formatIssuedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' });
}

// Página pública (sem login) lida pelo QRCode impresso. Mostra só metadados de
// autenticidade — nunca CPF, valores ou o corpo do documento.
export async function loader({ params }: { params: { code?: string } }): Promise<ValidationState> {
  const code = normalizeValidationCode(params.code ?? '');
  if (!isValidValidationCode(code)) return { kind: 'invalid', code };

  const [row] = await db
    .select()
    .from(documentValidations)
    .where(eq(documentValidations.code, code))
    .limit(1);

  if (!row) return { kind: 'not-found', code };

  return {
    kind: 'found',
    code,
    record: {
      code: row.code,
      title: row.title,
      templateName: row.templateName ?? '',
      issuedAt: row.issuedAt,
      issuerName: row.issuerName ?? undefined,
      status: row.status === 'REVOKED' ? 'REVOKED' : 'VALID',
    },
  };
}

export default function ValidarDocumentoRoute() {
  const state = useLoaderData<typeof loader>() as ValidationState;
  const { code } = state;

  return (
    <div className="min-h-[100dvh] bg-bg text-text-primary flex flex-col">
      <header className="px-5 sm:px-8 py-5 border-b border-border bg-white">
        <Link to="/" className="inline-flex items-center gap-2.5 no-underline">
          <span className="w-9 h-9 rounded-xl bg-primary text-white text-base font-bold flex items-center justify-center">G</span>
          <span className="font-bold tracking-tight text-lg text-text-primary">CESST Finance</span>
        </Link>
      </header>

      <main className="flex-1 flex items-start sm:items-center justify-center px-4 py-10">
        <div className="w-full max-w-lg bg-white border border-border rounded-2xl shadow-sm p-7 sm:p-9">
          {state.kind === 'loading' && (
            <div className="flex flex-col items-center gap-3 py-6">
              <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-primary" />
              <p className="text-sm text-text-secondary">Conferindo o código {code || '—'}…</p>
            </div>
          )}

          {state.kind === 'invalid' && (
            <>
              <h1 className="text-xl font-bold text-slate-800">Código inválido</h1>
              <p className="mt-2 text-sm text-text-secondary leading-relaxed">
                Um código de validação tem 5 caracteres (letras e números, sem I, L, O, 0 ou 1). Confira e digite novamente.
              </p>
            </>
          )}

          {(state.kind === 'not-found' || state.kind === 'error') && (
            <>
              <h1 className="text-xl font-bold text-slate-800">
                {state.kind === 'not-found' ? 'Documento não encontrado' : 'Não foi possível validar agora'}
              </h1>
              <p className="mt-2 text-sm text-text-secondary leading-relaxed">
                {state.kind === 'not-found'
                  ? `Nenhum registro para o código ${code}. Pode ter sido cancelado ou digitado errado.`
                  : 'Tente novamente em instantes.'}
              </p>
            </>
          )}

          {state.kind === 'found' && (
            <>
              <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[0.72rem] font-semibold uppercase tracking-wider ${state.record.status === 'VALID' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                <span className={`w-2 h-2 rounded-full ${state.record.status === 'VALID' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                {state.record.status === 'VALID' ? 'Documento válido' : 'Documento revogado'}
              </div>

              <h1 className="mt-4 text-xl font-bold text-slate-800 break-words">{state.record.title || 'Documento'}</h1>
              <p className="mt-1 text-sm text-text-secondary">Modelo: {state.record.templateName || '—'}</p>

              <dl className="mt-6 flex flex-col gap-3 text-sm">
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-2.5">
                  <dt className="text-text-secondary">Código</dt>
                  <dd className="font-bold tracking-[0.16em] font-mono">{state.record.code}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-2.5">
                  <dt className="text-text-secondary">Emitido em</dt>
                  <dd className="font-medium text-right">{formatIssuedAt(state.record.issuedAt)}</dd>
                </div>
                {state.record.issuerName && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-text-secondary">Emitido por</dt>
                    <dd className="font-medium text-right">{state.record.issuerName}</dd>
                  </div>
                )}
              </dl>

              <p className="mt-6 text-[0.72rem] text-text-muted leading-relaxed">
                Esta página confirma que o código foi emitido pelo CESST Finance e não foi revogado. Ela não substitui
                assinatura, reconhecimento de firma ou verificação dos dados do documento original.
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
