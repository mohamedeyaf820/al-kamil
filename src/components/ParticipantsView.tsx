import { useState } from 'react';
import {
  BellOff,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  ShieldCheck,
  UserMinus,
} from 'lucide-react';
import { getJuzMeta } from '../data/juzCatalog';
import type { Community, JuzAssignment, ReminderStage, UserProfile } from '../types/kamil';
import {
  canUncheckJuzDirect,
  canValidateJuz,
  isCommunityAdmin,
} from '../utils/permissions';
import { DEFAULT_DIAL_CODE, isValidE164, normalizePhone } from '../utils/phone';
import { buildPersonalReminderMessage, buildWhatsAppUrl } from '../utils/reminders';

interface ParticipantsViewProps {
  community: Community;
  users: UserProfile[];
  currentUserId: string;
  isAdmin: boolean;
  assignments: JuzAssignment[];
  communityName: string;
  weekId: string;
  durationDays: number;
  stage: ReminderStage;
  onToggleComplete: (juzNumber: number) => void;
  onLockedAttempt: (juzNumber: number, ownerName: string, isCompleted: boolean) => void;
  onToggleAdminRole: (userId: string) => void;
  onAddJuzForUser: (userId: string) => void;
  onOpenClaimModal: () => void;
  onUpdateUser: (userId: string, patch: { phone?: string; remindersMuted?: boolean }) => void;
  onLogReminder: (user: UserProfile, pendingJuz: number[], channel: 'whatsapp') => void;
  onGenerateResetCode: (user: UserProfile) => void;
  onRemoveMember: (user: UserProfile) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function ParticipantsView({
  community,
  users,
  currentUserId,
  isAdmin,
  assignments,
  communityName,
  weekId,
  durationDays,
  stage,
  onToggleComplete,
  onLockedAttempt,
  onToggleAdminRole,
  onAddJuzForUser,
  onOpenClaimModal,
  onUpdateUser,
  onLogReminder,
  onGenerateResetCode,
  onRemoveMember,
}: ParticipantsViewProps) {
  const [editingPhoneId, setEditingPhoneId] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [phoneError, setPhoneError] = useState('');

  const availableCount = assignments.filter((a) => !a.userId).length;

  const data = [...users]
    .map((user) => {
      const userJuz = assignments
        .filter((a) => a.userId === user.id)
        .sort((a, b) => a.juzNumber - b.juzNumber);
      const completed = userJuz.filter((a) => a.completed);
      const pending = userJuz.filter((a) => !a.completed);
      return { user, userJuz, completed, pending };
    })
    .sort((a, b) => {
      if (a.user.id === currentUserId) return -1;
      if (b.user.id === currentUserId) return 1;
      if (a.userJuz.length > 0 && b.userJuz.length === 0) return -1;
      if (a.userJuz.length === 0 && b.userJuz.length > 0) return 1;
      return a.user.name.localeCompare(b.user.name, 'fr');
    });

  return (
    <section aria-label="Lecteurs de la communauté">
      <div className="section-header">
        <div>
          <h2 className="section-title">Lecteurs et rôles</h2>
          <p className="section-desc">
            Chaque lecteur valide ses propres juz. Les juz validés sont verrouillés : personne d'autre ne peut les décocher.
          </p>
        </div>

        <button
          type="button"
          className="btn-primary"
          onClick={onOpenClaimModal}
          disabled={availableCount === 0}
        >
          <Plus size={16} />
          <span>{isAdmin ? 'Attribuer des juz' : 'Prendre mes juz'}</span>
        </button>
      </div>

      {isAdmin && data.some((d) => d.pending.length > 0 && !d.user.remindersMuted && d.user.phone) && (
        <div className="card-box" style={{ marginBottom: 16 }}>
          <h3 className="card-box-title" style={{ fontSize: 'var(--text-sm)', marginBottom: 8 }}>
            À relancer maintenant (1 clic WhatsApp)
          </h3>
          <div className="closing-share-actions">
            {data
              .filter((d) => d.pending.length > 0 && !d.user.remindersMuted && d.user.phone)
              .map(({ user, pending }) => {
                const pNums = pending.map((a) => a.juzNumber);
                const msg = buildPersonalReminderMessage(
                  user.name,
                  pNums,
                  communityName,
                  weekId,
                  durationDays,
                  stage === 'none' ? 'pending' : stage
                );
                return (
                  <a
                    key={`nudge-${user.id}`}
                    href={buildWhatsAppUrl(user.phone, msg)}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-whatsapp btn-sm"
                    onClick={() => onLogReminder(user, pNums, 'whatsapp')}
                  >
                    <MessageCircle size={14} />
                    <span>
                      {user.name} ({pNums.length})
                    </span>
                  </a>
                );
              })}
          </div>
        </div>
      )}

      {data.length === 0 ? (
        <div className="panel empty-state">
          <strong>Aucun membre pour ce Khatm</strong>
          <span>Partage le code d'invitation ou prends un premier juz.</span>
        </div>
      ) : (
        <div className="participants-grid">
          {data.map(({ user, userJuz, completed, pending }) => {
            const hasJuz = userJuz.length > 0;
            const pct = hasJuz ? Math.round((completed.length / userJuz.length) * 100) : 0;
            const allDone = hasJuz && pending.length === 0;
            const pendingNums = pending.map((a) => a.juzNumber);
            const memberIsAdmin = isCommunityAdmin(community, user.id);
            const isCreator = community.createdByUserId === user.id;
            const canAddForThisUser = user.id === currentUserId || isAdmin;
            const canEditOwnPhone = user.id === currentUserId;
            const waMsg = hasJuz && !allDone
              ? buildPersonalReminderMessage(
                  user.name,
                  pendingNums,
                  communityName,
                  weekId,
                  durationDays,
                  stage === 'none' ? 'pending' : stage
                )
              : '';

            return (
              <article
                key={user.id}
                className={`participant-card ${allDone ? 'is-all-done' : ''}`}
              >
                <div className="participant-top">
                  <div className="participant-identity">
                    <span className={`reader-avatar is-lg ${allDone ? 'is-gold' : ''}`}>
                      {getInitials(user.name)}
                    </span>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <h3 className="participant-name">
                          {user.name}
                          {user.id === currentUserId ? ' (moi)' : ''}
                        </h3>
                        <span className={`role-tag is-compact ${memberIsAdmin ? 'is-admin' : 'is-guest'}`}>
                          {memberIsAdmin && <ShieldCheck size={11} />}
                          <span>{isCreator ? 'Admin créateur' : memberIsAdmin ? 'Admin' : 'Invité'}</span>
                        </span>
                      </div>
                      <div className="participant-meta tabular">
                        {hasJuz
                          ? `${completed.length} / ${userJuz.length} validé${completed.length > 1 ? 's' : ''} · ${pct} %`
                          : 'Aucun juz pris pour ce cycle'}
                      </div>
                    </div>
                  </div>

                  {availableCount > 0 && canAddForThisUser && (
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => onAddJuzForUser(user.id)}
                    >
                      <Plus size={14} />
                      <span>Ajouter</span>
                    </button>
                  )}
                </div>

                {hasJuz && (
                  <>
                    <div className="progress-bar-track" aria-hidden="true">
                      <div
                        className={`progress-bar-fill ${allDone ? 'is-gold' : ''}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="participant-juz-list">
                  {userJuz.map((a) => {
                    const meta = getJuzMeta(a.juzNumber);
                    const canToggle =
                      canValidateJuz(a, currentUserId, isAdmin) ||
                      canUncheckJuzDirect(a, currentUserId);
                    const isLocked = !canToggle;

                    return (
                      <div
                        key={a.juzNumber}
                        className={`participant-juz-row ${a.completed ? 'is-done' : ''}`}
                      >
                        <div className="participant-juz-left">
                          <button
                            type="button"
                            className={`juz-check ${a.completed ? 'is-checked' : ''} ${
                              isLocked ? 'is-locked' : ''
                            }`}
                            onClick={() => {
                              if (isLocked) {
                                onLockedAttempt(a.juzNumber, user.name, a.completed);
                              } else {
                                onToggleComplete(a.juzNumber);
                              }
                            }}
                            aria-label={
                              isLocked
                                ? `Verrouillé : juz ${a.juzNumber} de ${user.name}`
                                : `Valider le juz ${a.juzNumber}`
                            }
                            aria-pressed={a.completed}
                          >
                            {a.completed ? (
                              <Check size={15} strokeWidth={3} />
                            ) : isLocked ? (
                              <Lock size={12} />
                            ) : (
                              <Check size={15} strokeWidth={3} />
                            )}
                          </button>
                          <div>
                            <div className="participant-juz-title tabular">
                              Juz {a.juzNumber}{' '}
                              <span className="arabic-inline" lang="ar" style={{ marginLeft: 8 }}>
                                {meta.arabicName}
                              </span>
                            </div>
                            <div className="participant-juz-sub">
                              {meta.startRef} à {meta.endRef}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`juz-status-text ${
                            a.completed
                              ? 'is-done'
                              : a.halfDone
                              ? 'is-confirmed'
                              : a.fridayConfirmed
                              ? 'is-confirmed'
                              : ''
                          }`}
                        >
                          {a.completed
                            ? 'Validé'
                            : a.halfDone
                            ? '1er Hizb (1/2)'
                            : a.fridayConfirmed
                            ? 'Confirmé'
                            : 'À lire'}
                        </span>
                      </div>
                    );
                  })}
                    </div>
                  </>
                )}

                {editingPhoneId === user.id && canEditOwnPhone && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="tel"
                        className="input tabular"
                        placeholder="+221 77 123 45 67"
                        value={phoneDraft}
                        onChange={(e) => {
                          setPhoneDraft(e.target.value);
                          setPhoneError('');
                        }}
                      />
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => {
                          const e164 = normalizePhone(DEFAULT_DIAL_CODE, phoneDraft);
                          if (!isValidE164(e164)) {
                            setPhoneError('Numéro WhatsApp invalide (ex : +221 77 123 45 67).');
                            return;
                          }
                          onUpdateUser(user.id, { phone: e164 });
                          setPhoneError('');
                          setEditingPhoneId(null);
                        }}
                      >
                        OK
                      </button>
                    </div>
                    {phoneError && <p className="form-error" style={{ margin: 0 }}>{phoneError}</p>}
                  </div>
                )}

                <div className="participant-foot">
                  {!hasJuz ? (
                    <span className="status-line is-muted">
                      <span>Membre sans juz pour l'instant</span>
                    </span>
                  ) : allDone ? (
                    <span className="status-line is-ok">
                      <CheckCircle2 size={15} />
                      <span>Exempté · Tout validé</span>
                    </span>
                  ) : user.remindersMuted ? (
                    <span className="status-line is-muted">
                      <BellOff size={15} />
                      <span>Rappels en pause</span>
                    </span>
                  ) : (
                    <span className="status-line is-pending tabular">
                      <Clock size={15} />
                      <span>Reste : Juz {pendingNums.join(', ')}</span>
                    </span>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {isAdmin && !isCreator && (
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => onToggleAdminRole(user.id)}
                      >
                        <ShieldCheck size={13} />
                        <span>{memberIsAdmin ? 'Retirer admin' : 'Nommer admin'}</span>
                      </button>
                    )}

                    {isAdmin && user.id !== currentUserId && (
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        title="Générer un code de réinitialisation (15 min)"
                        onClick={() => onGenerateResetCode(user)}
                      >
                        <KeyRound size={13} />
                        <span>Reset MDP</span>
                      </button>
                    )}

                    {isAdmin && !isCreator && user.id !== currentUserId && (
                      <button
                        type="button"
                        className="btn-danger-ghost btn-sm"
                        title="Retirer ce membre du Khatm"
                        onClick={() => onRemoveMember(user)}
                      >
                        <UserMinus size={13} />
                        <span>Retirer</span>
                      </button>
                    )}

                    {canEditOwnPhone && (
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => {
                          setEditingPhoneId(user.id);
                          setPhoneDraft(user.phone);
                        }}
                      >
                        <Pencil size={13} />
                        <span>{user.phone ? 'Num.' : '+ WA'}</span>
                      </button>
                    )}

                    {hasJuz && !allDone && !user.remindersMuted && (isAdmin || user.id === currentUserId) && user.phone && (
                      <a
                        href={buildWhatsAppUrl(user.phone, waMsg)}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-whatsapp btn-sm"
                        onClick={() => onLogReminder(user, pendingNums, 'whatsapp')}
                      >
                        <MessageCircle size={14} />
                        <span>Relancer</span>
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
