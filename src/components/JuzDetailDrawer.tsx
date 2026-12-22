import { useEffect, useState } from 'react';
import { Bell, BookOpen, Check, Lock, MessageCircle, ShieldAlert, Trash2, X } from 'lucide-react';
import { getJuzMeta } from '../data/juzCatalog';
import type { JuzAssignment, ReminderStage, UserProfile } from '../types/kamil';
import { formatTimeStamp } from '../utils/cycle';
import {
  canAdminUndoValidation,
  canEditJuzNote,
  canReassignJuz,
  canReleaseJuz,
  canUncheckJuzDirect,
  canValidateJuz,
} from '../utils/permissions';
import { buildPersonalReminderMessage, buildWhatsAppUrl } from '../utils/reminders';

interface JuzDetailDrawerProps {
  assignment: JuzAssignment | null;
  users: UserProfile[];
  currentUserId: string;
  isAdmin: boolean;
  communityName: string;
  weekId: string;
  durationDays: number;
  stage: ReminderStage;
  onClose: () => void;
  onToggleComplete: (juzNumber: number) => void;
  onToggleHalfDone: (juzNumber: number, nextHalfDone: boolean) => void;
  onAdminUndoValidation: (juzNumber: number) => void;
  onUpdateNote: (juzNumber: number, note: string) => void;
  onRelease: (juzNumber: number, markForHelp: boolean) => void;
  onAssignUser: (juzNumber: number, userId: string) => void;
  onConfirmFriday: (juzNumber: number) => void;
  onLogReminder: (user: UserProfile, pendingJuz: number[], channel: 'whatsapp') => void;
}

export function JuzDetailDrawer({
  assignment,
  users,
  currentUserId,
  isAdmin,
  communityName,
  weekId,
  durationDays,
  stage,
  onClose,
  onToggleComplete,
  onToggleHalfDone,
  onAdminUndoValidation,
  onUpdateNote,
  onRelease,
  onAssignUser,
  onConfirmFriday,
  onLogReminder,
}: JuzDetailDrawerProps) {
  const [note, setNote] = useState(assignment?.note ?? '');
  const [confirmAdminUnlock, setConfirmAdminUnlock] = useState(false);

  useEffect(() => {
    if (!assignment) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [assignment, onClose]);

  if (!assignment) return null;

  const meta = getJuzMeta(assignment.juzNumber);
  const currentReader = assignment.userId
    ? users.find((u) => u.id === assignment.userId) ?? null
    : null;
  const validator = assignment.completedByUserId
    ? users.find((u) => u.id === assignment.completedByUserId) ?? null
    : currentReader;
  // Un ancien membre reste affiché comme lecteur mais ne peut plus recevoir de juz
  const sortedUsers = users.filter((u) => u.createdAt !== '').sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const isMine = assignment.userId === currentUserId;

  const canValidate = canValidateJuz(assignment, currentUserId, isAdmin);
  const canUncheckDirect = canUncheckJuzDirect(assignment, currentUserId);
  const canAdminUnlock = canAdminUndoValidation(assignment, currentUserId, isAdmin);
  const canEditNote = canEditJuzNote(assignment, currentUserId, isAdmin);
  const canRelease = canReleaseJuz(assignment, currentUserId, isAdmin);
  const canReassign = canReassignJuz(assignment, isAdmin);

  const reminderMessage = currentReader
    ? buildPersonalReminderMessage(
        currentReader.name,
        [assignment.juzNumber],
        communityName,
        weekId,
        durationDays,
        stage === 'none' ? 'pending' : stage
      )
    : '';

  return (
    <div
      className="backdrop is-drawer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-juz-title"
      onClick={onClose}
    >
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 id="drawer-juz-title" className="modal-title tabular">
              Juz {assignment.juzNumber}
            </h2>
            <p className="modal-sub drawer-arabic-line">
              <span className="arabic-drawer" lang="ar">
                {meta.arabicName}
              </span>
              <span>{meta.transliteration}</span>
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-info-card">
          <div>
            <strong>Début :</strong> {meta.startRef}
          </div>
          <div>
            <strong>Fin :</strong> {meta.endRef}
          </div>
          <div className="tabular">
            <strong>Pages (Mushaf de Médine) :</strong> {meta.pages}
          </div>
          <a
            href={`https://mushafplus.com/lire/?juz=${assignment.juzNumber}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary btn-sm"
            style={{ marginTop: 8, alignSelf: 'flex-start' }}
          >
            <BookOpen size={14} />
            <span>Lire le Juz {assignment.juzNumber} sur MushafPlus</span>
          </a>
        </div>

        {currentReader ? (
          <>
            {canValidate || canUncheckDirect ? (
              <button
                type="button"
                className={`drawer-validate-box ${assignment.completed ? 'is-done' : ''}`}
                onClick={() => onToggleComplete(assignment.juzNumber)}
                aria-pressed={assignment.completed}
              >
                <div style={{ textAlign: 'left' }}>
                  <strong style={{ display: 'block', fontSize: 'var(--text-body)' }}>
                    {assignment.completed ? 'Lecture validée' : 'Valider comme lu'}
                  </strong>
                  <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                    {assignment.completed
                      ? `Coché ${assignment.completedAt ? `le ${formatTimeStamp(assignment.completedAt)}` : ''} · Verrouillé pour les autres`
                      : `${currentReader.name} · Aucun rappel dès validation`}
                  </span>
                </div>
                <span className={`juz-check ${assignment.completed ? 'is-checked' : ''}`} aria-hidden="true">
                  <Check size={16} strokeWidth={3} />
                </span>
              </button>
            ) : (
              <div className={`drawer-lock-card ${assignment.completed ? 'is-done' : ''}`}>
                <Lock size={18} color={assignment.completed ? 'var(--gold)' : 'var(--text-muted)'} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>
                    {assignment.completed
                      ? `Validation verrouillée (${validator?.name ?? currentReader.name})`
                      : `Réservé à ${currentReader.name}`}
                  </strong>
                  <span>
                    {assignment.completed
                      ? `Validé${assignment.completedAt ? ` le ${formatTimeStamp(assignment.completedAt)}` : ''}. Seul ${currentReader.name} peut modifier sa validation.`
                      : `En tant qu’invité, tu peux valider uniquement tes propres juz.`}
                  </span>
                </div>
              </div>
            )}

            {(canValidate || canUncheckDirect) && !assignment.completed && (
              <button
                type="button"
                className={`btn-sm ${assignment.halfDone ? 'btn-gold' : 'btn-secondary'}`}
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => onToggleHalfDone(assignment.juzNumber, !assignment.halfDone)}
              >
                <BookOpen size={14} />
                <span>
                  {assignment.halfDone
                    ? '1er Hizb lu (1/2) · En cours'
                    : 'Marquer le 1er Hizb lu (1/2)'}
                </span>
              </button>
            )}

            {canAdminUnlock && (
              <div className="admin-unlock-box">
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <ShieldAlert size={16} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ fontSize: 'var(--text-sm)' }}>
                    <strong>Protection Admin</strong>
                    <span style={{ display: 'block', color: 'var(--text-secondary)' }}>
                      Cette validation est verrouillée. N'annulez qu'à la demande du lecteur (l'action sera journalisée).
                    </span>
                  </div>
                </div>
                {!confirmAdminUnlock ? (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setConfirmAdminUnlock(true)}
                  >
                    Déverrouiller (Admin)
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-danger-ghost btn-sm"
                      onClick={() => {
                        onAdminUndoValidation(assignment.juzNumber);
                        setConfirmAdminUnlock(false);
                      }}
                    >
                      Confirmer l'annulation
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => setConfirmAdminUnlock(false)}
                    >
                      Conserver validé
                    </button>
                  </div>
                )}
              </div>
            )}

            {!assignment.completed && stage === 'release_suggestion' && !assignment.fridayConfirmed && (isMine || isAdmin) && (
              <div className="friday-prompt-box">
                <strong>Suggestion de libération</strong>
                <span>Est-ce que {isMine ? 'tu pourras' : `${currentReader.name} pourra`} terminer ce juz avant la clôture ?</span>
                <div className="friday-prompt-actions">
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => onConfirmFriday(assignment.juzNumber)}
                  >
                    Oui, je le lis
                  </button>
                  <button
                    type="button"
                    className="btn-danger-ghost btn-sm"
                    onClick={() => {
                      onRelease(assignment.juzNumber, true);
                      onClose();
                    }}
                  >
                    Non, libérer
                  </button>
                </div>
              </div>
            )}

            {canReassign ? (
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="drawer-user-select" className="form-label">
                  Lecteur assigné (Admin)
                </label>
                <select
                  id="drawer-user-select"
                  className="select"
                  value={currentReader.id}
                  onChange={(e) => onAssignUser(assignment.juzNumber, e.target.value)}
                >
                  {sortedUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                      {u.id === currentUserId ? ' (moi)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="drawer-info-card">
                <div>
                  <strong>Lecteur :</strong> {currentReader.name}
                  {isMine ? ' (moi)' : ''}
                </div>
              </div>
            )}

            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="drawer-note" className="form-label">
                Note d'avancement
              </label>
              {canEditNote ? (
                <>
                  <textarea
                    id="drawer-note"
                    className="textarea"
                    placeholder="Ex : j'ai lu la moitié..."
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    onBlur={() => onUpdateNote(assignment.juzNumber, note.trim())}
                  />
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    style={{ alignSelf: 'flex-start', marginTop: 4 }}
                    onClick={() => onUpdateNote(assignment.juzNumber, note.trim())}
                  >
                    Enregistrer la note
                  </button>
                </>
              ) : (
                <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                  {assignment.note || 'Aucune note laissée par le lecteur.'}
                </p>
              )}
            </div>

            {!assignment.completed && isAdmin && !isMine && !currentReader.remindersMuted && currentReader.phone && (
              <div className="drawer-reminder-box">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--amber)', fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                  <Bell size={15} />
                  <span>Envoyer un rappel ciblé</span>
                </div>
                <a
                  href={buildWhatsAppUrl(currentReader.phone, reminderMessage)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-whatsapp"
                  onClick={() => onLogReminder(currentReader, [assignment.juzNumber], 'whatsapp')}
                >
                  <MessageCircle size={15} />
                  <span>Relancer {currentReader.name}</span>
                </a>
              </div>
            )}

            {canRelease && (
              <div style={{ marginTop: 'auto', paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                <button
                  type="button"
                  className="btn-danger-ghost"
                  style={{ width: '100%' }}
                  onClick={() => {
                    onRelease(assignment.juzNumber, stage === 'release_suggestion' || stage === 'closing');
                    onClose();
                  }}
                >
                  <Trash2 size={15} />
                  <span>Libérer ce juz pour le groupe</span>
                </button>
              </div>
            )}
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
              {assignment.releasedForHelp
                ? `Ce juz a été libéré${assignment.releasedByName ? ` par ${assignment.releasedByName}` : ''} afin qu'un volontaire puisse le reprendre avant la clôture.`
                : 'Ce juz est libre. Prends-le pour toi en un clic.'}
            </p>

            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                onAssignUser(assignment.juzNumber, currentUserId);
                onClose();
              }}
            >
              {assignment.releasedForHelp ? 'Reprendre ce juz pour aider' : `Prendre le juz ${assignment.juzNumber}`}
            </button>

            {isAdmin && (
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="drawer-assign-other" className="form-label">
                  Ou attribuer à un invité (Admin)
                </label>
                <select
                  id="drawer-assign-other"
                  className="select"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      onAssignUser(assignment.juzNumber, e.target.value);
                      onClose();
                    }
                  }}
                >
                  <option value="" disabled>
                    Choisir un lecteur...
                  </option>
                  {sortedUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
