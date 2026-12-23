import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'default' | 'gold' | 'error';
}

interface ToastsProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

/** La zone reste montée même vide : sinon les lecteurs d'écran ratent le premier message. */
export function Toasts({ toasts, onDismiss }: ToastsProps) {
  return (
    <div className="toast-container" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast is-${t.tone}`}
          role={t.tone === 'error' ? 'alert' : undefined}
        >
          {t.tone === 'error' ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}
          <span>{t.message}</span>
          {t.tone === 'error' && (
            <button
              type="button"
              className="toast-close"
              onClick={() => onDismiss(t.id)}
              aria-label="Fermer le message"
            >
              <X size={15} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
