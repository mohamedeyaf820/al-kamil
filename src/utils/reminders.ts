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
  const juzLines = pendingJuz
    .map((n) => `• Juz ${n} : https://mushafplus.com/lire/?juz=${n}`)
    .join('\n');

  if (stage === 'release_suggestion') {
    return [
      `Salam ${userName},`,
      ``,
      `Petit point pour *${communityName}* — la clôture approche (*${endLabel}*).`,
      ``,
      `Est-ce que tu pourras terminer ${juzText} d'ici là ?`,
      pendingJuz.length > 0 ? `\n${juzLines}` : '',
      ``,
      `Si tu ne peux pas, tu peux libérer ton juz sur Al-Kamil pour le proposer à d'autres lecteurs :`,
      `https://al-kamil-mocha.vercel.app`,
    ]
      .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
      .join('\n');
  }

  if (stage === 'remind_all') {
    return [
      `Salam ${userName},`,
      ``,
      `Rappel collectif pour *${communityName}*.`,
      `Clôture prévue : *${endLabel}*.`,
      ``,
      `Il te reste ${juzText} à valider :`,
      juzLines,
      ``,
      `Qu'Allah facilite ta lecture.`,
      `Coche dès que c'est terminé : https://al-kamil-mocha.vercel.app`,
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
    `Coche dès que c'est terminé afin de ne plus recevoir de rappel :`,
    `https://al-kamil-mocha.vercel.app`,
  ].join('\n');
}

export function buildGroupReminderMessage(
  candidates: ReminderCandidate[],
  communityName: string,
  startDateId: string,
  durationDays: number,
  stage: ReminderStage,
  releasedJuz: number[],
  availableCount: number
): string {
  const endDate = getCycleEndDate(startDateId, durationDays);
  const endLabel = `${DAY_NAMES_FULL[endDate.getDay()].toLowerCase()} ${formatShortDate(endDate)}`;

  if (candidates.length === 0 && releasedJuz.length === 0) {
    if (availableCount === 0) {
      return `Alhamdulillah ! Pour ${communityName}, les 30 juz sont tous validés pour ce cycle. Clôture prévue ${endLabel}.`;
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
  closingDayOfWeek: number,
  settings: ReminderSettings
): ReminderStage {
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
  if (activeDayOfWeek === closingDayOfWeek) {
    return 'closing';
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
  activeDayOfWeek: number
): ReminderEvaluation {
  const endDate = getCycleEndDate(startDateId, durationDays);
  const closingDayIndex = endDate.getDay();
  const closingDayName = DAY_NAMES_FULL[closingDayIndex];
  const closingDateLabel = `${closingDayName.toLowerCase()} ${formatShortDate(endDate)}`;

  const stage = getActiveStage(activeDayOfWeek, closingDayIndex, settings);
  const isReminderDay = stage !== 'none';
  const isReleaseSuggestionDay = stage === 'release_suggestion';
  const isClosingDay = activeDayOfWeek === closingDayIndex;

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

    if (user.remindersMuted) {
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
    availableCount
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

  if (!settings.enabled) {
    headline = 'Rappels désactivés pour ce Khatm';
    description = "L'admin peut réactiver les rappels personnalisés ci-dessous.";
  } else if (candidates.length === 0 && releasedForHelpJuz.length === 0) {
    headline = 'Aucun rappel en attente';
    description = 'Tous les lecteurs ayant pris un juz ont validé leur lecture.';
  } else if (stage === 'release_suggestion') {
    headline = `Suggestion de libération (${DAY_NAMES_FULL[activeDayOfWeek]})`;
    description = `${candidates.length} lecteur${
      candidates.length > 1 ? 's doivent' : ' doit'
    } confirmer avant ${closingDateLabel}, ou libérer ${
      totalPendingJuz > 1 ? 'leurs juz' : 'leur juz'
    } pour les proposer à d'autres.`;
  } else if (stage === 'remind_all') {
    headline = `Rappel collectif (${DAY_NAMES_FULL[activeDayOfWeek]})`;
    description = `Message envoyé à tous les participants de ${communityName} (${candidates.length} encore en cours avant ${closingDateLabel}).`;
  } else if (stage === 'pending') {
    headline = `Rappel non validés (${DAY_NAMES_FULL[activeDayOfWeek]})`;
    description = `${candidates.length} lecteur${candidates.length > 1 ? 's à relancer' : ' à relancer'} (${totalPendingJuz} juz restants). ${exemptUsers.length} lecteur${exemptUsers.length > 1 ? 's ont' : ' a'} déjà validé.`;
  } else if (stage === 'closing') {
    headline = `Clôture aujourd'hui (${closingDateLabel})`;
    description = `${totalPendingJuz} juz encore non validé${totalPendingJuz > 1 ? 's' : ''} avant la fermeture de ce cycle.`;
  } else {
    headline = `Règles du Khatm : ${formatDayList(allRuleDays)}`;
    description = `${candidates.length} lecteur${candidates.length > 1 ? 's' : ''} en cours. Clôture prévue ${closingDateLabel}.`;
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
