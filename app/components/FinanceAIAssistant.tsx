import { useEffect, useRef, useState } from "react";
import { Bot, Check, Loader2, RotateCcw, Send, Sparkles, User, X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useFinance } from "~/hooks/useFinance";
import { apiFetch } from "~/lib/api";
import { confirmationActionLabels, confirmationFieldLabels, getConfirmationEntries } from "~/lib/finance-agent-types";
import type { AgentMessage, AgentProposal } from "~/lib/finance-agent-types";

type Message = AgentMessage & { proposal?: AgentProposal };

const welcome: Message = {
  role: "assistant",
  content:
    "Olá! Sou seu assistente financeiro. Posso analisar receitas, despesas, pendências, orçamento, metas e DRE deste escopo — e preparar lançamentos para você confirmar.",
};

const suggestions = [
  "Resumo financeiro deste mês",
  "O que ainda está em aberto?",
  "Onde estou gastando mais?",
  "Compare este mês com o anterior",
];

const valueLabels: Record<string, string> = {
  INCOME: "Receita",
  EXPENSE: "Despesa",
  CREDIT_CARD: "Cartão de crédito",
  PAID: "Pago",
  PARTIAL: "Parcial",
  PENDING: "Pendente",
  PERSONAL: "Pessoal",
  ACCOUNT: "Conta",
  RECEITA: "Receita",
  CUSTOS: "Custos",
  DESPESAS: "Despesas",
};

function formatPreview(key: string, value: unknown) {
  if (typeof value === "number") {
    if (["year", "month", "order"].includes(key)) return String(value);
    return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  if (typeof value === "string") return valueLabels[value] ?? value;
  return JSON.stringify(value);
}

function AssistantMarkdown({ content }: { content: string }) {
  return (
    <div className="ai-markdown text-[0.855rem] leading-relaxed text-slate-700 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          h1: ({ children }) => <h1 className="mb-1.5 mt-2 text-[0.95rem] font-bold text-slate-900">{children}</h1>,
          h2: ({ children }) => <h2 className="mb-1.5 mt-3 border-b border-slate-100 pb-1 text-[0.9rem] font-bold text-slate-900">{children}</h2>,
          h3: ({ children }) => <h3 className="mb-1 mt-2 text-[0.86rem] font-semibold text-slate-900">{children}</h3>,
          p: ({ children }) => <p className="mb-1.5 last:mb-0">{children}</p>,
          ul: ({ children }) => <ul className="mb-1.5 list-disc space-y-0.5 pl-4">{children}</ul>,
          ol: ({ children }) => <ol className="mb-1.5 list-decimal space-y-0.5 pl-4">{children}</ol>,
          blockquote: ({ children }) => <blockquote className="my-1.5 border-l-2 border-primary/40 pl-3 text-slate-500">{children}</blockquote>,
          table: ({ children }) => (
            <div className="my-2 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-max border-collapse text-[0.78rem]">{children}</table>
            </div>
          ),
          th: ({ children }) => <th className="bg-slate-50 px-2.5 py-1.5 text-left font-semibold text-slate-600">{children}</th>,
          td: ({ children }) => <td className="border-t border-slate-100 px-2.5 py-1.5 align-top">{children}</td>,
          code: ({ children }) => <code className="rounded bg-slate-100 px-1 py-0.5 text-[0.78rem] text-slate-800">{children}</code>,
          strong: ({ children }) => <strong className="font-semibold text-slate-900">{children}</strong>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

export function FinanceAIAssistant() {
  const { user, activeScope, setActiveScope } = useFinance();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([welcome]);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [continueCount, setContinueCount] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const scopeLabel = activeScope.type === "PERSONAL" ? "Pessoal" : activeScope.accountName || "Empresa";

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [open, messages.length, sending]);

  function clearConversation() {
    setMessages([welcome]);
    setInput("");
    setContinueCount(0);
    inputRef.current?.focus();
  }

  async function send(text = input) {
    const content = text.trim();
    if (!content || sending || !user) return;
    setContinueCount(0);
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setInput("");
    setSending(true);
    try {
      const result = await apiFetch("/api/ai/agent", {
        method: "POST",
        headers: { "X-Active-Scope": JSON.stringify(activeScope) },
        body: JSON.stringify({ messages: next.map(({ role, content: message }) => ({ role, content: message })) }),
      });
      setMessages((current) => [...current, { role: "assistant", content: result.content || "Não encontrei uma resposta.", proposal: result.proposal }]);
    } catch (error) {
      setMessages((current) => [...current, { role: "assistant", content: error instanceof Error ? error.message : "Não foi possível consultar a IA." }]);
    } finally {
      setSending(false);
    }
  }

  async function confirm(proposal: AgentProposal) {
    if (confirming) return;
    setConfirming(proposal.id);
    setMessages((current) => current.map((item) => item.proposal?.id === proposal.id ? { ...item, proposal: undefined } : item));
    try {
      const result = await apiFetch("/api/ai/agent-confirm", {
        method: "POST",
        headers: { "X-Active-Scope": JSON.stringify(activeScope) },
        body: JSON.stringify({ proposal }),
      }) as { switched?: boolean; scope?: { type: string; userId: string; accountId?: string; accountName?: string } };
      if (proposal.action === "switch_scope" && result.switched && result.scope) {
        const newScope = result.scope.type === "PERSONAL"
          ? { type: "PERSONAL" as const, userId: result.scope.userId }
          : { type: "ACCOUNT" as const, userId: result.scope.userId, accountId: result.scope.accountId || "", accountName: result.scope.accountName || "", role: "owner" as const };
        setActiveScope(newScope);
        setMessages((current) => [...current, { role: "assistant", content: `Conta alterada para **${result.scope!.type === "PERSONAL" ? "Pessoal" : result.scope!.accountName}**. Agora refaça a operação.` }]);
      } else {
        setMessages((current) => [...current, { role: "assistant", content: "Concluído." }]);
        await continueConversation();
      }
    } catch (error) {
      setMessages((current) => [...current, { role: "assistant", content: error instanceof Error ? error.message : "Não foi possível confirmar a alteração." }]);
    } finally {
      setConfirming(null);
    }
  }

  async function continueConversation() {
    if (sending || !user || continueCount >= 3) return;
    setContinueCount((c) => c + 1);
    setSending(true);
    try {
      const result = await apiFetch("/api/ai/agent", {
        method: "POST",
        headers: { "X-Active-Scope": JSON.stringify(activeScope) },
        body: JSON.stringify({
          messages: [
            ...messages,
            { role: "user" as const, content: "Operação concluída. Verifique se há mais tarefas pendentes na solicitação original e, se houver, prossiga com a próxima. Se não houver, apenas responda que todas foram concluídas." },
          ].map(({ role, content: message }) => ({ role, content: message })),
        }),
      });
      if (result.proposal) {
        setMessages((current) => [...current, { role: "assistant", content: result.content || "Continuando...", proposal: result.proposal }]);
      } else if (result.content) {
        setMessages((current) => [...current, { role: "assistant", content: result.content }]);
      }
    } catch {}
    setSending(false);
  }

  if (!user) return null;

  return (
    <>
      {!open && (
        <button
          aria-label="Abrir assistente financeiro"
          onClick={() => setOpen(true)}
          className="fixed bottom-20 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-slate-900 text-white shadow-lg shadow-slate-900/25 hover:bg-slate-700 active:scale-95 transition-transform lg:bottom-6 lg:right-6"
        >
          <Sparkles className="h-5 w-5" />
        </button>
      )}
      {open && (
        <section
          aria-label="Assistente financeiro"
          className="fixed inset-0 z-50 flex flex-col bg-white lg:inset-auto lg:bottom-6 lg:right-6 lg:h-[min(660px,calc(100vh-3rem))] lg:w-[min(460px,calc(100vw-2rem))] lg:rounded-2xl lg:border lg:border-slate-200 lg:shadow-2xl overflow-hidden"
        >
          <header className="flex items-center justify-between gap-3 bg-slate-900 px-4 py-3 text-white shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 shrink-0">
                <Bot className="h-4 w-4 text-blue-200" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-tight">Assistente Financeiro</p>
                <p className="truncate text-[0.68rem] font-medium text-white/60">Conta ativa: {scopeLabel}</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button onClick={clearConversation} disabled={sending} title="Limpar conversa" aria-label="Limpar conversa" className="p-2 text-white/60 hover:text-white cursor-pointer disabled:opacity-40">
                <RotateCcw className="h-4 w-4" />
              </button>
              <button onClick={() => setOpen(false)} aria-label="Fechar assistente" className="p-2 text-white/70 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 px-3.5 py-4" aria-live="polite">
            {messages.length === 1 && (
              <div className="flex flex-col gap-2.5 pt-1">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white shrink-0">
                    <Bot className="h-3.5 w-3.5" />
                  </span>
                  <div className="max-w-[88%] rounded-2xl rounded-tl-md border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm">
                    <AssistantMarkdown content={welcome.content} />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 pl-9">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => void send(suggestion)}
                      disabled={sending}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-600 hover:border-slate-400 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.length > 1 && messages.map((message, index) => (
                <div key={`${index}-${message.content.slice(0, 24)}`} className={`flex items-start gap-2.5 ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                  {message.role === "assistant" && (
                    <span className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white shrink-0">
                      <Bot className="h-3.5 w-3.5" />
                    </span>
                  )}
                  <div className={`max-w-[86%] ${message.role === "user" ? "rounded-2xl rounded-tr-md bg-primary px-3.5 py-2.5 text-[0.855rem] leading-relaxed text-white whitespace-pre-wrap" : "rounded-2xl rounded-tl-md border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm"}`}>
                    {message.role === "user" ? message.content : <AssistantMarkdown content={message.content} />}
                    {message.proposal && (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950">
                        <p className="font-semibold text-amber-900">Confirmação necessária</p>
                        <p className="mt-0.5 text-[0.72rem] uppercase tracking-wide text-amber-700">{confirmationActionLabels[message.proposal.action] || message.proposal.action}</p>
                        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                          {getConfirmationEntries(message.proposal.arguments).map(([key, value]) => (
                            <div key={key} className="min-w-0">
                              <span className="block text-[0.65rem] font-semibold uppercase tracking-wide text-amber-700/80">{confirmationFieldLabels[key] || key}</span>
                              <span className="block truncate font-medium">{formatPreview(key, value)}</span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 flex gap-2">
                          <button
                            onClick={() => void confirm(message.proposal!)}
                            disabled={confirming !== null}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />{confirming === message.proposal.id ? "Executando..." : "Confirmar"}
                          </button>
                          <button
                            onClick={() => setMessages((current) => current.map((item) => item.proposal?.id === message.proposal?.id ? { ...item, proposal: undefined, content: "Alteração cancelada." } : item))}
                            disabled={confirming !== null}
                            className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  {message.role === "user" && (
                    <span className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-slate-600 shrink-0">
                      <User className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
            ))}

            {sending && (
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white shrink-0">
                  <Bot className="h-3.5 w-3.5" />
                </span>
                <div className="flex items-center gap-2 rounded-2xl rounded-tl-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500 shadow-sm">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Analisando seus dados...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(event) => { event.preventDefault(); void send(); }}
            className="border-t border-slate-200 bg-white p-2.5 shrink-0"
          >
            <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 focus-within:border-slate-400 focus-within:bg-white transition-colors">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
                rows={1}
                disabled={sending}
                maxLength={2000}
                placeholder="Pergunte sobre suas finanças..."
                className="max-h-28 min-h-[22px] min-w-0 flex-1 resize-none bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400 disabled:opacity-60"
              />
              <button
                type="submit"
                aria-label="Enviar mensagem"
                disabled={sending || !input.trim()}
                className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1.5 px-1 text-[0.65rem] text-slate-400">Enter envia · Shift+Enter quebra linha · A IA só altera dados após sua confirmação.</p>
          </form>
        </section>
      )}
    </>
  );
}
