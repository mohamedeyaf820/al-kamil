import { useEffect, useState } from 'react';
import { Bell, ChevronDown, ChevronUp, Mail, Smartphone, X } from 'lucide-react';
import type { CommunityRulesPayload } from '../types/kamil';
import {
  DAY_NAMES_FULL,
  DAY_NAMES_SHORT,
  DURATION_PRESETS,
  formatDayList,
  formatDurationLabel,
} from '../utils/cycle';

interface CreateCommunityModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (payload: CommunityRulesPayload) => Promise<void>;
}

const SMART_DEFAULTS: Record<
  number,
  { startDay: number; reminderDays: number[]; remindAllDays: number[]; releaseDay: number | null }
> = {
  7: { startDay: 0, reminderDays: [3, 4], remindAllDays: [], releaseDay: 5 },
  14: { startDay: 0, reminderDays: [1, 3, 4], remindAllDays: [1], releaseDay: 5 },
  30: { startDay: 0, reminderDays: [0, 3], remindAllDays: [0], releaseDay: 5 },
  60: { startDay: 0, reminderDays: [0, 3], remindAllDays: [0], releaseDay: 5 },
};

export function CreateCommunityModal({
  isOpen,
  onClose,
  onCreate,
}: CreateCommunityModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [durationDays, setDurationDays] = useState(7);
  const [customMode, setCustomMode] = useState(false);
  const [startDayOfWeek, setStartDayOfWeek] = useState(0); // 0 = Dimanche
  const [reminderDays, setReminderDays] = useState<number[]>([3, 4]); // Mer, Jeu
  const [remindAllDays, setRemindAllDays] = useState<number[]>([]);
  const [releaseSuggestionDay, setReleaseSuggestionDay] = useState<number | null>(5); // Ven
  const [reminderHour, setReminderHour] = useState(9);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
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

  const closingDayOfWeek = (startDayOfWeek + Math.max(1, durationDays) - 1) % 7;

  const applyPreset = (days: number) => {
    setCustomMode(false);
    setDurationDays(days);
    const preset = SMART_DEFAULTS[days];
    if (preset && !showAdvanced) {
      setStartDayOfWeek(preset.startDay);
      setReminderDays(preset.reminderDays);
      setRemindAllDays(preset.remindAllDays);
      setReleaseSuggestionDay(preset.releaseDay);
    }
  };

  const toggleReminderDay = (dow: number) => {
    setReminderDays((prev) => {
      if (prev.includes(dow)) {
        setRemindAllDays((oldAll) => oldAll.filter((d) => d !== dow));
        return prev.filter((d) => d !== dow);
      }
      return [...prev, dow].sort((a, b) => a - b);
    });
  };

  const toggleRemindAllDay = (dow: number) => {
    if (!reminderDays.includes(dow)) {
      setReminderDays((prev) => [...prev, dow].sort((a, b) => a - b));
    }
    setRemindAllDays((prev) =>
      prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow].sort((a, b) => a - b)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) {
      setError('Donnez un nom clair à votre Khatm (au moins 3 caractères).');
      return;
    }
    if (durationDays < 3 || durationDays > 180) {
      setError('La durée doit être comprise entre 3 et 180 jours.');
      return;
    }

    setBusy(true);
    setError('');
    await onCreate({
      name: name.trim(),
      description: description.trim(),
      durationDays,
      startDayOfWeek,
      reminderDays,
      remindAllDays,
      releaseSuggestionDay,
      reminderHour,
      emailRemindersEnabled: emailEnabled,
      pushRemindersEnabled: pushEnabled,
    });
    setBusy(false);
    setName('');
    setDescription('');
    setShowAdvanced(false);
    onClose();
  };

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-khatm-title"
      onClick={onClose}
    >
      <div className="modal-panel modal-panel-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="create-khatm-title" className="modal-title">
              Créer un nouveau Khatm
            </h2>
            <p className="modal-sub">
              Choisis un nom et une durée. Tu pourras ajuster les rappels à tout moment.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="wizard-form">
          <div className="form-row">
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="khatm-name" className="form-label">
                Nom du Khatm
              </label>
              <input
                id="khatm-name"
                type="text"
                className="input"
                placeholder="Ex : Khatm Space Coran"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError('');
                }}
                autoFocus
                required
              />
            </div>

            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="khatm-desc" className="form-label">
                Description (optionnel)
              </label>
              <input
                id="khatm-desc"
                type="text"
                className="input"
                placeholder="Ex : Lecture mensuelle du groupe"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          <div className="wizard-block">
            <span className="form-label" style={{ display: 'block', marginBottom: 10 }}>
              Durée du Khatm
            </span>
            <div className="duration-grid">
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset.days}
                  type="button"
                  className={`choice-pill ${!customMode && durationDays === preset.days ? 'is-active' : ''}`}
                  onClick={() => applyPreset(preset.days)}
                >
                  <strong>{preset.label}</strong>
                  <span className="tabular">{preset.short}</span>
                </button>
              ))}
              <button
                type="button"
                className={`choice-pill ${customMode ? 'is-active' : ''}`}
                onClick={() => {
                  setCustomMode(true);
                  setShowAdvanced(true);
                }}
              >
                <strong>Perso</strong>
                <span>Jours</span>
              </button>
            </div>
          </div>

          <div className="rules-summary-box">
            <strong>Résumé :</strong>{' '}
            <span>
              Cycle de {formatDurationLabel(durationDays)} ({DAY_NAMES_FULL[startDayOfWeek]} →{' '}
              {DAY_NAMES_FULL[closingDayOfWeek]}). Rappels : {formatDayList(reminderDays)}
              {remindAllDays.length > 0 ? ` (tous : ${formatDayList(remindAllDays)})` : ''}.
              {releaseSuggestionDay !== null
                ? ` Suggestion de libération : ${DAY_NAMES_FULL[releaseSuggestionDay]}.`
                : ''}
            </span>
          </div>

          <button
            type="button"
            className="advanced-toggle-btn"
            onClick={() => setShowAdvanced((prev) => !prev)}
            aria-expanded={showAdvanced}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Bell size={15} color="var(--emerald)" />
              <span>Personnaliser les règles de rappel (optionnel)</span>
            </span>
            {showAdvanced ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showAdvanced && (
            <div className="wizard-block">
              {customMode && (
                <div className="form-field" style={{ marginBottom: 12 }}>
                  <label htmlFor="custom-days" className="form-label">
                    Nombre de jours (entre 3 et 180)
                  </label>
                  <input
                    id="custom-days"
                    type="number"
                    min={3}
                    max={180}
                    className="input tabular"
                    style={{ maxWidth: 160 }}
                    value={durationDays}
                    onChange={(e) => setDurationDays(Number(e.target.value) || 7)}
                  />
                </div>
              )}

              <div className="form-row" style={{ marginBottom: 12 }}>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="start-day-select" className="form-label">
                    Jour de début
                  </label>
                  <select
                    id="start-day-select"
                    className="select"
                    value={startDayOfWeek}
                    onChange={(e) => setStartDayOfWeek(Number(e.target.value))}
                  >
                    {DAY_NAMES_FULL.map((d, idx) => (
                      <option key={d} value={idx}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="reminder-hour-select" className="form-label">
                    Heure des rappels
                  </label>
                  <select
                    id="reminder-hour-select"
                    className="select tabular"
                    value={reminderHour}
                    onChange={(e) => setReminderHour(Number(e.target.value))}
                  >
                    {[7, 8, 9, 10, 12, 14, 18, 20].map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}h00
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-field" style={{ marginBottom: 12 }}>
                <span className="form-label">Jours de rappel (lecteurs non validés)</span>
                <div className="day-chip-row">
                  {DAY_NAMES_SHORT.map((short, idx) => {
                    const active = reminderDays.includes(idx);
                    return (
                      <button
                        key={short}
                        type="button"
                        className={`day-chip ${active ? 'is-active' : ''}`}
                        onClick={() => toggleReminderDay(idx)}
                        aria-pressed={active}
                      >
                        {short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="form-field" style={{ marginBottom: 12 }}>
                <span className="form-label">
                  Rappel collectif (tous les participants)
                </span>
                <div className="day-chip-row">
                  {DAY_NAMES_SHORT.map((short, idx) => {
                    const active = remindAllDays.includes(idx);
                    return (
                      <button
                        key={`all-${short}`}
                        type="button"
                        className={`day-chip ${active ? 'is-all' : ''}`}
                        onClick={() => toggleRemindAllDay(idx)}
                        aria-pressed={active}
                      >
                        {short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="form-field" style={{ marginBottom: 12 }}>
                <label htmlFor="release-day-select" className="form-label">
                  Jour de suggestion de libération
                </label>
                <select
                  id="release-day-select"
                  className="select"
                  value={releaseSuggestionDay === null ? 'none' : String(releaseSuggestionDay)}
                  onChange={(e) =>
                    setReleaseSuggestionDay(e.target.value === 'none' ? null : Number(e.target.value))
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

              <div className="channel-row">
                <label className="channel-check">
                  <input
                    type="checkbox"
                    checked={pushEnabled}
                    onChange={(e) => setPushEnabled(e.target.checked)}
                  />
                  <Smartphone size={15} color="var(--emerald)" />
                  <span>Notifications in-app</span>
                </label>
                <label className="channel-check">
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                  />
                  <Mail size={15} color="var(--emerald)" />
                  <span>Rappels par email</span>
                </label>
              </div>
            </div>
          )}

          {error && <p className="form-error">{error}</p>}

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? 'Création...' : 'Créer ce Khatm'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
