import type {
  JuzAssignment,
  ReminderCandidate,
  ReminderLogEntry,
  ReminderSettings,
  ReminderStage,
  UserProfile,
} from '../types/kamil';
import {
  DAY_NAMES_FULL,
  formatDayList,
  formatJuzList,
  formatShortDate,
  getCycleEndDate,
  toDateId,
} from './cycle';

export interface ReminderEvaluation {
  activeDayIndex: number;
  activeDayName: string;
  closingDayName: string;
  closingDateLabel: string;
  stage: ReminderStage;
  isReminderDay: boolean;
  isReleaseSuggestionDay: boolean;
  isClosingDay: boolean;
  headline: string;
  description: string;
  candidates: ReminderCandidate[];
  mutedUsers: { user: UserProfile; pendingJuz: number[] }[];
  exemptUsers: { user: UserProfile; completedJuz: number[] }[];
  releasedForHelpJuz: JuzAssignment[];
  helperVolunteers: UserProfile[];
  totalPendingJuz: number;
  groupMessage: string;
  helpOfferMessage: string;
}

export function buildPersonalReminderMessage(
  userName: string,
  pendingJuz: number[],
  communityName: string,
  startDateId: string,
  durationDays: number,
  stage: ReminderStage
): string {
  const endDate = getCycleEndDate(startDateId, durationDays);
  const endLabel = `${DAY_NAMES_FULL[endDate.getDay()].toLowerCase()} ${formatShortDate(endDate)}`;
  const juzText = formatJuzList(pendingJuz);
  const juzLines = pendingJuz.map((n) => `• Juz ${n}`).join('\n');

  if (stage === 'release_suggestion') {
    return [
      `Salam ${userName},`,
      ``,
      `Petit point pour *${communityName}* — clôture *${endLabel}*.`,
      ``,
      `Est-ce que tu pourras terminer ${juzText} d'ici là ?`,
      pendingJuz.length > 0 ? juzLines : '',
      ``,
      `Si tu ne peux pas, libère ton juz dans l'application pour le proposer aux autres.`,
    ]
      .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
      .join('\n');
  }

  if (stage === 'remind_all') {
    return [
      `Salam ${userName},`,
      ``,
      `Rappel collectif pour *${communityName}* (clôture *${endLabel}*).`,
      ``,
      `Il te reste :`,
      juzLines,
      ``,
      `Coche dès que c'est terminé afin de ne plus recevoir de rappel.`,
    ].join('\n');
  }

  return [
    `Salam ${userName},`,
    ``,
    `Rappel de lecture pour *${communityName}*.`,
    ``,
    `Il te reste ${juzText} à lire avant la clôture (*${endLabel}*) :`,
    juzLines,
    ``,
    `Coche dès que c'est terminé afin de ne plus recevoir de rappel.`,
  ].join('\n');
}

export function buildGroupReminderMessage(
  candidates: ReminderCandidate[],
  communityName: string,
  startDateId: string,
  durationDays: number,
  stage: ReminderStage,
  releasedJuz: number[],
  availableCount: number,
  unfinishedCount: number
): string {
  const endDate = getCycleEndDate(startDateId, durationDays);
  const endLabel = `${DAY_NAMES_FULL[endDate.getDay()].toLowerCase()} ${formatShortDate(endDate)}`;

  if (candidates.length === 0 && releasedJuz.length === 0) {
    if (unfinishedCount === 0) {
      return `Alhamdulillah ! Pour ${communityName}, les 30 juz sont tous validés pour ce cycle. Clôture prévue ${endLabel}.`;
    }
    if (availableCount === 0) {
      return `Salam à tous. Les 30 juz de ${communityName} sont attribués, ${unfinishedCount} rest${unfinishedCount > 1 ? 'ent' : 'e'} à valider avant ${endLabel}.`;
    }
    return `Salam à tous. Aucun rappel en attente pour les juz attribués dans ${communityName}. Il reste ${availableCount} juz libre${availableCount > 1 ? 's' : ''} avant ${endLabel}.`;
  }

  const intro =
    stage === 'release_suggestion'
      ? `Salam à tous, point avant la clôture (${endLabel}) pour ${communityName} :`
      : stage === 'remind_all'
      ? `Salam à tous, rappel collectif pour ${communityName} (clôture ${endLabel}) :`
      : `Salam à tous, rappel de lecture pour ${communityName} (clôture ${endLabel}) :`;

  const parts: string[] = [intro];

  if (candidates.length > 0) {
    const lines = candidates.map((c) => {
      const label = c.pendingJuz.map((n) => `Juz ${n}`).join(', ');
      return `- ${c.user.name} : ${label}`;
    });
    parts.push(lines.join('\n'));
    parts.push(
      stage === 'release_suggestion'
        ? `Merci de confirmer si vous pourrez terminer avant ${endLabel}, ou de libérer votre juz pour le proposer à d'autres.`
        : `Pensez à cocher votre juz dès qu'il est lu (les lecteurs ayant déjà validé sont retirés automatiquement).`
    );
  }

  if (releasedJuz.length > 0) {
    parts.push(
      `Entraide : ${formatJuzList(releasedJuz)} ${releasedJuz.length > 1 ? 'ont été libérés et sont disponibles' : 'a été libéré et est disponible'} pour compléter le Khatm.`
    );
  }

  return parts.join('\n\n');
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const cleanPhone = phone.replace(/[^\d+]/g, '').replace(/^\+/, '');
  const encoded = encodeURIComponent(message);
  return cleanPhone.length >= 6
    ? `https://wa.me/${cleanPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function getActiveStage(
  activeDayOfWeek: number,
  isClosingReached: boolean,
  settings: ReminderSettings
): ReminderStage {
  // La clôture dépend de la date (et non du jour de semaine) et prime sur les rappels.
  if (isClosingReached) return 'closing';
  if (!settings.enabled) return 'none';
  if (settings.releaseSuggestionDay !== null && activeDayOfWeek === settings.releaseSuggestionDay) {
    return 'release_suggestion';
  }
  if (settings.remindAllDays.includes(activeDayOfWeek)) {
    return 'remind_all';
  }
  if (settings.reminderDays.includes(activeDayOfWeek)) {
    return 'pending';
  }
  return 'none';
}

export function evaluateReminders(
  communityName: string,
  users: UserProfile[],
  assignments: JuzAssignment[],
  logs: ReminderLogEntry[],
  settings: ReminderSettings,
  startDateId: string,
  durationDays: number,
  activeDayOfWeek: number,
  activeDate: Date,
  mutedUserIds: string[] = []
): ReminderEvaluation {
  const endDate = getCycleEndDate(startDateId, durationDays);
  const closingDayIndex = endDate.getDay();
  const closingDayName = DAY_NAMES_FULL[closingDayIndex];
  const closingDateLabel = `${closingDayName.toLowerCase()} ${formatShortDate(endDate)}`;

  const isClosingDay = toDateId(activeDate) >= toDateId(endDate);
  const stage = getActiveStage(activeDayOfWeek, isClosingDay, settings);
  const isReminderDay = stage !== 'none';
  const isReleaseSuggestionDay = stage === 'release_suggestion';

  const candidates: ReminderCandidate[] = [];
  const mutedUsers: { user: UserProfile; pendingJuz: number[] }[] = [];
  const exemptUsers: { user: UserProfile; completedJuz: number[] }[] = [];
  let totalPendingJuz = 0;

  const sortedUsers = [...users].sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  for (const user of sortedUsers) {
    const userJuz = assignments.filter((a) => a.userId === user.id);
    if (userJuz.length === 0) continue;

    const pending = userJuz
      .filter((a) => !a.completed)
      .sort((a, b) => a.juzNumber - b.juzNumber);
    const completedJuz = userJuz
      .filter((a) => a.completed)
      .map((a) => a.juzNumber)
      .sort((a, b) => a - b);

    if (pending.length === 0) {
      exemptUsers.push({ user, completedJuz });
      continue;
    }

    const pendingJuz = pending.map((a) => a.juzNumber);
    const unconfirmedReleaseJuz = pending
      .filter((a) => a.fridayConfirmed !== true)
      .map((a) => a.juzNumber);
    const confirmedReleaseJuz = pending
      .filter((a) => a.fridayConfirmed === true)
      .map((a) => a.juzNumber);

    totalPendingJuz += pendingJuz.length;

    if (user.remindersMuted || mutedUserIds.includes(user.id)) {
      mutedUsers.push({ user, pendingJuz });
      continue;
    }

    const cycleLogs = logs
      .filter((l) => l.weekId === startDateId && l.userId === user.id)
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt));

    candidates.push({
      user,
      pendingJuz,
      completedJuz,
      unconfirmedReleaseJuz,
      confirmedReleaseJuz,
      alreadyRemindedThisWeek: cycleLogs.length > 0,
      lastRemindedAt: cycleLogs[0]?.sentAt ?? null,
      whatsappMessage: buildPersonalReminderMessage(
        user.name,
        pendingJuz,
        communityName,
        startDateId,
        durationDays,
        stage === 'none' ? 'pending' : stage
      ),
    });
  }

  const releasedForHelpJuz = assignments.filter((a) => !a.userId && a.releasedForHelp);
  const availableCount = assignments.filter((a) => !a.userId).length;
  const helperVolunteers = exemptUsers.map((e) => e.user);

  const groupMessage = buildGroupReminderMessage(
    candidates,
    communityName,
    startDateId,
    durationDays,
    stage,
    releasedForHelpJuz.map((a) => a.juzNumber),
    availableCount,
    assignments.filter((a) => !a.completed).length
  );

  const helpOfferMessage =
    releasedForHelpJuz.length > 0
      ? `Salam, dans ${communityName}, ${formatJuzList(releasedForHelpJuz.map((a) => a.juzNumber))} ${
          releasedForHelpJuz.length > 1 ? 'ont été libérés' : 'a été libéré'
        } avant la clôture (${closingDateLabel}). Si vous avez déjà fini, vous pouvez les reprendre pour aider le groupe.`
      : '';

  const allRuleDays = Array.from(
    new Set([
      ...settings.reminderDays,
      ...settings.remindAllDays,
      ...(settings.releaseSuggestionDay !== null ? [settings.releaseSuggestionDay] : []),
    ])
  );

  let headline: string;
  let description: string;

  if (!settings.enabled && stage !== 'closing') {
    headline = 'Rappels désactivés pour ce Khatm';
    description = "L'admin peut les réactiver dans les règles de rappel.";
  } else if (candidates.length === 0 && releasedForHelpJuz.length === 0) {
    headline = 'Aucun rappel en attente';
    const stillReading = assignments.filter((a) => a.userId && !a.completed).length;
    description =
      stillReading === 0
        ? 'Tous les lecteurs ayant pris un juz ont validé leur lecture.'
        : `${stillReading} juz encore en lecture, sans personne à relancer (rappels en pause ou ancien membre).`;
  } else if (stage === 'release_suggestion') {
    headline = `Jour du point avant clôture (${DAY_NAMES_FULL[activeDayOfWeek].toLowerCase()})`;
    description = `${candidates.length} lecteur${
      candidates.length > 1 ? 's doivent' : ' doit'
    } confirmer avant ${closingDateLabel}, ou libérer ${
      totalPendingJuz > 1 ? 'leurs juz' : 'leur juz'
    } pour les proposer à d'autres.`;
  } else if (stage === 'remind_all') {
    headline = `Rappel à tous (${DAY_NAMES_FULL[activeDayOfWeek].toLowerCase()})`;
    description = `Tous les membres de ${communityName} sont prévenus aujourd’hui (${candidates.length} encore en cours, clôture ${closingDateLabel}).`;
  } else if (stage === 'pending') {
    headline = `Jour de rappel (${DAY_NAMES_FULL[activeDayOfWeek].toLowerCase()})`;
    description = `${candidates.length} lecteur${candidates.length > 1 ? 's à relancer' : ' à relancer'} (${totalPendingJuz} juz restants). ${exemptUsers.length} lecteur${exemptUsers.length > 1 ? 's ont' : ' a'} déjà validé.`;
  } else if (stage === 'closing') {
    headline = `Clôture atteinte (${closingDateLabel})`;
    description = `${totalPendingJuz} juz encore non validé${totalPendingJuz > 1 ? 's' : ''} avant la fermeture de ce cycle.`;
  } else {
    headline = `Pas de rappel aujourd’hui`;
    description = `${candidates.length} lecteur${candidates.length > 1 ? 's' : ''} en cours (clôture ${closingDateLabel}). Jours de rappel : ${formatDayList(allRuleDays)}.`;
  }

  return {
    activeDayIndex: activeDayOfWeek,
    activeDayName: DAY_NAMES_FULL[activeDayOfWeek],
    closingDayName,
    closingDateLabel,
    stage,
    isReminderDay,
    isReleaseSuggestionDay,
    isClosingDay,
    headline,
    description,
    candidates,
    mutedUsers,
    exemptUsers,
    releasedForHelpJuz,
    helperVolunteers,
    totalPendingJuz,
    groupMessage,
    helpOfferMessage,
  };
}
