import { CalendarCheck2, CheckCircle2, Copy, Lock } from 'lucide-react';
import type { ReminderSettings } from '../types/kamil';
import {
  DAY_NAMES_SHORT,
  formatCycleRange,
  formatDayList,
  formatDurationLabel,
  getCountdownToEnd,
  getCycleEndDate,
  getCycleProgressPct,
  getWeeklyStripSlots,
} from '../utils/cycle';

interface CycleBannerProps {
  communityName: string;
  communityCode: string;
  roundNumber: number;
  startDateId: string;
  durationDays: number;
  reminderSettings: ReminderSettings;
  effectiveNow: Date;
  activeDayOfWeek: number;
  isSimulated: boolean;
  isAdmin: boolean;
  completedCount: number;
  assignedCount: number;
  availableCount: number;
  onSimulateDay: (dayOfWeek: number | null) => void;
  onOpenCloseRound: () => void;
  onCopyCode: () => void;
}

export function CycleBanner({
  communityName,
  communityCode,
  roundNumber,
  startDateId,
  durationDays,
  reminderSettings,
  effectiveNow,
  activeDayOfWeek,
  isSimulated,
  isAdmin,
  completedCount,
  assignedCount,
  availableCount,
  onSimulateDay,
  onOpenCloseRound,
  onCopyCode,
}: CycleBannerProps) {
  const slots = getWeeklyStripSlots(
    startDateId,
    durationDays,
    activeDayOfWeek,
    reminderSettings.reminderDays,
    reminderSettings.remindAllDays,
    reminderSettings.releaseSuggestionDay
  );
  const countdown = getCountdownToEnd(startDateId, durationDays, effectiveNow);
  const endDate = getCycleEndDate(startDateId, durationDays);
  const inProgressCount = Math.max(0, assignedCount - completedCount);
  const timeProgress = getCycleProgressPct(startDateId, durationDays, effectiveNow);

  const radius = 31;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - completedCount / 30);

  return (
    <section className="cycle-banner" aria-label="Cycle du Khatm">
      <div className="cycle-pattern" aria-hidden="true" />

      <div className="cycle-top">
        <div>
          <div className="cycle-title-row">
            <h1 className="cycle-heading">{communityName}</h1>
            <button
              type="button"
              className="banner-code-btn tabular"
              onClick={onCopyCode}
              title="Copier le code d'invitation"
            >
              <span>{communityCode}</span>
              <Copy size={12} />
            </button>
          </div>
          <p className="cycle-subtitle">
            Tour #{roundNumber} · {formatDurationLabel(durationDays)} ·{' '}
            {formatCycleRange(startDateId, durationDays)}
            {isSimulated ? ` · Simulé : ${DAY_NAMES_SHORT[activeDayOfWeek]}` : ''}
          </p>

          <div className="cycle-stats-row">
            <div className="cycle-stat">
              <span className="cycle-stat-value tabular">{countdown.label}</span>
              <span className="cycle-stat-label">
                clôture {DAY_NAMES_SHORT[endDate.getDay()].toLowerCase()}.
              </span>
            </div>
            <div className="cycle-stat">
              <span className="cycle-stat-value tabular">{inProgressCount}</span>
              <span className="cycle-stat-label">en cours</span>
            </div>
            <div className="cycle-stat">
              <span className="cycle-stat-value tabular">{availableCount}</span>
              <span className="cycle-stat-label">libres</span>
            </div>
            <div className="cycle-stat">
              <span className="cycle-stat-value">
                {formatDayList(reminderSettings.reminderDays)}
              </span>
              <span className="cycle-stat-label">jours de rappel</span>
            </div>
          </div>
        </div>

        <div className="cycle-progress-card">
          <div className="progress-ring-wrap">
            <svg className="progress-ring-svg" viewBox="0 0 76 76" aria-hidden="true">
              <circle className="progress-ring-track" cx="38" cy="38" r={radius} />
              <circle
                className="progress-ring-fill"
                cx="38"
                cy="38"
                r={radius}
                strokeDasharray={circumference}
                strokeDashoffset={offset}
              />
            </svg>
            <div className="progress-ring-center">
              <span className="progress-ring-num tabular">{completedCount}</span>
              <span className="progress-ring-denom tabular">/ 30</span>
            </div>
          </div>

          {isAdmin ? (
            <button type="button" className="btn-gold" onClick={onOpenCloseRound}>
              {completedCount === 30 ? <CheckCircle2 size={16} /> : <CalendarCheck2 size={16} />}
              <span>{completedCount === 30 ? 'Clôturer (30/30)' : 'Clôturer'}</span>
            </button>
          ) : (
            <div className="banner-guest-note">
              <Lock size={14} />
              <span>Clôture : admin</span>
            </div>
          )}
        </div>
      </div>

      {durationDays > 7 && (
        <div className="long-cycle-bar">
          <div className="long-cycle-meta tabular">
            <span>
              Jour {timeProgress.elapsedDay} sur {durationDays}
            </span>
            <span>
              {reminderSettings.releaseSuggestionDay !== null
                ? `Libération : ${DAY_NAMES_SHORT[reminderSettings.releaseSuggestionDay]}`
                : 'Libération manuelle'}
            </span>
          </div>
          <div className="long-cycle-track">
            <div className="long-cycle-fill" style={{ width: `${timeProgress.pct}%` }} />
          </div>
        </div>
      )}

      <div className="week-strip" role="group" aria-label="Jours de la semaine et règles">
        {slots.map((slot) => {
          const classes = ['day-pill'];
          if (slot.isToday) classes.push('is-today');
          else if (slot.isPast && durationDays <= 7) classes.push('is-past');
          if (!slot.isToday && slot.isReminderDay) classes.push('is-reminder-day');
          if (!slot.isToday && slot.isReleaseSuggestionDay) classes.push('is-friday');
          if (!slot.isToday && slot.isClosingDay) classes.push('is-saturday');

          let roleLabel = '';
          if (slot.isToday) roleLabel = isSimulated ? 'Simulé' : 'Auj.';
          else if (slot.isReleaseSuggestionDay) roleLabel = 'Libérer ?';
          else if (slot.isRemindAllDay) roleLabel = 'Tous';
          else if (slot.isReminderDay) roleLabel = 'Rappel';
          else if (slot.isClosingDay) roleLabel = 'Clôture';

          return (
            <button
              key={slot.dayOfWeek}
              type="button"
              className={classes.join(' ')}
              onClick={() => onSimulateDay(slot.dayOfWeek)}
              title={`Tester la journée de ${slot.fullName}`}
            >
              <span className="day-pill-name">{slot.shortName}</span>
              {durationDays <= 7 && (
                <span className="day-pill-num tabular">{slot.dayNumber}</span>
              )}
              <span className="day-pill-role">{roleLabel || '\u00A0'}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
