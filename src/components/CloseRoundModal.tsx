import { useEffect, useState } from 'react';
import { Award, Copy, RefreshCw, RotateCw, Trash2, X } from 'lucide-react';
import type { JuzAssignment, NextRoundStrategy } from '../types/kamil';
import { formatCycleRange, formatDurationLabel } from '../utils/cycle';

interface CloseRoundModalProps {
  isOpen: boolean;
  onClose: () => void;
  roundNumber: number;
  weekId: string;
  durationDays: number;
  communityName: string;
  assignments: JuzAssignment[];
  onConfirmCloseRound: (strategy: NextRoundStrategy) => void;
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
  onConfirmCloseRound,
  onCopyText,
}: CloseRoundModalProps) {
  const [strategy, setStrategy] = useState<NextRoundStrategy>('rotate');

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const completedCount = assignments.filter((a) => a.completed).length;
  const pendingNumbers = assignments.filter((a) => !a.completed).map((a) => a.juzNumber);
  const isComplete = completedCount === 30;
  const activeCount = new Set(assignments.map((a) => a.userId).filter(Boolean)).size;

  const summaryMessage = isComplete
    ? `Alhamdulillah ! Le tour #${roundNumber} de ${communityName} (${formatCycleRange(weekId, durationDays)}) est clôturé avec 30/30 juz validés par ${activeCount} lecteurs. Nouveau cycle de ${formatDurationLabel(durationDays)} ouvert !`
    : `Bilan du tour #${roundNumber} de ${communityName} (${formatCycleRange(weekId, durationDays)}) : ${completedCount}/30 juz validés. Juz restants : ${pendingNumbers.join(', ')}.`;

  return (
    <div className="backdrop" role="dialog" aria-modal="true" aria-labelledby="close-modal-title" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="close-modal-title" className="modal-title">
              Clôture du tour #{roundNumber}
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
          style={{
            padding: '16px 18px',
            borderRadius: 14,
            background: isComplete ? 'var(--gold-soft)' : 'var(--bg)',
            border: `1px solid ${isComplete ? 'var(--gold-border)' : 'var(--border)'}`,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 14,
            marginBottom: 18,
          }}
        >
          <Award size={28} color={isComplete ? 'var(--gold)' : 'var(--emerald)'} style={{ flexShrink: 0 }} />
          <div>
            <strong style={{ display: 'block', fontSize: 'var(--text-heading)' }}>
              {isComplete ? 'Khatm complet : 30 / 30 juz validés' : `${completedCount} / 30 juz validés`}
            </strong>
            <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
              {isComplete
                ? `${activeCount} lecteurs ont accompli le Khatm.`
                : `Il reste ${pendingNumbers.length} juz non validé${pendingNumbers.length > 1 ? 's' : ''}.`}
            </span>
          </div>
        </div>

        <div className="stack" style={{ gap: 8, marginBottom: 18 }}>
          <button
            type="button"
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

        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => onCopyText(summaryMessage, 'Bilan copié pour WhatsApp.')}
        >
          <Copy size={14} />
          <span>Copier le bilan WhatsApp</span>
        </button>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Plus tard
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              onConfirmCloseRound(strategy);
              onClose();
            }}
          >
            Archiver et ouvrir le tour #{roundNumber + 1}
          </button>
        </div>
      </div>
    </div>
  );
}
