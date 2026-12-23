import { useState } from 'react';
import { Award, Copy, MessageCircle, RefreshCw, RotateCw, Trash2, X } from 'lucide-react';
import type { JuzAssignment, NextRoundStrategy, UserProfile } from '../types/kamil';
import { buildClosingSummary } from '../utils/closingSummary';
import { formatCycleRange, formatDurationLabel } from '../utils/cycle';
import { useDialog } from '../utils/useDialog';

interface CloseRoundModalProps {
  isOpen: boolean;
  onClose: () => void;
  roundNumber: number;
  weekId: string;
  durationDays: number;
  communityName: string;
  assignments: JuzAssignment[];
  usersById: Map<string, UserProfile>;
  onConfirmCloseRound: (strategy: NextRoundStrategy) => Promise<boolean>;
  onCopyText: (text: string, feedback: string) => void;
}

export function CloseRoundModal({
  isOpen,
  onClose,
  roundNumber,
  weekId,
  durationDays,
  communityName,
  assignments,
  usersById,
  onConfirmCloseRound,
  onCopyText,
}: CloseRoundModalProps) {
  const [strategy, setStrategy] = useState<NextRoundStrategy>('rotate');
  const [busy, setBusy] = useState(false);

  const panelRef = useDialog<HTMLDivElement>(isOpen, onClose);

  if (!isOpen) return null;

  const summary = buildClosingSummary(
    communityName,
    roundNumber,
    weekId,
    durationDays,
    assignments,
    usersById
  );

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-modal-title"
      onClick={onClose}
    >
      <div ref={panelRef} tabIndex={-1} className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="close-modal-title" className="modal-title">
              Clôturer le tour {roundNumber}
            </h2>
            <p className="modal-sub">
              {communityName} · {formatCycleRange(weekId, durationDays)}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        <div
          className={`closing-summary-box ${summary.isComplete ? 'is-complete' : ''}`}
        >
          <div className="closing-summary-head">
            <Award
              size={28}
              color={summary.isComplete ? 'var(--gold)' : 'var(--emerald)'}
              style={{ flexShrink: 0 }}
            />
            <div>
              <strong style={{ display: 'block', fontSize: 'var(--text-heading)' }}>
                {summary.isComplete
                  ? 'Khatm complet : 30 / 30 juz validés'
                  : `${summary.completedCount} / 30 juz validés`}
              </strong>
              <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                {summary.isComplete
                  ? `${summary.activeCount} lecteur${summary.activeCount > 1 ? 's ont' : ' a'} accompli le Khatm.`
                  : `Il reste ${summary.pendingNumbers.length} juz non validé${summary.pendingNumbers.length > 1 ? 's' : ''}.`}
              </span>
            </div>
          </div>

          {summary.thankedReaders.length > 0 && (
            <div className="closing-thanks-list">
              <span className="closing-thanks-label">Lecteurs à remercier :</span>
              <div className="closing-thanks-chips">
                {summary.thankedReaders.slice(0, 12).map((r, i) => (
                  <span key={`${r.name}-${i}`} className="closing-reader-chip">
                    {r.name} · <strong className="tabular">{r.count}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="closing-dua-box">
            <p className="closing-dua-ar" lang="ar" dir="rtl">
              {summary.duaArabic}
            </p>
            <p className="closing-dua-fr">{summary.duaFrench}</p>
          </div>
        </div>

        <div className="stack" style={{ gap: 8, marginBottom: 16 }}>
          <button
            type="button"
            aria-pressed={strategy === 'rotate'}
            className={`strategy-option ${strategy === 'rotate' ? 'is-selected' : ''}`}
            onClick={() => setStrategy('rotate')}
          >
            <RotateCw size={18} color="var(--emerald)" />
            <div>
              <strong>Rotation automatique (+1 juz)</strong>
              <span style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                Chacun avance au juz suivant (30 → 1) pour le nouveau cycle ({formatDurationLabel(durationDays)}).
              </span>
            </div>
          </button>

          <button
            type="button"
            aria-pressed={strategy === 'keep'}
            className={`strategy-option ${strategy === 'keep' ? 'is-selected' : ''}`}
            onClick={() => setStrategy('keep')}
          >
            <RefreshCw size={18} color="var(--emerald)" />
            <div>
              <strong>Reconduire les mêmes juz</strong>
              <span style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                Chacun garde ses juz actuels, toutes les validations sont remises à zéro.
              </span>
            </div>
          </button>

          <button
            type="button"
            aria-pressed={strategy === 'reset'}
            className={`strategy-option ${strategy === 'reset' ? 'is-selected' : ''}`}
            onClick={() => setStrategy('reset')}
          >
            <Trash2 size={18} color="var(--emerald)" />
            <div>
              <strong>Tout libérer</strong>
              <span style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                Les 30 juz redeviennent libres pour le nouveau cycle.
              </span>
            </div>
          </button>
        </div>

        <div className="closing-share-actions">
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => onCopyText(summary.whatsappText, 'Bilan copié pour WhatsApp.')}
          >
            <Copy size={14} />
            <span>Copier le bilan</span>
          </button>
          <a
            href={summary.whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-whatsapp btn-sm"
          >
            <MessageCircle size={14} />
            <span>Partager sur WhatsApp</span>
          </a>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Plus tard
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const closed = await onConfirmCloseRound(strategy);
              setBusy(false);
              if (closed) onClose();
            }}
          >
            {busy ? 'Clôture en cours…' : `Archiver et ouvrir le tour ${roundNumber + 1}`}
          </button>
        </div>
      </div>
    </div>
  );
}
