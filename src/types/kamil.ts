export interface JuzMeta {
  number: number;
  arabicName: string;
  transliteration: string;
  startRef: string;
  endRef: string;
  pages: string;
}

export interface UserProfile {
  id: string;
  name: string;
  phone: string;
  contactEmail: string;
  remindersMuted: boolean;
  preferredReminderHour: number | null;
  emailOptIn: boolean;
  pushOptIn: boolean;
  createdAt: string;
}

export interface JuzAssignment {
  juzNumber: number;
  userId: string | null;
  assignedAt: string | null;
  completed: boolean;
  completedAt: string | null;
  completedByUserId: string | null;
  note: string;
  /** Release-day availability response: true = confirmed to finish, null = pending */
  fridayConfirmed: boolean | null;
  halfDone: boolean;
  releasedForHelp: boolean;
  releasedByName: string | null;
}

export interface ReminderSettings {
  enabled: boolean;
  /** Days of week (0=Dim .. 6=Sam) that trigger reminders for pending readers */
  reminderDays: number[];
  /** Subset of reminder days that notify ALL participants (e.g., Monday & Wednesday) */
  remindAllDays: number[];
  /** Day of week (0=Dim .. 6=Sam) asking pending readers to confirm or release their juz, or null */
  releaseSuggestionDay: number | null;
  /** Legacy compatibility flags kept synchronized */
  wednesdayEnabled: boolean;
  thursdayEnabled: boolean;
  fridayDeadlineEnabled: boolean;
  reminderHour: number;
  emailRemindersEnabled: boolean;
  pushRemindersEnabled: boolean;
  browserNotifications: boolean;
  autoReleaseEnabled: boolean;
  autoReleaseHour: number;
  maxJuzPerUser: number | null;
}

export interface CommunityRulesPayload {
  name: string;
  description: string;
  durationDays: number;
  startDayOfWeek: number;
  reminderDays: number[];
  remindAllDays: number[];
  releaseSuggestionDay: number | null;
  reminderHour: number;
  emailRemindersEnabled: boolean;
  pushRemindersEnabled: boolean;
}

export interface CronRunEntry {
  id: string;
  communityId: string;
  weekId: string;
  runDate: string;
  mode: string;
  inAppSent: number;
  pushSent: number;
  whatsappSent: number;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  communityId: string;
  userId: string;
  type: 'reminder' | 'release_suggestion' | 'juz_available' | 'round_closed' | 'system';
  title: string;
  body: string;
  juzNumber: number | null;
  readAt: string | null;
  createdAt: string;
}

export interface ReminderLogEntry {
  id: string;
  weekId: string;
  userId: string;
  userName: string;
  juzNumbers: number[];
  sentAt: string;
  channel: 'whatsapp' | 'clipboard' | 'browser' | 'manual' | 'release' | 'security';
  stage: 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'general';
  detail?: string;
}

export interface ArchivedJuzSummary {
  juzNumber: number;
  userName: string | null;
  completed: boolean;
}

export interface ArchivedRound {
  id: string;
  roundNumber: number;
  weekId: string;
  startDate: string;
  endDate: string;
  closedAt: string;
  completedCount: number;
  assignedCount: number;
  participantsCount: number;
  readersSummary: {
    name: string;
    juzNumbers: number[];
    completedCount: number;
  }[];
  assignmentsSnapshot: ArchivedJuzSummary[];
}

export interface Community {
  id: string;
  name: string;
  description: string;
  code: string;
  createdByUserId: string | null;
  adminUserIds: string[];
  memberUserIds: string[];
  mutedMemberUserIds: string[];
  createdAt: string;
  roundNumber: number;
  /** Start date YYYY-MM-DD of current cycle */
  currentWeekId: string;
  /** Duration in days (7, 14, 30, 60, or custom 3..180) */
  durationDays: number;
  /** Start day of week (0=Dim .. 6=Sam) */
  startDayOfWeek: number;
  simulatedDayOffset: number | null; // 0 = Dim ... 6 = Sam, null = réel
  assignments: JuzAssignment[];
  reminderSettings: ReminderSettings;
  reminderLogs: ReminderLogEntry[];
  history: ArchivedRound[];
}

export interface AppState {
  version: 2;
  currentUserId: string | null;
  activeCommunityId: string | null;
  users: UserProfile[];
  communities: Community[];
}

export type CommunityRole = 'admin' | 'guest';

export type ActiveTab = 'board' | 'participants' | 'reminders' | 'history';

export type JuzFilter = 'all' | 'available' | 'in_progress' | 'completed' | 'mine';

export type NextRoundStrategy = 'reset' | 'keep' | 'rotate';

export type ReminderStage = 'remind_all' | 'pending' | 'release_suggestion' | 'closing' | 'none';

export interface ReminderCandidate {
  user: UserProfile;
  pendingJuz: number[];
  completedJuz: number[];
  unconfirmedReleaseJuz: number[];
  confirmedReleaseJuz: number[];
  alreadyRemindedThisWeek: boolean;
  lastRemindedAt: string | null;
  whatsappMessage: string;
}
