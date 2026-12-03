import { X } from "lucide-react";
import type { ToastMessage, ToastType } from "../types";

const STYLES: Record<ToastType, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  error: "border-rose-200 bg-rose-50 text-rose-900",
  info: "border-slate-200 bg-white text-slate-900",
};

const TITLES: Record<ToastType, string> = {
  success: "Tudo certo",
  error: "Não foi possível concluir",
  info: "Aviso",
};

export function Toast({ message, onDismiss }: { message: ToastMessage | null; onDismiss: () => void }) {
  if (!message) return null;

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-20 z-[100] flex justify-center sm:inset-x-auto sm:right-6 sm:bottom-6 sm:justify-end">
      <div
        key={message.id}
        role={message.type === "error" ? "alert" : "status"}
        className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${STYLES[message.type]}`}
      >
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide opacity-70">{TITLES[message.type]}</p>
          <p className="mt-1 text-sm leading-relaxed break-words">{message.message}</p>
        </div>
        <button
          type="button"
          aria-label="Fechar aviso"
          onClick={onDismiss}
          className="shrink-0 rounded-md p-1 opacity-60 transition-opacity hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
