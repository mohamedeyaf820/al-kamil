import { describe, expect, it } from 'vitest';
import type { JuzAssignment, ReminderSettings, UserProfile } from '../src/types/kamil';
import { buildClosingSummary } from '../src/utils/closingSummary';
import {
  formatCycleRange, formatJuzList, getCountdownToEnd, getCurrentWeekStart, getCycleProgressPct,
  getEffectiveNow, getWeeklyStripSlots, toDateId,
} from '../src/utils/cycle';
import * as perm from '../src/utils/permissions';
import { isValidE164, normalizePhone, phoneToAuthEmail, splitDialCode } from '../src/utils/phone';
import { buildWhatsAppUrl, evaluateReminders, getActiveStage } from '../src/utils/reminders';

const START = '2026-12-20'; // dimanche
const user = (id: string, extra: Partial<UserProfile> = {}): UserProfile => ({
  id, name: id, phone: '', contactEmail: '', remindersMuted: false, preferredReminderHour: null,
  emailOptIn: true, pushOptIn: true, createdAt: '2026-01-01', ...extra,
});
const juz = (n: number, extra: Partial<JuzAssignment> = {}): JuzAssignment => ({
  juzNumber: n, userId: null, assignedAt: null, completed: false, completedAt: null, completedByUserId: null,
  note: '', fridayConfirmed: null, halfDone: false, releasedForHelp: false, releasedByName: null, ...extra,
});
const board = (make: (n: number) => Partial<JuzAssignment>) => Array.from({ length: 30 }, (_, i) => juz(i + 1, make(i + 1)));
const settings: ReminderSettings = {
  enabled: true, reminderDays: [3, 4], remindAllDays: [1], releaseSuggestionDay: 5, wednesdayEnabled: true,
  thursdayEnabled: true, fridayDeadlineEnabled: true, reminderHour: 9, emailRemindersEnabled: false,
  pushRemindersEnabled: true, browserNotifications: false, autoReleaseEnabled: false, autoReleaseHour: 20, maxJuzPerUser: null,
};
const evaluate = (users: UserProfile[], assignments: JuzAssignment[], now = new Date(2026, 11, 23, 10), s = settings) =>
  evaluateReminders('Test', users, assignments, [], s, START, 7, now.getDay(), now, []);

describe('cycle', () => {
  const slots = (duration: number, now: Date) => getWeeklyStripSlots(START, duration, [3], [], 5, now);

  it('marque aujourd’hui, le passé et la clôture par date', () => {
    const s = slots(7, new Date(2026, 11, 23, 10));
    expect(s.map((x) => x.dayNumber)).toEqual([20, 21, 22, 23, 24, 25, 26]);
    expect(s.filter((x) => x.isToday).map((x) => x.dayNumber)).toEqual([23]);
    expect(s.filter((x) => x.isPast).map((x) => x.dayNumber)).toEqual([20, 21, 22]);
    expect(s.filter((x) => x.isClosingDay).map((x) => x.dayNumber)).toEqual([26]);
  });

  it('n’affiche aucun « aujourd’hui » une fois le cycle dépassé', () => {
    const s = slots(7, new Date(2026, 11, 30, 10)); // mercredi suivant
    expect(s.some((x) => x.isToday)).toBe(false);
    expect(s.every((x) => x.isPast)).toBe(true);
  });

  it('signale les jours après la clôture d’un cycle court', () => {
    expect(slots(3, new Date(2026, 11, 20, 10)).filter((x) => x.isOutside).map((x) => x.dayNumber)).toEqual([23, 24, 25, 26]);
  });

  it('compte les jours calendaires malgré le changement d’heure', () => {
    // Le fuseau des tests est Europe/Paris : le 29 mars 2026 ne dure que 23 h.
    const now = new Date(2026, 3, 5, 0, 30);
    expect(toDateId(getCurrentWeekStart('2026-03-22', 30, now))).toBe('2026-04-05');
    expect(getCycleProgressPct('2026-03-22', 30, now).elapsedDay).toBe(15);
  });

  it('simule un jour dans la semaine en cours', () => {
    expect(toDateId(getEffectiveNow(START, 5, new Date(2026, 11, 23), 7))).toBe('2026-12-25');
    expect(getEffectiveNow(START, null, new Date(5)).getTime()).toBe(5);
  });

  it('formate plages, listes et compte à rebours', () => {
    expect(formatCycleRange(START, 7)).toBe('Dim. 20 au Sam. 26 décembre');
    expect(formatJuzList([3, 1, 2])).toBe('les juz 1, 2 et 3');
    expect(formatJuzList([])).toBe('');
    expect(getCountdownToEnd(START, 7, new Date(2026, 11, 27)).isExpired).toBe(true);
    expect(getCountdownToEnd(START, 7, new Date(2026, 11, 26, 23, 30)).label).toBe('29 min');
  });
});

describe('rappels', () => {
  it('la clôture prime, puis libération, collectif, individuel', () => {
    expect(getActiveStage(5, true, settings)).toBe('closing');
    expect(getActiveStage(5, false, settings)).toBe('release_suggestion');
    expect(getActiveStage(1, false, settings)).toBe('remind_all');
    expect(getActiveStage(3, false, settings)).toBe('pending');
    expect(getActiveStage(2, false, settings)).toBe('none');
    expect(getActiveStage(3, false, { ...settings, enabled: false })).toBe('none');
  });

  it('n’annonce pas 30/30 quand un lecteur en pause n’a pas fini', () => {
    const e = evaluate(
      [user('awa'), user('muet', { remindersMuted: true })],
      board((n) => (n === 30 ? { userId: 'muet' } : { userId: 'awa', completed: true }))
    );
    expect(e.candidates).toHaveLength(0);
    expect(e.groupMessage).not.toMatch(/tous validés/);
    expect(e.description).not.toMatch(/ont validé leur lecture/);
  });

  it('n’annonce pas 30/30 quand le juz d’un ancien membre reste à lire', () => {
    const e = evaluate([user('awa')], board((n) => (n === 30 ? { userId: 'parti' } : { userId: 'awa', completed: true })));
    expect(e.groupMessage).not.toMatch(/tous validés/);
  });

  it('annonce 30/30 quand tout est validé', () => {
    expect(evaluate([user('awa')], board(() => ({ userId: 'awa', completed: true }))).groupMessage).toMatch(/30 juz sont tous validés/);
  });

  it('retire les lecteurs qui ont fini et ne double pas la ponctuation', () => {
    const e = evaluate([user('awa'), user('ibou')], board((n) => (n === 1 ? { userId: 'awa', completed: true } : n < 4 ? { userId: 'ibou' } : {})));
    expect(e.candidates.map((c) => c.user.id)).toEqual(['ibou']);
    expect(e.exemptUsers.map((c) => c.user.id)).toEqual(['awa']);
    for (const text of [e.description, e.groupMessage, e.candidates[0].whatsappMessage]) expect(text).not.toMatch(/\.\./);
  });

  it('construit le lien WhatsApp', () => {
    expect(buildWhatsAppUrl('+221 77 000 00 01', 'a b')).toBe('https://wa.me/221770000001?text=a%20b');
  });
});

describe('bilan de clôture', () => {
  it('garde les lignes vides et les juz restants', () => {
    const s = buildClosingSummary('Test', 2, START, 7, board((n) => (n < 30 ? { userId: 'awa', completed: true } : {})), new Map([['awa', user('awa')]]));
    expect(s.pendingNumbers).toEqual([30]);
    expect(s.whatsappText).toMatch(/Juz restants : 30\.\nMerci à : awa \(29\)\.\n\n/);
    expect(s.whatsappText).toMatch(/\n\nOuvrir Al-Kamil/);
  });
});

describe('permissions', () => {
  const mine = juz(1, { userId: 'moi' });
  const done = juz(1, { userId: 'moi', completed: true });
  it('seul le lecteur ou un admin valide', () => {
    expect(perm.canValidateJuz(mine, 'moi', false)).toBe(true);
    expect(perm.canValidateJuz(mine, 'autre', false)).toBe(false);
    expect(perm.canValidateJuz(mine, 'autre', true)).toBe(true);
    expect(perm.canValidateJuz(juz(1), 'moi', true)).toBe(false);
  });
  it('un juz validé est protégé', () => {
    expect(perm.canUncheckJuzDirect(done, 'moi')).toBe(true);
    expect(perm.canUncheckJuzDirect(done, 'admin')).toBe(false);
    expect(perm.canAdminUndoValidation(done, 'admin', true)).toBe(true);
    expect(perm.canReleaseJuz(done, 'admin', true)).toBe(false);
    expect(perm.canReassignJuz(done, true)).toBe(false);
  });
});

describe('téléphone', () => {
  it('normalise les formats courants', () => {
    expect(normalizePhone('+221', '77 123 45 67')).toBe('+221771234567');
    expect(normalizePhone('+33', '06 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhone('+225', '07 12 34 56 78')).toBe('+2250712345678');
    expect(normalizePhone('+221', '0033612345678')).toBe('+33612345678');
    expect(normalizePhone('+221', '+33 6 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhone('+221', '  ')).toBe('');
  });
  it('ne double pas l’indicatif tapé sans le +', () => {
    expect(normalizePhone('+221', '221771234567')).toBe('+221771234567');
  });
  it('valide, découpe et convertit', () => {
    expect(isValidE164('+221771234567')).toBe(true);
    expect(isValidE164('771234567')).toBe(false);
    expect(splitDialCode('+221771234567')).toEqual({ dialCode: '+221', local: '771234567' });
    expect(phoneToAuthEmail('+221771234567')).toBe('p221771234567@phone.alkamil.app');
  });
});
