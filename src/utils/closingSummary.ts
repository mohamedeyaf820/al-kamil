import type { JuzAssignment, UserProfile } from '../types/kamil';
import { formatCycleRange, formatDurationLabel } from './cycle';

export interface ClosingSummary {
  completedCount: number;
  pendingNumbers: number[];
  isComplete: boolean;
  activeCount: number;
  thankedReaders: { name: string; count: number }[];
  duaArabic: string;
  duaFrench: string;
  whatsappText: string;
  whatsappShareUrl: string;
}

const CLOSING_DUA_ARABIC =
  'اللَّهُمَّ ارْحَمْنَا بِالْقُرْآنِ وَاجْعَلْهُ لَنَا إِمَامًا وَنُورًا وَهُدًى وَرَحْمَةً';

const CLOSING_DUA_FRENCH =
  'Ô Allah, fais-nous miséricorde par le Coran et fais-en pour nous un guide, une lumière, une guidée et une miséricorde.';

export function buildClosingSummary(
  communityName: string,
  roundNumber: number,
  weekId: string,
  durationDays: number,
  assignments: JuzAssignment[],
  usersById: Map<string, UserProfile>
): ClosingSummary {
  const completedCount = assignments.filter((a) => a.completed).length;
  const pendingNumbers = assignments.filter((a) => !a.completed).map((a) => a.juzNumber);
  const isComplete = completedCount === 30;
  const activeCount = new Set(assignments.map((a) => a.userId).filter(Boolean)).size;

  const counts = new Map<string, { name: string; count: number }>();
  for (const a of assignments) {
    if (!a.completed || !a.userId) continue;
    const name = usersById.get(a.userId)?.name ?? 'Lecteur';
    const prev = counts.get(a.userId);
    counts.set(a.userId, { name, count: (prev?.count ?? 0) + 1 });
  }
  const thankedReaders = [...counts.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr')
  );

  const rangeLabel = formatCycleRange(weekId, durationDays);
  const durationLabel = formatDurationLabel(durationDays);
  const thanksLine =
    thankedReaders.length > 0
      ? thankedReaders.map((r) => `${r.name} (${r.count})`).join(', ')
      : 'tous les membres';

  const whatsappText = isComplete
    ? [
        `Alhamdulillah ! Khatm complet pour ${communityName} (Tour #${roundNumber})`,
        `${rangeLabel} · ${durationLabel}`,
        `30 / 30 juz validés par ${activeCount} lecteur${activeCount > 1 ? 's' : ''}.`,
        `Merci à : ${thanksLine}.`,
        '',
        CLOSING_DUA_ARABIC,
        CLOSING_DUA_FRENCH,
        '',
        `Rejoins le prochain tour : https://al-kamil-mocha.vercel.app`,
      ].join('\n')
    : [
        `Bilan de clôture — ${communityName} (Tour #${roundNumber})`,
        `${rangeLabel} · ${durationLabel}`,
        `${completedCount} / 30 juz validés.`,
        pendingNumbers.length > 0 ? `Juz restants : ${pendingNumbers.join(', ')}.` : '',
        `Merci à : ${thanksLine}.`,
        '',
        CLOSING_DUA_ARABIC,
        '',
        `Ouvrir Al-Kamil : https://al-kamil-mocha.vercel.app`,
      ]
        .filter(Boolean)
        .join('\n');

  return {
    completedCount,
    pendingNumbers,
    isComplete,
    activeCount,
    thankedReaders,
    duaArabic: CLOSING_DUA_ARABIC,
    duaFrench: CLOSING_DUA_FRENCH,
    whatsappText,
    whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(whatsappText)}`,
  };
}
