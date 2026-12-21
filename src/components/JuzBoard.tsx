import { Check, LayoutGrid, List, Lock, Plus, Search } from 'lucide-react';
import { getJuzMeta } from '../data/juzCatalog';
import type { JuzAssignment, JuzFilter, UserProfile } from '../types/kamil';
import { formatTimeStamp } from '../utils/cycle';
import { canUncheckJuzDirect, canValidateJuz } from '../utils/permissions';

interface JuzBoardProps {
  assignments: JuzAssignment[];
  usersById: Map<string, UserProfile>;
  currentUserId: string;
  isAdmin: boolean;
  filter: JuzFilter;
  onFilterChange: (filter: JuzFilter) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  viewMode: 'grid' | 'list';
  onViewModeChange: (mode: 'grid' | 'list') => void;
  isReminderDay: boolean;
  onToggleComplete: (juzNumber: number) => void;
  onLockedAttempt: (juzNumber: number, ownerName: string, isCompleted: boolean) => void;
  onQuickTakeJuz: (juzNumber: number) => void;
  onSelectJuz: (juzNumber: number) => void;
  onOpenClaimModal: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function JuzBoard({
  assignments,
  usersById,
  currentUserId,
  isAdmin,
  filter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
  isReminderDay,
  onToggleComplete,
  onLockedAttempt,
  onQuickTakeJuz,
  onSelectJuz,
  onOpenClaimModal,
}: JuzBoardProps) {
  const counts = {
    all: assignments.length,
    available: assignments.filter((a) => !a.userId).length,
    in_progress: assignments.filter((a) => a.userId && !a.completed).length,
    completed: assignments.filter((a) => a.completed).length,
    mine: assignments.filter((a) => a.userId === currentUserId).length,
  };

  const myJuz = assignments
    .filter((a) => a.userId === currentUserId)
    .sort((a, b) => a.juzNumber - b.juzNumber);
  const myPendingCount = myJuz.filter((a) => !a.completed).length;

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visible = assignments
    .filter((assignment) => {
      if (filter === 'available' && assignment.userId) return false;
      if (filter === 'in_progress' && (!assignment.userId || assignment.completed)) return false;
      if (filter === 'completed' && !assignment.completed) return false;
      if (filter === 'mine' && assignment.userId !== currentUserId) return false;

      if (!normalizedQuery) return true;
      const meta = getJuzMeta(assignment.juzNumber);
      const readerName = assignment.userId ? usersById.get(assignment.userId)?.name ?? '' : '';
      const hay = [
        String(assignment.juzNumber),
        `juz ${assignment.juzNumber}`,
        meta.transliteration,
        meta.arabicName,
        meta.startRef,
        meta.endRef,
        readerName,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(normalizedQuery);
    })
    .sort((a, b) => {
      if (filter !== 'all') return a.juzNumber - b.juzNumber;
      const rank = (x: JuzAssignment) => {
        if (x.userId === currentUserId && !x.completed) return 0; // Mes juz à lire d'abord
        if (x.userId && !x.completed) return 1; // En cours
        if (!x.userId) return 2; // Libres
        return 3; // Déjà validés en bas
      };
      return rank(a) - rank(b) || a.juzNumber - b.juzNumber;
    });

  const filters: { id: JuzFilter; label: string; count: number }[] = [
    { id: 'all', label: 'Tous', count: counts.all },
    { id: 'mine', label: 'Mes juz', count: counts.mine },
    { id: 'available', label: 'Libres', count: counts.available },
    { id: 'in_progress', label: 'En cours', count: counts.in_progress },
    { id: 'completed', label: 'Validés', count: counts.completed },
  ];

  return (
    <section aria-label="Tableau des 30 juz">
      {myJuz.length > 0 ? (
        <div className="my-juz-bar" role="region" aria-label="Mes juz à lire">
          <div className="my-juz-bar-label">
            <strong>Mes juz</strong>
            <span className="tabular">
              {myPendingCount === 0
                ? 'Tout est validé'
                : `${myPendingCount} restant${myPendingCount > 1 ? 's' : ''}`}
            </span>
          </div>
          <div className="my-juz-pills">
            {myJuz.map((a) => (
              <button
                key={a.juzNumber}
                type="button"
                className={`my-juz-pill tabular ${a.completed ? 'is-done' : ''}`}
                onClick={() => onToggleComplete(a.juzNumber)}
                aria-pressed={a.completed}
                title={
                  a.completed
                    ? `Juz ${a.juzNumber} validé (cliquer pour décocher)`
                    : `Valider le juz ${a.juzNumber}`
                }
              >
                <span className={`my-juz-pill-check ${a.completed ? 'is-checked' : ''}`}>
                  {a.completed && <Check size={12} strokeWidth={3} />}
                </span>
                <span>Juz {a.juzNumber}</span>
              </button>
            ))}
          </div>
        </div>
      ) : counts.available > 0 ? (
        <div className="quick-hint-line">
          <span>
            Appuie sur <strong>Prendre</strong> sur un juz libre pour participer à ce Khatm.
          </span>
        </div>
      ) : null}

      <div className="toolbar">
        <div className="toolbar-left">
          <div className="segmented" role="tablist" aria-label="Filtrer les juz">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                className={`seg-btn ${filter === f.id ? 'is-active' : ''}`}
                onClick={() => onFilterChange(f.id)}
              >
                <span>{f.label}</span>
                <span className="seg-count tabular">{f.count}</span>
              </button>
            ))}
          </div>

          <div className="search-box">
            <Search size={15} className="search-icon" />
            <input
              type="search"
              className="search-input"
              placeholder="Juz, sourate ou prénom..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>
        </div>

        <div className="toolbar-right">
          <div className="view-toggle" role="group" aria-label="Mode d'affichage">
            <button
              type="button"
              className={`view-toggle-btn ${viewMode === 'grid' ? 'is-active' : ''}`}
              onClick={() => onViewModeChange('grid')}
              aria-label="Vue grille"
            >
              <LayoutGrid size={16} />
            </button>
            <button
              type="button"
              className={`view-toggle-btn ${viewMode === 'list' ? 'is-active' : ''}`}
              onClick={() => onViewModeChange('list')}
              aria-label="Vue liste"
            >
              <List size={16} />
            </button>
          </div>

          <button
            type="button"
            className="btn-primary"
            onClick={onOpenClaimModal}
            disabled={counts.available === 0}
          >
            <Plus size={16} />
            <span>Prendre plusieurs juz</span>
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="panel empty-state">
          <strong>
            {filter === 'mine'
              ? 'Tu n’as pas encore choisi de juz'
              : 'Aucun juz ne correspond à ce filtre'}
          </strong>
          <span>
            {filter === 'mine'
              ? 'Passe sur « Libres » ou clique sur « Prendre plusieurs juz » pour participer.'
              : 'Essaie un autre filtre ou efface ta recherche.'}
          </span>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="juz-grid">
          {visible.map((assignment, idx) => {
            const meta = getJuzMeta(assignment.juzNumber);
            const reader = assignment.userId ? usersById.get(assignment.userId) ?? null : null;
            const isMine = assignment.userId === currentUserId;
            const isReminderDue =
              !!reader && !assignment.completed && isReminderDay && !reader.remindersMuted;
            const isFreed = !reader && assignment.releasedForHelp;
            const canToggle =
              canValidateJuz(assignment, currentUserId, isAdmin) ||
              canUncheckJuzDirect(assignment, currentUserId);
            const isLocked = !!reader && !canToggle;

            const cardClasses = ['juz-card'];
            if (!reader) cardClasses.push(isFreed ? 'is-freed-help' : 'is-available');
            else if (assignment.completed) cardClasses.push('is-completed');
            else if (isReminderDue) cardClasses.push('is-reminder-due');
            else cardClasses.push('is-in-progress');
            if (isMine) cardClasses.push('is-mine');

            return (
              <article
                key={assignment.juzNumber}
                className={cardClasses.join(' ')}
                style={{ animationDelay: `${Math.min(idx, 12) * 16}ms` }}
              >
                <div className="juz-card-head">
                  <div
                    className="juz-number-group"
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectJuz(assignment.juzNumber)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectJuz(assignment.juzNumber);
                      }
                    }}
                  >
                    <span className="juz-num tabular">
                      {String(assignment.juzNumber).padStart(2, '0')}
                    </span>
                    <span className="juz-arabic" lang="ar">
                      {meta.arabicName}
                    </span>
                  </div>

                  {reader && (
                    <button
                      type="button"
                      className={`juz-check ${assignment.completed ? 'is-checked' : ''} ${
                        isLocked ? 'is-locked' : ''
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isLocked) {
                          onLockedAttempt(assignment.juzNumber, reader.name, assignment.completed);
                        } else {
                          onToggleComplete(assignment.juzNumber);
                        }
                      }}
                      aria-label={
                        isLocked
                          ? `Verrouillé : juz ${assignment.juzNumber} attribué à ${reader.name}`
                          : assignment.completed
                          ? `Annuler la validation du juz ${assignment.juzNumber}`
                          : `Valider le juz ${assignment.juzNumber}`
                      }
                      aria-pressed={assignment.completed}
                      title={
                        isLocked
                          ? assignment.completed
                            ? `Validé par ${reader.name} · Verrouillé`
                            : `Réservé à ${reader.name}`
                          : assignment.completed
                          ? 'Validé (cliquer pour décocher)'
                          : 'Valider comme lu'
                      }
                    >
                      {assignment.completed ? (
                        <Check size={16} strokeWidth={3} />
                      ) : isLocked ? (
                        <Lock size={13} />
                      ) : (
                        <Check size={16} strokeWidth={3} />
                      )}
                    </button>
                  )}
                </div>

                <div
                  className="juz-body"
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectJuz(assignment.juzNumber)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectJuz(assignment.juzNumber);
                    }
                  }}
                >
                  <p className="juz-surah">
                    {meta.startRef} à {meta.endRef}
                  </p>
                  <p className="juz-pages tabular">
                    {isFreed ? 'Libéré · Entraide' : `Pages ${meta.pages}`}
                  </p>
                </div>

                <div className="juz-foot">
                  {reader ? (
                    <>
                      <div
                        className="juz-reader"
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectJuz(assignment.juzNumber)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectJuz(assignment.juzNumber);
                          }
                        }}
                      >
                        <span className={`reader-avatar ${assignment.completed ? 'is-gold' : ''}`}>
                          {getInitials(reader.name)}
                        </span>
                        <span className="juz-reader-name">
                          {isMine ? (
                            <>
                              {reader.name}
                              <span className="hide-xs"> (moi)</span>
                            </>
                          ) : (
                            reader.name
                          )}
                        </span>
                      </div>

                      <span
                        className={`juz-status-text ${
                          assignment.completed
                            ? 'is-done'
                            : assignment.halfDone
                            ? 'is-confirmed'
                            : assignment.fridayConfirmed
                            ? 'is-confirmed'
                            : isReminderDue
                            ? 'is-alert'
                            : ''
                        }`}
                      >
                        {assignment.completed ? (
                          <span className="inline-lock-status">
                            {!isMine && <Lock size={11} />}
                            <span>Validé</span>
                          </span>
                        ) : assignment.halfDone ? (
                          '1/2 lu'
                        ) : assignment.fridayConfirmed ? (
                          'Confirmé'
                        ) : isReminderDue ? (
                          'À relancer'
                        ) : (
                          'En cours'
                        )}
                      </span>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={`take-inline-btn ${isFreed ? 'is-help' : ''}`}
                      onClick={() => onQuickTakeJuz(assignment.juzNumber)}
                    >
                      <Plus size={14} />
                      <span>{isFreed ? 'Reprendre' : 'Prendre'}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="panel list-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Juz</th>
                <th>Début et fin</th>
                <th>Lecteur</th>
                <th>Statut</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((assignment) => {
                const meta = getJuzMeta(assignment.juzNumber);
                const reader = assignment.userId ? usersById.get(assignment.userId) ?? null : null;
                const isFreed = !reader && assignment.releasedForHelp;
                const canToggle =
                  canValidateJuz(assignment, currentUserId, isAdmin) ||
                  canUncheckJuzDirect(assignment, currentUserId);
                const isLocked = !!reader && !canToggle;

                return (
                  <tr
                    key={assignment.juzNumber}
                    className="row-click"
                    onClick={() => onSelectJuz(assignment.juzNumber)}
                  >
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <strong className="tabular">Juz {assignment.juzNumber}</strong>
                        <span className="arabic-inline" lang="ar">
                          {meta.arabicName}
                        </span>
                      </div>
                    </td>
                    <td>
                      {meta.startRef} à {meta.endRef}
                    </td>
                    <td>
                      {reader ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className={`reader-avatar ${assignment.completed ? 'is-gold' : ''}`}>
                            {getInitials(reader.name)}
                          </span>
                          <span style={{ fontWeight: 600 }}>{reader.name}</span>
                        </div>
                      ) : (
                        <span style={{ color: isFreed ? 'var(--amber)' : 'var(--text-muted)', fontWeight: isFreed ? 600 : 400 }}>
                          {isFreed ? 'Libéré (entraide)' : 'Libre'}
                        </span>
                      )}
                    </td>
                    <td>
                      {!reader ? (
                        <span style={{ color: 'var(--text-muted)' }}>Disponible</span>
                      ) : assignment.completed ? (
                        <span style={{ color: 'var(--gold)', fontWeight: 600 }}>
                          Validé {assignment.completedAt ? `· ${formatTimeStamp(assignment.completedAt)}` : ''}
                        </span>
                      ) : assignment.fridayConfirmed ? (
                        <span style={{ color: 'var(--emerald)', fontWeight: 600 }}>Confirmé</span>
                      ) : (
                        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>En cours</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      {reader ? (
                        isLocked ? (
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() =>
                              onLockedAttempt(assignment.juzNumber, reader.name, assignment.completed)
                            }
                          >
                            <Lock size={13} />
                            <span>Verrouillé</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`btn-sm ${assignment.completed ? 'btn-secondary' : 'btn-primary'}`}
                            onClick={() => onToggleComplete(assignment.juzNumber)}
                          >
                            <Check size={14} />
                            <span>{assignment.completed ? 'Décocher' : 'Valider'}</span>
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => onQuickTakeJuz(assignment.juzNumber)}
                        >
                          <Plus size={14} />
                          <span>{isFreed ? 'Reprendre' : 'Prendre'}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
