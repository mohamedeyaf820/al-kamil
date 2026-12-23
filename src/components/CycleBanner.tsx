import { CalendarCheck2, Copy } from 'lucide-react';
import type { JuzAssignment, ReminderSettings } from '../types/kamil';
import {
  formatCycleRange,
  formatDurationLabel,
  getCountdownToEnd,
  getCycleEndDayName,
  getCycleProgressPct,
  getWeeklyStripSlots,
} from '../utils/cycle';
import { JuzArcade } from './JuzArcade';

interface CycleBannerProps {
  communityName: string;
  communityCode: string;
  roundNumber: number;
  startDateId: string;
  durationDays: number;
  reminderSettings: ReminderSettings;
  now: Date;
  isAdmin: boolean;
  assignments: JuzAssignment[];
  currentUserId: string;
  onSelectJuz: (juzNumber: number) => void;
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
  now,
  isAdmin,
  assignments,
  currentUserId,
  onSelectJuz,
  onOpenCloseRound,
  onCopyCode,
}: CycleBannerProps) {
  const slots = getWeeklyStripSlots(
    startDateId,
    durationDays,
    reminderSettings.enabled ? reminderSettings.reminderDays : [],
    reminderSettings.enabled ? reminderSettings.remindAllDays : [],
    reminderSettings.enabled ? reminderSettings.releaseSuggestionDay : null,
    now
  );
  const countdown = getCountdownToEnd(startDateId, durationDays, now);
  const { elapsedDay } = getCycleProgressPct(startDateId, durationDays, now);
  const readCount = assignments.filter((a) => a.completed).length;
  const takenCount = assignments.filter((a) => a.userId && !a.completed).length;
  const freeCount = assignments.filter((a) => !a.userId).length;
  const plural = (n: number) => (n > 1 ? 's' : '');

  return (
    <section className="cycle-banner" aria-label="Cycle du Khatm">
      <div className="cycle-top">
        <div>
          <div className="cycle-title-row">
            <h1 className="cycle-heading">{communityName}</h1>
            <button
              type="button"
              className="banner-code-btn tabular"
              onClick={onCopyCode}
              aria-label={`Copier le code d’invitation ${communityCode}`}
            >
              <span>{communityCode}</span>
              <Copy size={12} />
            </button>
          </div>
          <p className="cycle-subtitle">
            Tour {roundNumber}, {formatCycleRange(startDateId, durationDays)} ({formatDurationLabel(durationDays)}).{' '}
            {countdown.isExpired ? (
              <strong>Clôture atteinte</strong>
            ) : (
              <>
                Clôture {getCycleEndDayName(startDateId, durationDays).toLowerCase()}, dans{' '}
                <strong className="tabular">{countdown.label}</strong>
              </>
            )}
          </p>
        </div>

        {isAdmin && (
          <button type="button" className="btn-gold" onClick={onOpenCloseRound}>
            <CalendarCheck2 size={16} />
            <span>Clôturer</span>
          </button>
        )}
      </div>

      <JuzArcade assignments={assignments} currentUserId={currentUserId} onSelectJuz={onSelectJuz} />

      <ul className="arcade-legend tabular">
        <li>
          <span className="arch is-read" aria-hidden="true" />
          <strong>{readCount}</strong> validé{plural(readCount)}
        </li>
        <li>
          <span className="arch is-taken" aria-hidden="true" />
          <strong>{takenCount}</strong> en cours
        </li>
        <li>
          <span className="arch is-free" aria-hidden="true" />
          <strong>{freeCount}</strong> libre{plural(freeCount)}
        </li>
        {assignments.some((a) => a.userId === currentUserId) && (
          <li>
            <span className="arch is-taken is-mine" aria-hidden="true" />à moi
          </li>
        )}
      </ul>

      <ol className="week-strip" aria-label="Rappels de la semaine">
        {slots.map((slot) => {
          const role = slot.isOutside
            ? ''
            : slot.isClosingDay
            ? 'Clôture'
            : slot.isReleaseSuggestionDay
            ? 'Point'
            : slot.isRemindAllDay
            ? 'Tous'
            : slot.isReminderDay
            ? 'Rappel'
            : '';
          const state = slot.isToday
            ? 'is-today'
            : slot.isPast || slot.isOutside
            ? 'is-off'
            : role
            ? 'has-role'
            : '';
          return (
            <li
              key={slot.dayOfWeek}
              className={`day-pill ${state}`}
              aria-current={slot.isToday ? 'date' : undefined}
            >
              <span className="day-pill-name tabular">
                {slot.shortName} {slot.dayNumber}
              </span>
              <span className="day-pill-role">{role || (slot.isToday ? 'Auj.' : '\u00A0')}</span>
            </li>
          );
        })}
      </ol>
      {durationDays > 7 && !countdown.isExpired && (
        <p className="cycle-day-note tabular">
          Jour {elapsedDay} sur {durationDays}
        </p>
      )}
    </section>
  );
}
