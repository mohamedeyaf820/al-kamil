import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { JuzAssignment, UserProfile } from '../types/kamil';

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
  }) => void;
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
  const [selectedJuz, setSelectedJuz] = useState<number[]>([]);
  const [targetUserId, setTargetUserId] = useState<string>(
    isAdmin ? initialReaderId ?? currentUserId : currentUserId
  );
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const availableJuz = assignments.filter((a) => !a.userId).map((a) => a.juzNumber);
  const sortedUsers = [...users].sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  const toggleJuz = (num: number) => {
    setError('');
    setSelectedJuz((prev) =>
      prev.includes(num) ? prev.filter((n) => n !== num) : [...prev, num].sort((a, b) => a - b)
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedJuz.length === 0) {
      setError('Sélectionnez au moins un juz libre.');
      return;
    }
    onConfirmClaim({ juzNumbers: selectedJuz, userId: targetUserId });
    onClose();
  };

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-modal-title"
      onClick={onClose}
    >
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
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
                    onClick={() => setSelectedJuz(availableJuz.slice(0, 1))}
                  >
                    1 libre
                  </button>
                )}
                {availableJuz.length >= 2 && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setSelectedJuz(availableJuz.slice(0, 2))}
                  >
                    2 libres
                  </button>
                )}
                {selectedJuz.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setSelectedJuz([])}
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

          {error && <p className="form-error">{error}</p>}

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="btn-primary">
              Réserver {selectedJuz.length > 0 ? `(${selectedJuz.length})` : ''}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
