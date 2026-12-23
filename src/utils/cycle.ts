export const DAY_NAMES_FULL = [
  'Dimanche',
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
] as const;

export const DAY_NAMES_SHORT = [
  'Dim',
  'Lun',
  'Mar',
  'Mer',
  'Jeu',
  'Ven',
  'Sam',
] as const;

export const DURATION_PRESETS = [
  { days: 7, label: '1 semaine', short: '7 j' },
  { days: 14, label: '2 semaines', short: '14 j' },
  { days: 30, label: '1 mois', short: '30 j' },
  { days: 60, label: '2 mois', short: '60 j' },
] as const;

export function toDateId(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function fromDateId(dateId: string): Date {
  const [y, m, d] = dateId.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function getCycleEndDate(startDateId: string, durationDays = 7): Date {
  const end = addDays(fromDateId(startDateId), Math.max(1, durationDays) - 1);
  end.setHours(23, 59, 59, 999);
  return end;
}

export function getCycleEndDayName(startDateId: string, durationDays = 7): string {
  const end = getCycleEndDate(startDateId, durationDays);
  return DAY_NAMES_FULL[end.getDay()];
}

export function formatDurationLabel(durationDays: number): string {
  if (durationDays === 7) return '1 semaine';
  if (durationDays === 14) return '2 semaines';
  if (durationDays === 21) return '3 semaines';
  if (durationDays >= 28 && durationDays <= 31) return '1 mois';
  if (durationDays >= 58 && durationDays <= 62) return '2 mois';
  return `${durationDays} jours`;
}

/** Nombre de jours calendaires entre deux dates, insensible aux changements d'heure. */
function daysBetween(start: Date, end: Date): number {
  const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((utc(end) - utc(start)) / 86400000);
}

/** Début de la semaine du cycle qui contient `now` (utile pour les cycles de 2 semaines et plus). */
export function getCurrentWeekStart(startDateId: string, durationDays: number, now: Date): Date {
  const start = fromDateId(startDateId);
  const elapsed = daysBetween(start, now);
  const clamped = Math.max(0, Math.min(Math.max(1, durationDays) - 1, elapsed));
  return addDays(start, Math.floor(clamped / 7) * 7);
}

export function getEffectiveNow(
  startDateId: string,
  simulatedDayOfWeek: number | null,
  realNow: Date = new Date(),
  durationDays = 7
): Date {
  if (simulatedDayOfWeek === null) return realNow;
  // Occurrence du jour simulé dans la semaine de cycle en cours
  const start = getCurrentWeekStart(startDateId, durationDays, realNow);
  const diff = (simulatedDayOfWeek - start.getDay() + 7) % 7;
  const base = addDays(start, diff);
  base.setHours(10, 30, 0, 0);
  return base;
}

export interface CycleDaySlot {
  dayOfWeek: number;
  shortName: string;
  fullName: string;
  date: Date;
  dayNumber: number;
  isPast: boolean;
  isToday: boolean;
  isReminderDay: boolean;
  isRemindAllDay: boolean;
  isReleaseSuggestionDay: boolean;
  isClosingDay: boolean;
  /** Jour affiché dans la semaine mais situé après la clôture. */
  isOutside: boolean;
}

export function getWeeklyStripSlots(
  startDateId: string,
  durationDays: number,
  reminderDays: number[],
  remindAllDays: number[],
  releaseSuggestionDay: number | null,
  now: Date = new Date()
): CycleDaySlot[] {
  const start = getCurrentWeekStart(startDateId, durationDays, now);
  const closingDateId = toDateId(getCycleEndDate(startDateId, durationDays));
  const todayId = toDateId(now);

  return Array.from({ length: 7 }, (_, offset) => {
    const date = addDays(start, offset);
    const dow = date.getDay();
    const dateId = toDateId(date);
    return {
      dayOfWeek: dow,
      shortName: DAY_NAMES_SHORT[dow],
      fullName: DAY_NAMES_FULL[dow],
      date,
      dayNumber: date.getDate(),
      isPast: dateId < todayId,
      isToday: dateId === todayId,
      isReminderDay: reminderDays.includes(dow),
      isRemindAllDay: remindAllDays.includes(dow),
      isReleaseSuggestionDay: releaseSuggestionDay === dow,
      isClosingDay: dateId === closingDateId,
      isOutside: dateId > closingDateId,
    };
  });
}

export function formatShortDate(date: Date): string {
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function formatTimeStamp(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const hours = String(date.getHours()).padStart(2, '0');
  const mins = String(date.getMinutes()).padStart(2, '0');
  return `${day} à ${hours}h${mins}`;
}

export function formatCycleRange(startDateId: string, durationDays = 7): string {
  const start = fromDateId(startDateId);
  const end = getCycleEndDate(startDateId, durationDays);
  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    return `${DAY_NAMES_SHORT[start.getDay()]}. ${start.getDate()} au ${DAY_NAMES_SHORT[end.getDay()]}. ${end.toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
    })}`;
  }
  return `${formatShortDate(start)} au ${formatShortDate(end)}`;
}

export function formatArchivedRange(startDateId: string, endDateId: string): string {
  const start = fromDateId(startDateId);
  const end = fromDateId(endDateId);
  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    return `${DAY_NAMES_SHORT[start.getDay()]}. ${start.getDate()} au ${DAY_NAMES_SHORT[end.getDay()]}. ${end.toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
    })}`;
  }
  return `${formatShortDate(start)} au ${formatShortDate(end)}`;
}

/** Backwards-compatible alias */
export const formatWeekRange = formatCycleRange;

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  isExpired: boolean;
  label: string;
}

export function getCountdownToEnd(
  startDateId: string,
  durationDays: number,
  now: Date
): CountdownParts {
  const diff = getCycleEndDate(startDateId, durationDays).getTime() - now.getTime();
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, isExpired: true, label: 'Clôture atteinte' };
  }
  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  let label = '';
  if (days > 0) label = `${days} j ${hours} h`;
  else if (hours > 0) label = `${hours} h ${String(minutes).padStart(2, '0')} min`;
  else label = `${minutes} min`;

  return { days, hours, minutes, isExpired: false, label };
}

export function getCycleProgressPct(
  startDateId: string,
  durationDays: number,
  now: Date
): { elapsedDay: number; pct: number } {
  const start = fromDateId(startDateId);
  const diffDays = daysBetween(start, now);
  const elapsedDay = Math.max(1, Math.min(durationDays, diffDays + 1));
  const pct = Math.round((elapsedDay / Math.max(1, durationDays)) * 100);
  return { elapsedDay, pct };
}

export function formatDayList(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 0) return 'Aucun';
  return sorted.map((d) => DAY_NAMES_SHORT[d]).join(', ');
}

export function formatJuzList(numbers: number[]): string {
  const sorted = [...numbers].sort((a, b) => a - b);
  if (sorted.length === 0) return '';
  if (sorted.length === 1) return `le juz ${sorted[0]}`;
  if (sorted.length === 2) return `les juz ${sorted[0]} et ${sorted[1]}`;
  return `les juz ${sorted.slice(0, -1).join(', ')} et ${sorted[sorted.length - 1]}`;
}
