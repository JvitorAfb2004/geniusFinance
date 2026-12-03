import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Info, X } from 'lucide-react';
import { motion } from 'motion/react';

interface ConfirmModalProps {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Ação extra opcional (terceiro botão, ex.: "Todas as parcelas"). */
  extraLabel?: string;
  variant?: 'danger' | 'warning' | 'info';
  onConfirm: () => void;
  /** Ação do botão secundário. Sem `onDismiss`, também fecha pelo backdrop. */
  onCancel: () => void;
  /** Quando informado, backdrop/Esc/X cancelam sem executar nenhuma ação. */
  onDismiss?: () => void;
  onExtra?: () => void;
}

export default function ConfirmModal({
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  extraLabel,
  variant = 'danger',
  onConfirm,
  onCancel,
  onDismiss,
  onExtra,
}: ConfirmModalProps) {
  const titleId = useId();
  const dismissRef = useRef<HTMLButtonElement>(null);
  const dismissAction = onDismiss ?? onCancel;
  const dismissRefFn = useRef(dismissAction);

  useEffect(() => {
    dismissRefFn.current = dismissAction;
  }, [dismissAction]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dismissRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismissRefFn.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus?.();
    };
  }, []);

  const colorMap = {
    danger: { bg: 'bg-danger-light', text: 'text-danger-dark' },
    warning: { bg: 'bg-warning-light', text: 'text-warning-dark' },
    info: { bg: 'bg-primary-light', text: 'text-primary-dark' },
  };
  const colors = colorMap[variant];

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] bg-black/35 flex flex-col items-center justify-center p-4"
      onClick={dismissAction}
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
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fechar sem excluir"
            className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <div className="p-6">
          <div className="flex items-start gap-4">
            <div className={`w-11 h-11 rounded-xl ${colors.bg} flex items-center justify-center flex-shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.02)]`}>
              {variant === 'info' ? <Info className={`w-5 h-5 ${colors.text}`} /> : <AlertTriangle className={`w-5 h-5 ${colors.text}`} />}
            </div>
            <div className="flex-1 min-w-0 pt-0.5">
              <h3 id={titleId} className="text-[1.05rem] font-bold text-slate-800 tracking-tight leading-snug">{title}</h3>
              <p className="text-[0.85rem] text-slate-500 mt-1 leading-relaxed">{message}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-2.5 px-6 pb-6">
          <div className="flex gap-2.5">
            <button
              ref={dismissRef}
              type="button"
              onClick={onCancel}
              className="flex-1 px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer text-sm font-medium"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className={`flex-1 px-4 py-2 ${variant === 'danger' ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'} text-white rounded-lg cursor-pointer text-sm font-medium`}
            >
              {confirmLabel}
            </button>
          </div>
          {extraLabel && onExtra && (
            <button type="button" onClick={onExtra} className="w-full px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer text-sm font-medium">{extraLabel}</button>
          )}
          {onDismiss && (
            <button type="button" onClick={onDismiss} className="w-full px-4 py-2 text-slate-500 hover:text-slate-800 cursor-pointer text-sm font-medium">
              Cancelar
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
}
