import { useState } from 'react';
import { X } from 'lucide-react';
import type { JuzAssignment, UserProfile } from '../types/kamil';
import { useDialog } from '../utils/useDialog';

interface ClaimJuzModalProps {
  isOpen: boolean;
  onClose: () => void;
  assignments: JuzAssignment[];
  users: UserProfile[];
  currentUserId: string;
  isAdmin: boolean;
  closingDateLabel: string;
  initialReaderId: string | null;
  onConfirmClaim: (payload: {
    juzNumbers: number[];
    userId: string;
  }) => Promise<boolean>;
}

export function ClaimJuzModal({
  isOpen,
  onClose,
  assignments,
  users,
  currentUserId,
  isAdmin,
  closingDateLabel,
  initialReaderId,
  onConfirmClaim,
}: ClaimJuzModalProps) {
  const [picked, setPicked] = useState<number[]>([]);
  const [targetUserId, setTargetUserId] = useState<string>(
    isAdmin ? initialReaderId ?? currentUserId : currentUserId
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const panelRef = useDialog<HTMLDivElement>(isOpen, onClose);

  if (!isOpen) return null;

  const availableJuz = assignments.filter((a) => !a.userId).map((a) => a.juzNumber);
  // Un juz choisi peut être pris par quelqu'un d'autre pendant que la fenêtre est ouverte
  const selectedJuz = picked.filter((n) => availableJuz.includes(n));
  const sortedUsers = [...users].sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  const toggleJuz = (num: number) => {
    setError('');
    setPicked((prev) =>
      prev.includes(num) ? prev.filter((n) => n !== num) : [...prev, num].sort((a, b) => a - b)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedJuz.length === 0) {
      setError('Choisis au moins un juz libre.');
      return;
    }
    setBusy(true);
    const claimed = await onConfirmClaim({ juzNumbers: selectedJuz, userId: targetUserId });
    setBusy(false);
    if (claimed) onClose();
  };

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-modal-title"
      onClick={onClose}
    >
      <div ref={panelRef} tabIndex={-1} className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="claim-modal-title" className="modal-title">
              Prendre plusieurs juz
            </h2>
            <p className="modal-sub">
              Appuie sur tous les juz que tu souhaites lire avant la clôture ({closingDateLabel}).
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {isAdmin && (
            <div className="form-field">
              <label htmlFor="claim-user" className="form-label">
                Pour qui ? (Admin)
              </label>
              <select
                id="claim-user"
                className="select"
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
              >
                {sortedUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.id === currentUserId ? ' (moi)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="form-field">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span className="form-label">
                Sélection ({selectedJuz.length})
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                {availableJuz.length >= 1 && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setPicked(availableJuz.slice(0, 1))}
                  >
                    1 libre
                  </button>
                )}
                {availableJuz.length >= 2 && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setPicked(availableJuz.slice(0, 2))}
                  >
                    2 libres
                  </button>
                )}
                {selectedJuz.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setPicked([])}
                  >
                    Effacer
                  </button>
                )}
              </div>
            </div>

            <div className="juz-picker-grid">
              {assignments.map((a) => {
                const isTaken = !!a.userId;
                const isSelected = selectedJuz.includes(a.juzNumber);
                return (
                  <button
                    key={a.juzNumber}
                    type="button"
                    disabled={isTaken}
                    aria-pressed={isSelected}
                    className={`juz-pick-btn tabular ${isSelected ? 'is-selected' : ''} ${!isTaken && a.releasedForHelp ? 'is-help' : ''}`}
                    onClick={() => toggleJuz(a.juzNumber)}
                  >
                    <span>{a.juzNumber}</span>
                    <span className="juz-pick-sub">
                      {isTaken ? 'pris' : isSelected ? 'choisi' : a.releasedForHelp ? 'libéré' : 'libre'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              Réserver {selectedJuz.length > 0 ? `(${selectedJuz.length})` : ''}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
