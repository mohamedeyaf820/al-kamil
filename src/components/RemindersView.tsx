import { useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  HandHeart,
  MessageCircle,
  RotateCcw,
  Send,
  Smartphone,
} from 'lucide-react';
import type { CronRunEntry, ReminderLogEntry, ReminderSettings, UserProfile } from '../types/kamil';
import {
  DAY_NAMES_FULL,
  DAY_NAMES_SHORT,
  DURATION_PRESETS,
  formatTimeStamp,
} from '../utils/cycle';
import { buildWhatsAppUrl, type ReminderEvaluation } from '../utils/reminders';

interface RemindersViewProps {
  evaluation: ReminderEvaluation;
  settings: ReminderSettings;
  durationDays: number;
  simulatedDayOffset: number | null;
  reminderLogs: ReminderLogEntry[];
  weekId: string;
  currentUserId: string;
  isAdmin: boolean;
  onSimulateDay: (dayIndex: number | null) => void;
  onUpdateSettings: (patch: Partial<ReminderSettings> & { durationDays?: number }) => void;
  onSendInAppNotifications: (mode: 'pending' | 'all' | 'release_suggestion' | 'available_juz') => void;
  onToggleUserMute: (userId: string) => void;
  onConfirmReleaseDay: (juzNumber: number) => void;
  onReleaseJuz: (juzNumber: number, markForHelp: boolean) => void;
  onTakeFreedJuz: (juzNumber: number) => void;
  onLogReminder: (
    user: UserProfile,
    pendingJuz: number[],
    channel: 'whatsapp' | 'clipboard' | 'browser' | 'manual'
  ) => void;
  onCopyText: (text: string, feedback: string) => void;
  onTestBrowserNotification: () => void;
  cronRuns: CronRunEntry[];
  autoRunBusy: boolean;
  onTriggerAutoReminders: () => void;
  pushSupported: boolean;
  pushSubscribed: boolean;
  pushBusy: boolean;
  onTogglePush: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

export function RemindersView({
  evaluation,
  settings,
  durationDays,
  simulatedDayOffset,
  reminderLogs,
  weekId,
  currentUserId,
  isAdmin,
  onSimulateDay,
  onUpdateSettings,
  onSendInAppNotifications,
  onToggleUserMute,
  onConfirmReleaseDay,
  onReleaseJuz,
  onTakeFreedJuz,
  onLogReminder,
  onCopyText,
  onTestBrowserNotification,
  cronRuns,
  autoRunBusy,
  onTriggerAutoReminders,
  pushSupported,
  pushSubscribed,
  pushBusy,
  onTogglePush,
  canInstallPwa,
  onInstallPwa,
}: RemindersViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const cycleLogs = reminderLogs
    .filter((l) => l.weekId === weekId)
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt));

  const toggleReminderDay = (dow: number) => {
    if (!isAdmin) return;
    const exists = settings.reminderDays.includes(dow);
    const nextDays = exists
      ? settings.reminderDays.filter((d) => d !== dow)
      : [...settings.reminderDays, dow].sort((a, b) => a - b);
    const nextAll = exists
      ? settings.remindAllDays.filter((d) => d !== dow)
      : settings.remindAllDays;
    onUpdateSettings({ reminderDays: nextDays, remindAllDays: nextAll });
  };

  const toggleRemindAllDay = (dow: number) => {
    if (!isAdmin) return;
    const exists = settings.remindAllDays.includes(dow);
    const nextAll = exists
      ? settings.remindAllDays.filter((d) => d !== dow)
      : [...settings.remindAllDays, dow].sort((a, b) => a - b);
    const nextDays = settings.reminderDays.includes(dow)
      ? settings.reminderDays
      : [...settings.reminderDays, dow].sort((a, b) => a - b);
    onUpdateSettings({ reminderDays: nextDays, remindAllDays: nextAll });
  };

  return (
    <section aria-label="Rappels et règles personnalisées">
      <div className="section-header">
        <div>
          <h2 className="section-title">Règles de rappel et notifications</h2>
          <p className="section-desc">
            Chaque Khatm possède ses propres jours de rappel, son jour de suggestion de libération et l'envoi de notifications aux membres.
          </p>
        </div>

        <button
          type="button"
          className="btn-primary"
          onClick={() => onCopyText(evaluation.groupMessage, 'Message groupé copié.')}
        >
          <Copy size={16} />
          <span>Copier le message groupé</span>
        </button>
      </div>

      {/* Status & Day Simulator */}
      <div
        className={`reminder-status-card ${
          evaluation.isReminderDay && evaluation.candidates.length > 0
            ? 'is-active'
            : evaluation.candidates.length === 0
            ? 'is-complete'
            : ''
        }`}
      >
        <div className="reminder-status-top">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            {evaluation.candidates.length === 0 ? (
              <CheckCircle2 size={24} color="var(--gold)" style={{ flexShrink: 0, marginTop: 2 }} />
            ) : evaluation.isReminderDay ? (
              <BellRing size={24} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
            ) : (
              <Bell size={24} color="var(--emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
            )}
            <div>
              <h3 className="reminder-status-title">{evaluation.headline}</h3>
              <p className="reminder-status-desc">{evaluation.description}</p>
            </div>
          </div>

          <div className="reminder-mini-stats">
            <div>
              <strong className="tabular" style={{ color: 'var(--amber)' }}>
                {evaluation.candidates.length}
              </strong>
              <span>en cours</span>
            </div>
            <div>
              <strong className="tabular" style={{ color: 'var(--gold)' }}>
                {evaluation.exemptUsers.length}
              </strong>
              <span>exemptés</span>
            </div>
            <div>
              <strong className="tabular" style={{ color: 'var(--emerald)' }}>
                {evaluation.releasedForHelpJuz.length}
              </strong>
              <span>libérés</span>
            </div>
          </div>
        </div>

        <div className="simulator-bar">
          <span className="simulator-label">Aperçu d'un autre jour (test) :</span>
          <div className="segmented is-wrap" role="group" aria-label="Simulateur de jour">
            {DAY_NAMES_SHORT.map((short, idx) => (
              <button
                key={short}
                type="button"
                className={`seg-btn ${evaluation.activeDayIndex === idx ? 'is-active' : ''}`}
                onClick={() => onSimulateDay(idx)}
              >
                {short}
                {settings.releaseSuggestionDay === idx
                  ? ' ?'
                  : settings.reminderDays.includes(idx)
                  ? ' •'
                  : ''}
              </button>
            ))}
          </div>
          {simulatedDayOffset !== null && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => onSimulateDay(null)}
            >
              <RotateCcw size={13} />
              <span>Jour réel</span>
            </button>
          )}
        </div>
      </div>

      {/* Admin quick broadcast real in-app notifications */}
      {isAdmin && (
        <div className="card-box" style={{ marginBottom: 18 }}>
          <div className="automation-head">
            <div>
              <h3 className="card-box-title">Automatisation serveur (pg_cron + Push + WhatsApp)</h3>
              <p className="card-box-sub">
                Chaque heure (UTC/Dakar), le serveur vérifie les règles de ce Khatm et envoie automatiquement les rappels prévus.
              </p>
            </div>
            <span className="status-pill is-live">
              <Clock size={12} />
              <span>Cron actif</span>
            </span>
          </div>

          <div className="automation-meta-row">
            <div className="form-field" style={{ marginBottom: 0, minWidth: 160 }}>
              <label htmlFor="rules-hour" className="form-label" style={{ fontSize: '0.78rem' }}>
                Heure d’envoi auto (Dakar/UTC)
              </label>
              <select
                id="rules-hour"
                className="select"
                value={String(settings.reminderHour)}
                onChange={(e) => onUpdateSettings({ reminderHour: Number(e.target.value) })}
              >
                {[6, 7, 8, 9, 10, 12, 14, 16, 18, 19, 20, 21].map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="btn-primary btn-sm"
              disabled={autoRunBusy}
              onClick={onTriggerAutoReminders}
            >
              <Send size={14} />
              <span>{autoRunBusy ? 'Envoi auto...' : 'Lancer les rappels auto maintenant'}</span>
            </button>
          </div>

          {cronRuns.length > 0 && (
            <div className="cron-runs-mini">
              {cronRuns.slice(0, 3).map((r) => (
                <div key={r.id} className="cron-run-chip">
                  <strong>{r.mode}</strong>
                  <span>{r.runDate}</span>
                  <span>
                    {r.inAppSent} in-app · {r.pushSent} push
                    {r.whatsappSent > 0 ? ` · ${r.whatsappSent} WA` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="automation-divider" />

          <h4 className="card-box-title" style={{ fontSize: 'var(--text-sm)', marginBottom: 6 }}>
            Envoi manuel rapide (in-app)
          </h4>
          <div className="broadcast-grid">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => onSendInAppNotifications('all')}
            >
              <Send size={14} />
              <span>Rappel à tous</span>
            </button>
            <button
              type="button"
              className="btn-amber btn-sm"
              onClick={() => onSendInAppNotifications('pending')}
            >
              <BellRing size={14} />
              <span>Non validés ({evaluation.candidates.length})</span>
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => onSendInAppNotifications('release_suggestion')}
            >
              <HandHeart size={14} />
              <span>Suggestion de libération</span>
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => onSendInAppNotifications('available_juz')}
            >
              <Send size={14} />
              <span>Proposer juz libres</span>
            </button>
          </div>
        </div>
      )}

      {/* Released for help */}
      {evaluation.releasedForHelpJuz.length > 0 && (
        <div className="help-offer-card">
          <div className="help-offer-head">
            <HandHeart size={22} color="var(--emerald)" />
            <div>
              <strong>Juz libérés pour l'entraide ({evaluation.releasedForHelpJuz.length})</strong>
              <span>
                Proposés automatiquement aux membres du Khatm pour compléter avant {evaluation.closingDateLabel}.
              </span>
            </div>
          </div>
          <div className="help-offer-list">
            {evaluation.releasedForHelpJuz.map((j) => (
              <div key={j.juzNumber} className="help-offer-item">
                <div>
                  <strong className="tabular">Juz {j.juzNumber}</strong>
                  {j.releasedByName && (
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginLeft: 8 }}>
                      libéré par {j.releasedByName}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() => onTakeFreedJuz(j.juzNumber)}
                >
                  Reprendre
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="reminders-layout">
        <div className="stack">
          <div className="card-box">
            <h3 className="card-box-title">
              Lecteurs encore en cours ({evaluation.candidates.length})
            </h3>
            <p className="card-box-sub">
              Dès qu'un lecteur valide tous ses juz, il est retiré automatiquement de cette liste.
            </p>

            {evaluation.candidates.length === 0 ? (
              <div className="empty-state" style={{ padding: '20px 10px' }}>
                <strong>Aucun lecteur en attente</strong>
                <span>Tout le monde a validé ou les rappels sont en pause.</span>
              </div>
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {evaluation.candidates.map((cand) => {
                  const isOpen = expandedId === cand.user.id;
                  return (
                    <div key={cand.user.id} className="reminder-item">
                      <div className="reminder-item-head">
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong>{cand.user.name}</strong>
                            <span className="tabular" style={{ fontSize: 'var(--text-sm)', color: 'var(--amber)', fontWeight: 600 }}>
                              Juz {cand.pendingJuz.join(', ')}
                            </span>
                            {cand.confirmedReleaseJuz.length > 0 && (
                              <span className="tabular" style={{ fontSize: '0.75rem', color: 'var(--emerald)', fontWeight: 600 }}>
                                · Confirmé ({cand.confirmedReleaseJuz.join(', ')})
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>
                            {cand.completedJuz.length > 0 ? `Validé : ${cand.completedJuz.join(', ')} · ` : ''}
                            {cand.alreadyRemindedThisWeek && cand.lastRemindedAt
                              ? `Relancé ${formatTimeStamp(cand.lastRemindedAt)}`
                              : 'Pas encore relancé sur ce cycle'}
                          </div>
                        </div>

                        {cand.user.id === currentUserId && (
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => onToggleUserMute(cand.user.id)}
                          >
                            <BellOff size={13} />
                            <span>Pause</span>
                          </button>
                        )}
                      </div>

                      {evaluation.isReleaseSuggestionDay &&
                        cand.unconfirmedReleaseJuz.length > 0 &&
                        (cand.user.id === currentUserId || isAdmin) && (
                          <div className="friday-inline-row">
                            <span>Peut-il terminer avant {evaluation.closingDateLabel} ?</span>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {cand.unconfirmedReleaseJuz.map((jNum) => (
                                <div key={jNum} style={{ display: 'flex', gap: 5 }}>
                                  <button
                                    type="button"
                                    className="btn-secondary btn-sm"
                                    onClick={() => onConfirmReleaseDay(jNum)}
                                  >
                                    Oui (Juz {jNum})
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-danger-ghost btn-sm"
                                    onClick={() => onReleaseJuz(jNum, true)}
                                  >
                                    Libérer Juz {jNum}
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      {isOpen && <p className="reminder-preview">{cand.whatsappMessage}</p>}

                      <div className="reminder-actions">
                        {(isAdmin || cand.user.id === currentUserId) && cand.user.phone && (
                          <a
                            href={buildWhatsAppUrl(cand.user.phone, cand.whatsappMessage)}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-whatsapp btn-sm"
                            onClick={() => onLogReminder(cand.user, cand.pendingJuz, 'whatsapp')}
                          >
                            <MessageCircle size={14} />
                            <span>WhatsApp</span>
                          </a>
                        )}

                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => {
                            onCopyText(cand.whatsappMessage, `Rappel copié pour ${cand.user.name}.`);
                            if (isAdmin || cand.user.id === currentUserId) {
                              onLogReminder(cand.user, cand.pendingJuz, 'clipboard');
                            }
                          }}
                        >
                          <Copy size={13} />
                          <span>Copier</span>
                        </button>

                        {(isAdmin || cand.user.id === currentUserId) && (
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => onLogReminder(cand.user, cand.pendingJuz, 'manual')}
                          >
                            <Check size={13} />
                            <span>{cand.alreadyRemindedThisWeek ? 'Rappelé' : 'Marquer'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => setExpandedId(isOpen ? null : cand.user.id)}
                        >
                          {isOpen ? 'Masquer' : 'Aperçu'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {evaluation.mutedUsers.length > 0 && (
            <div className="card-box">
              <h3 className="card-box-title">Rappels en pause ({evaluation.mutedUsers.length})</h3>
              <div className="exempt-list">
                {evaluation.mutedUsers.map(({ user, pendingJuz }) => (
                  <div key={user.id} className="exempt-row">
                    <span>
                      <strong>{user.name}</strong> · Juz {pendingJuz.join(', ')}
                    </span>
                    {user.id === currentUserId && (
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => onToggleUserMute(user.id)}
                      >
                        <BellRing size={13} />
                        <span>Réactiver</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card-box">
            <h3 className="card-box-title">Message groupé prêt à copier</h3>
            <p className="reminder-preview" style={{ marginTop: 10 }}>
              {evaluation.groupMessage}
            </p>
          </div>
        </div>

        <div className="stack">
          <div className="card-box">
            <h3 className="card-box-title">
              Règles du Khatm {!isAdmin ? '(lecture seule)' : ''}
            </h3>

            <div className="form-field" style={{ marginBottom: 12 }}>
              <span className="form-label">Durée du cycle</span>
              <div className="duration-grid is-compact">
                {DURATION_PRESETS.map((p) => (
                  <button
                    key={p.days}
                    type="button"
                    disabled={!isAdmin}
                    className={`choice-pill ${durationDays === p.days ? 'is-active' : ''}`}
                    onClick={() => onUpdateSettings({ durationDays: p.days })}
                  >
                    <strong>{p.short}</strong>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field" style={{ marginBottom: 12 }}>
              <span className="form-label">Jours de rappel (non validés)</span>
              <div className="day-chip-row">
                {DAY_NAMES_SHORT.map((short, idx) => (
                  <button
                    key={short}
                    type="button"
                    disabled={!isAdmin}
                    className={`day-chip ${settings.reminderDays.includes(idx) ? 'is-active' : ''}`}
                    onClick={() => toggleReminderDay(idx)}
                  >
                    {short}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field" style={{ marginBottom: 12 }}>
              <span className="form-label">Rappel collectif (tous les membres)</span>
              <div className="day-chip-row">
                {DAY_NAMES_SHORT.map((short, idx) => (
                  <button
                    key={`ra-${short}`}
                    type="button"
                    disabled={!isAdmin}
                    className={`day-chip ${settings.remindAllDays.includes(idx) ? 'is-all' : ''}`}
                    onClick={() => toggleRemindAllDay(idx)}
                  >
                    {short}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field" style={{ marginBottom: 10 }}>
              <label htmlFor="rules-release-day" className="form-label">
                Suggestion de libération
              </label>
              <select
                id="rules-release-day"
                className="select"
                disabled={!isAdmin}
                value={settings.releaseSuggestionDay === null ? 'none' : String(settings.releaseSuggestionDay)}
                onChange={(e) =>
                  onUpdateSettings({
                    releaseSuggestionDay: e.target.value === 'none' ? null : Number(e.target.value),
                  })
                }
              >
                <option value="none">Désactivé</option>
                {DAY_NAMES_FULL.map((d, idx) => (
                  <option key={d} value={idx}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">Auto-libération si non confirmé</div>
                <div className="setting-hint">
                  Libère automatiquement le juz le jour choisi à l’heure limite.
                </div>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  disabled={!isAdmin || settings.releaseSuggestionDay === null}
                  checked={settings.autoReleaseEnabled}
                  onChange={(e) => onUpdateSettings({ autoReleaseEnabled: e.target.checked })}
                />
                <span className="switch-track"><span className="switch-thumb" /></span>
              </label>
            </div>

            {settings.autoReleaseEnabled && (
              <div className="form-field" style={{ marginTop: 8, marginBottom: 10 }}>
                <label htmlFor="rules-autorelease-hour" className="form-label" style={{ fontSize: '0.78rem' }}>
                  Heure limite d’auto-libération (UTC/Dakar)
                </label>
                <select
                  id="rules-autorelease-hour"
                  className="select"
                  disabled={!isAdmin}
                  value={String(settings.autoReleaseHour)}
                  onChange={(e) => onUpdateSettings({ autoReleaseHour: Number(e.target.value) })}
                >
                  {[12, 14, 16, 18, 19, 20, 21, 22, 23].map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="form-field" style={{ marginTop: 8, marginBottom: 10 }}>
              <label htmlFor="rules-max-juz" className="form-label">
                Plafond de juz par lecteur (levé les 2 derniers jours)
              </label>
              <select
                id="rules-max-juz"
                className="select"
                disabled={!isAdmin}
                value={settings.maxJuzPerUser === null ? 'none' : String(settings.maxJuzPerUser)}
                onChange={(e) =>
                  onUpdateSettings({
                    maxJuzPerUser: e.target.value === 'none' ? null : Number(e.target.value),
                  })
                }
              >
                <option value="none">Sans limite</option>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    Max {n} juz / lecteur
                  </option>
                ))}
              </select>
            </div>

            <div className="setting-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Smartphone size={15} color="var(--emerald)" />
                <span className="setting-label">Push / In-app</span>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={settings.pushRemindersEnabled}
                  onChange={(e) => onUpdateSettings({ pushRemindersEnabled: e.target.checked })}
                />
                <span className="switch-track"><span className="switch-thumb" /></span>
              </label>
            </div>

            <div className="stack" style={{ gap: 8, marginTop: 12 }}>
              {pushSupported && (
                <button
                  type="button"
                  className={pushSubscribed ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'}
                  style={{ width: '100%' }}
                  disabled={pushBusy}
                  onClick={onTogglePush}
                >
                  <Smartphone size={14} />
                  <span>
                    {pushBusy
                      ? 'Mise à jour...'
                      : pushSubscribed
                      ? 'Désactiver le Push sur cet appareil'
                      : 'Activer les notifications Push téléphone'}
                  </span>
                </button>
              )}

              {canInstallPwa && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  style={{ width: '100%' }}
                  onClick={onInstallPwa}
                >
                  <Download size={14} />
                  <span>Installer Al-Kamil sur l’écran d’accueil</span>
                </button>
              )}

              <button
                type="button"
                className="btn-secondary btn-sm"
                style={{ width: '100%' }}
                onClick={onTestBrowserNotification}
              >
                <BellRing size={14} />
                <span>Tester une notification locale</span>
              </button>
            </div>
          </div>

          <div className="card-box">
            <h3 className="card-box-title">
              Exemptés & volontaires ({evaluation.exemptUsers.length})
            </h3>
            {evaluation.exemptUsers.length === 0 ? (
              <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                Aucun lecteur n’a encore tout validé.
              </p>
            ) : (
              <div className="exempt-list">
                {evaluation.exemptUsers.map(({ user, completedJuz }) => (
                  <div key={user.id} className="exempt-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <CheckCircle2 size={16} color="var(--gold)" />
                      <strong>{user.name}</strong>
                    </div>
                    <span className="tabular" style={{ color: '#6b4f18', fontWeight: 600 }}>
                      Juz {completedJuz.join(', ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-box">
            <h3 className="card-box-title">Journal ({cycleLogs.length})</h3>
            {cycleLogs.length === 0 ? (
              <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                Aucun événement sur ce cycle.
              </p>
            ) : (
              <div className="log-list">
                {cycleLogs.slice(0, 8).map((log) => (
                  <div key={log.id} className="log-row">
                    <div>
                      <strong>{log.userName}</strong>
                      {log.juzNumbers.length > 0 ? ` · Juz ${log.juzNumbers.join(', ')}` : ''}
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {formatTimeStamp(log.sentAt)} · {log.detail || log.channel}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
