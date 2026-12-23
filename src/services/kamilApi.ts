import { supabase } from '../lib/supabase';
import type {
  AppNotification,
  ArchivedRound,
  Community,
  CommunityRulesPayload,
  CronRunEntry,
  JuzAssignment,
  NextRoundStrategy,
  ReminderLogEntry,
  ReminderSettings,
  UserProfile,
} from '../types/kamil';
import type { PushSubscriptionPayload } from '../utils/push';

interface DbProfile {
  id: string;
  name: string;
  phone: string;
  contact_email: string;
  reminders_muted: boolean;
  preferred_reminder_hour: number | null;
  email_opt_in: boolean | null;
  push_opt_in: boolean | null;
  created_at: string;
}

interface DbCommunity {
  id: string;
  name: string;
  description: string;
  code: string;
  created_by_user_id: string;
  round_number: number;
  current_week_id: string;
  duration_days: number | null;
  start_day_of_week: number | null;
  reminder_days: number[] | null;
  remind_all_days: number[] | null;
  release_suggestion_day: number | null;
  reminders_enabled: boolean;
  wednesday_enabled: boolean;
  thursday_enabled: boolean;
  friday_deadline_enabled: boolean;
  reminder_hour: number;
  email_reminders_enabled: boolean | null;
  push_reminders_enabled: boolean | null;
  auto_release_enabled: boolean | null;
  auto_release_hour: number | null;
  max_juz_per_user: number | null;
  created_at: string;
}

interface DbMember {
  community_id: string;
  user_id: string;
  role: 'admin' | 'guest';
  reminders_muted: boolean | null;
}

interface DbJuz {
  community_id: string;
  juz_number: number;
  user_id: string | null;
  assigned_at: string | null;
  completed: boolean;
  completed_at: string | null;
  completed_by_user_id: string | null;
  note: string;
  friday_confirmed: boolean | null;
  half_done: boolean | null;
  released_for_help: boolean;
  released_by_name: string | null;
}

interface DbLog {
  id: string;
  community_id: string;
  week_id: string;
  user_id: string;
  user_name: string;
  juz_numbers: number[];
  sent_at: string;
  channel: ReminderLogEntry['channel'];
  stage: ReminderLogEntry['stage'];
  detail: string | null;
}

interface DbNotification {
  id: string;
  community_id: string;
  user_id: string;
  type: AppNotification['type'];
  title: string;
  body: string;
  juz_number: number | null;
  read_at: string | null;
  created_at: string;
}

interface DbArchived {
  id: string;
  community_id: string;
  round_number: number;
  week_id: string;
  start_date: string;
  end_date: string;
  closed_at: string;
  completed_count: number;
  assigned_count: number;
  participants_count: number;
  readers_summary: ArchivedRound['readersSummary'];
  assignments_snapshot: ArchivedRound['assignmentsSnapshot'];
}

/**
 * Une écriture refusée par les règles de sécurité ne renvoie pas d'erreur : elle ne
 * modifie aucune ligne. On demande donc les lignes touchées pour ne pas afficher un faux succès.
 */
async function mustUpdate(
  query: PromiseLike<{ data: unknown[] | null; error: unknown }>
): Promise<void> {
  const { data, error } = await query;
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Modification refusée : tu n’as plus les droits, ou la donnée a changé.');
  }
}

const PAGE_SIZE = 1000;

/** Supabase plafonne chaque réponse à 1000 lignes : on lit page par page. */
async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

export async function fetchWorkspaceData(): Promise<{
  users: UserProfile[];
  communities: Community[];
  notifications: AppNotification[];
}> {
  const [commRes, members, profilesRes, juzRows, logsRes, archRes, notifRes] =
    await Promise.all([
      supabase.from('kamil_communities').select('*').order('created_at', { ascending: false }),
      fetchAllRows<DbMember>((from, to) =>
        supabase
          .from('kamil_members')
          .select('community_id, user_id, role, reminders_muted')
          .order('community_id')
          .order('user_id')
          .range(from, to)
      ),
      supabase.rpc('kamil_get_visible_profiles'),
      fetchAllRows<DbJuz>((from, to) =>
        supabase
          .from('kamil_juz_assignments')
          .select('*')
          .order('community_id')
          .order('juz_number')
          .range(from, to)
      ),
      supabase.from('kamil_logs').select('*').order('sent_at', { ascending: false }).limit(200),
      supabase.from('kamil_archived_rounds').select('*').order('closed_at', { ascending: false }),
      supabase
        .from('kamil_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(60),
    ]);

  if (commRes.error) throw commRes.error;
  if (profilesRes.error) throw profilesRes.error;
  if (logsRes.error) throw logsRes.error;
  if (archRes.error) throw archRes.error;
  if (notifRes.error) throw notifRes.error;

  const users: UserProfile[] = (profilesRes.data as DbProfile[]).map((p) => ({
    id: p.id,
    name: p.name,
    phone: p.phone,
    contactEmail: p.contact_email ?? '',
    remindersMuted: p.reminders_muted,
    preferredReminderHour:
      p.preferred_reminder_hour === undefined ? null : p.preferred_reminder_hour,
    emailOptIn: p.email_opt_in ?? true,
    pushOptIn: p.push_opt_in ?? true,
    createdAt: p.created_at,
  }));

  const membersByComm = new Map<string, DbMember[]>();
  for (const m of members) {
    const arr = membersByComm.get(m.community_id) ?? [];
    arr.push(m);
    membersByComm.set(m.community_id, arr);
  }

  const juzByComm = new Map<string, JuzAssignment[]>();
  for (const j of juzRows) {
    const arr = juzByComm.get(j.community_id) ?? [];
    arr.push({
      juzNumber: j.juz_number,
      userId: j.user_id,
      assignedAt: j.assigned_at,
      completed: j.completed,
      completedAt: j.completed_at,
      completedByUserId: j.completed_by_user_id,
      note: j.note,
      fridayConfirmed: j.friday_confirmed,
      halfDone: j.half_done ?? false,
      releasedForHelp: j.released_for_help,
      releasedByName: j.released_by_name,
    });
    juzByComm.set(j.community_id, arr);
  }

  const logsByComm = new Map<string, ReminderLogEntry[]>();
  for (const l of logsRes.data as DbLog[]) {
    const arr = logsByComm.get(l.community_id) ?? [];
    arr.push({
      id: l.id,
      weekId: l.week_id,
      userId: l.user_id,
      userName: l.user_name,
      juzNumbers: l.juz_numbers ?? [],
      sentAt: l.sent_at,
      channel: l.channel,
      stage: l.stage,
      detail: l.detail ?? undefined,
    });
    logsByComm.set(l.community_id, arr);
  }

  const archByComm = new Map<string, ArchivedRound[]>();
  for (const a of archRes.data as DbArchived[]) {
    const arr = archByComm.get(a.community_id) ?? [];
    arr.push({
      id: a.id,
      roundNumber: a.round_number,
      weekId: a.week_id,
      startDate: a.start_date,
      endDate: a.end_date,
      closedAt: a.closed_at,
      completedCount: a.completed_count,
      assignedCount: a.assigned_count,
      participantsCount: a.participants_count,
      readersSummary: a.readers_summary ?? [],
      assignmentsSnapshot: a.assignments_snapshot ?? [],
    });
    archByComm.set(a.community_id, arr);
  }

  const notifications: AppNotification[] = (notifRes.data as DbNotification[]).map((n) => ({
    id: n.id,
    communityId: n.community_id,
    userId: n.user_id,
    type: n.type,
    title: n.title,
    body: n.body,
    juzNumber: n.juz_number,
    readAt: n.read_at,
    createdAt: n.created_at,
  }));

  const communities: Community[] = (commRes.data as DbCommunity[]).map((c) => {
    const members = membersByComm.get(c.id) ?? [];
    const memberUserIds = Array.from(
      new Set([c.created_by_user_id, ...members.map((m) => m.user_id)].filter(Boolean))
    );
    const adminUserIds = members.filter((m) => m.role === 'admin').map((m) => m.user_id);
    const mutedMemberUserIds = members
      .filter((m) => Boolean(m.reminders_muted))
      .map((m) => m.user_id);
    if (!adminUserIds.includes(c.created_by_user_id)) {
      adminUserIds.push(c.created_by_user_id);
    }

    const reminderDays = Array.isArray(c.reminder_days) ? c.reminder_days : [3, 4];
    const remindAllDays = Array.isArray(c.remind_all_days) ? c.remind_all_days : [];

    return {
      id: c.id,
      name: c.name,
      description: c.description,
      code: c.code,
      createdByUserId: c.created_by_user_id,
      adminUserIds,
      memberUserIds,
      mutedMemberUserIds,
      createdAt: c.created_at,
      roundNumber: c.round_number,
      currentWeekId: c.current_week_id,
      durationDays: c.duration_days ?? 7,
      startDayOfWeek: c.start_day_of_week ?? 0,
      simulatedDayOffset: null,
      assignments: (juzByComm.get(c.id) ?? []).sort((a, b) => a.juzNumber - b.juzNumber),
      reminderSettings: {
        enabled: c.reminders_enabled,
        reminderDays,
        remindAllDays,
        releaseSuggestionDay:
          c.release_suggestion_day === undefined ? 5 : c.release_suggestion_day,
        wednesdayEnabled: reminderDays.includes(3),
        thursdayEnabled: reminderDays.includes(4),
        fridayDeadlineEnabled: c.release_suggestion_day !== null,
        reminderHour: c.reminder_hour,
        emailRemindersEnabled: c.email_reminders_enabled ?? false,
        pushRemindersEnabled: c.push_reminders_enabled ?? true,
        browserNotifications: false,
        autoReleaseEnabled: c.auto_release_enabled ?? false,
        autoReleaseHour: c.auto_release_hour ?? 20,
        maxJuzPerUser: c.max_juz_per_user ?? null,
      },
      reminderLogs: logsByComm.get(c.id) ?? [],
      history: archByComm.get(c.id) ?? [],
    };
  });

  return { users, communities, notifications };
}

export async function apiCreateCommunity(payload: CommunityRulesPayload): Promise<string> {
  const { data, error } = await supabase.rpc('create_kamil_community', {
    p_name: payload.name,
    p_description: payload.description,
    p_duration_days: payload.durationDays,
    p_start_day_of_week: payload.startDayOfWeek,
    p_reminder_days: payload.reminderDays,
    p_remind_all_days: payload.remindAllDays,
    p_release_suggestion_day: payload.releaseSuggestionDay,
    p_reminder_hour: payload.reminderHour,
    p_email_reminders_enabled: payload.emailRemindersEnabled,
    p_push_reminders_enabled: payload.pushRemindersEnabled,
  });
  if (error) throw error;
  return data as string;
}

export async function apiJoinByCode(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_kamil_by_code', {
    p_code: code,
  });
  if (error) throw error;
  return data as string;
}

export async function apiClaimJuz(
  communityId: string,
  juzNumbers: number[],
  targetUserId?: string
): Promise<void> {
  const { error } = await supabase.rpc('claim_kamil_juz', {
    p_community_id: communityId,
    p_juz_numbers: juzNumbers,
    p_target_user_id: targetUserId ?? null,
  });
  if (error) throw error;
}

export async function apiToggleComplete(
  communityId: string,
  juzNumber: number,
  nextCompleted: boolean
): Promise<void> {
  await mustUpdate(
    supabase
      .from('kamil_juz_assignments')
      .update({
        completed: nextCompleted,
        half_done: nextCompleted ? false : undefined,
        friday_confirmed: nextCompleted ? true : undefined,
      })
      .eq('community_id', communityId)
      .eq('juz_number', juzNumber)
      .select('juz_number')
  );
}

export async function apiToggleHalfDone(
  communityId: string,
  juzNumber: number,
  nextHalfDone: boolean
): Promise<void> {
  await mustUpdate(
    supabase
      .from('kamil_juz_assignments')
      .update({ half_done: nextHalfDone })
      .eq('community_id', communityId)
      .eq('juz_number', juzNumber)
      .select('juz_number')
  );
}

export async function apiAdminUndoValidation(
  communityId: string,
  juzNumber: number
): Promise<void> {
  const { error } = await supabase.rpc('admin_undo_juz_validation', {
    p_community_id: communityId,
    p_juz_number: juzNumber,
  });
  if (error) throw error;
}

export async function apiReleaseJuz(
  communityId: string,
  juzNumber: number,
  markForHelp: boolean
): Promise<void> {
  const { error } = await supabase.rpc('release_kamil_juz', {
    p_community_id: communityId,
    p_juz_number: juzNumber,
    p_mark_for_help: markForHelp,
  });
  if (error) throw error;
}

export async function apiAssignUser(
  communityId: string,
  juzNumber: number,
  userId: string
): Promise<void> {
  await mustUpdate(
    supabase
      .from('kamil_juz_assignments')
      .update({
        user_id: userId,
        assigned_at: new Date().toISOString(),
        completed: false,
        completed_at: null,
        completed_by_user_id: null,
        half_done: false,
        friday_confirmed: null,
        released_for_help: false,
        released_by_name: null,
      })
      .eq('community_id', communityId)
      .eq('juz_number', juzNumber)
      .select('juz_number')
  );
}

export async function apiUpdateNote(
  communityId: string,
  juzNumber: number,
  note: string
): Promise<void> {
  await mustUpdate(
    supabase
      .from('kamil_juz_assignments')
      .update({ note })
      .eq('community_id', communityId)
      .eq('juz_number', juzNumber)
      .select('juz_number')
  );
}

export async function apiConfirmFriday(
  communityId: string,
  juzNumber: number
): Promise<void> {
  await mustUpdate(
    supabase
      .from('kamil_juz_assignments')
      .update({ friday_confirmed: true })
      .eq('community_id', communityId)
      .eq('juz_number', juzNumber)
      .select('juz_number')
  );
}

export async function apiToggleAdminRole(
  communityId: string,
  targetUserId: string
): Promise<'admin' | 'guest'> {
  const { data, error } = await supabase.rpc('toggle_kamil_admin_role', {
    p_community_id: communityId,
    p_target_user_id: targetUserId,
  });
  if (error) throw error;
  return data as 'admin' | 'guest';
}

export async function apiUpdateProfile(
  userId: string,
  patch: {
    name?: string;
    phone?: string;
    contactEmail?: string;
    remindersMuted?: boolean;
    preferredReminderHour?: number | null;
    emailOptIn?: boolean;
    pushOptIn?: boolean;
  }
): Promise<void> {
  const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) dbPatch.name = patch.name;
  if (patch.phone !== undefined) dbPatch.phone = patch.phone;
  if (patch.contactEmail !== undefined) dbPatch.contact_email = patch.contactEmail;
  if (patch.remindersMuted !== undefined) dbPatch.reminders_muted = patch.remindersMuted;
  if (patch.preferredReminderHour !== undefined) {
    dbPatch.preferred_reminder_hour = patch.preferredReminderHour;
  }
  if (patch.emailOptIn !== undefined) dbPatch.email_opt_in = patch.emailOptIn;
  if (patch.pushOptIn !== undefined) dbPatch.push_opt_in = patch.pushOptIn;

  await mustUpdate(
    supabase.from('kamil_profiles').update(dbPatch).eq('id', userId)
      .select('id')
  );
}

export async function apiUpdateCommunitySettings(
  communityId: string,
  patch: Partial<ReminderSettings> & {
    name?: string;
    durationDays?: number;
    startDayOfWeek?: number;
  }
): Promise<void> {
  const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) dbPatch.name = patch.name;
  if (patch.durationDays !== undefined) dbPatch.duration_days = patch.durationDays;
  if (patch.startDayOfWeek !== undefined) dbPatch.start_day_of_week = patch.startDayOfWeek;
  if (patch.enabled !== undefined) dbPatch.reminders_enabled = patch.enabled;
  if (patch.reminderDays !== undefined) {
    dbPatch.reminder_days = patch.reminderDays;
    dbPatch.wednesday_enabled = patch.reminderDays.includes(3);
    dbPatch.thursday_enabled = patch.reminderDays.includes(4);
  }
  if (patch.remindAllDays !== undefined) dbPatch.remind_all_days = patch.remindAllDays;
  if (patch.releaseSuggestionDay !== undefined) {
    dbPatch.release_suggestion_day = patch.releaseSuggestionDay;
    dbPatch.friday_deadline_enabled = patch.releaseSuggestionDay !== null;
  }
  if (patch.reminderHour !== undefined) dbPatch.reminder_hour = patch.reminderHour;
  if (patch.emailRemindersEnabled !== undefined) {
    dbPatch.email_reminders_enabled = patch.emailRemindersEnabled;
  }
  if (patch.pushRemindersEnabled !== undefined) {
    dbPatch.push_reminders_enabled = patch.pushRemindersEnabled;
  }
  if (patch.autoReleaseEnabled !== undefined) {
    dbPatch.auto_release_enabled = patch.autoReleaseEnabled;
  }
  if (patch.autoReleaseHour !== undefined) {
    dbPatch.auto_release_hour = patch.autoReleaseHour;
  }
  if (patch.maxJuzPerUser !== undefined) {
    dbPatch.max_juz_per_user = patch.maxJuzPerUser;
  }

  await mustUpdate(
    supabase
      .from('kamil_communities')
      .update(dbPatch)
      .eq('id', communityId)
      .select('id')
  );
}

export async function apiSendNotifications(
  communityId: string,
  mode: 'pending' | 'all' | 'release_suggestion' | 'available_juz',
  customNote = ''
): Promise<number> {
  const { data, error } = await supabase.rpc('send_kamil_reminder_notifications', {
    p_community_id: communityId,
    p_mode: mode,
    p_custom_note: customNote,
  });
  if (error) throw error;
  return (data as number) ?? 0;
}

export async function apiMarkNotificationRead(notificationId: string): Promise<void> {
  const { error } = await supabase
    .from('kamil_notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId);
  if (error) throw error;
}

export async function apiMarkAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabase
    .from('kamil_notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('read_at', null);
  if (error) throw error;
}

export async function apiLogReminder(
  communityId: string,
  weekId: string,
  user: UserProfile,
  juzNumbers: number[],
  channel: 'whatsapp' | 'clipboard' | 'browser' | 'manual',
  stage: ReminderLogEntry['stage']
): Promise<void> {
  const { error } = await supabase.from('kamil_logs').insert({
    community_id: communityId,
    week_id: weekId,
    user_id: user.id,
    user_name: user.name,
    juz_numbers: juzNumbers,
    channel,
    stage,
  });
  if (error) throw error;
}

export async function apiCloseRound(
  communityId: string,
  strategy: NextRoundStrategy
): Promise<number> {
  const { data, error } = await supabase.rpc('close_kamil_round', {
    p_community_id: communityId,
    p_strategy: strategy,
  });
  if (error) throw error;
  return data as number;
}

export async function apiGetVapidPublicKey(): Promise<string> {
  const { data, error } = await supabase.rpc('kamil_get_vapid_public_key');
  if (error) throw error;
  return typeof data === 'string' ? data : '';
}

export async function apiSavePushSubscription(
  userId: string,
  sub: PushSubscriptionPayload
): Promise<void> {
  const { error } = await supabase.from('kamil_push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      user_agent: sub.userAgent,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' }
  );
  if (error) throw error;
}

export async function apiDeletePushSubscription(endpoint: string): Promise<void> {
  const { error } = await supabase
    .from('kamil_push_subscriptions')
    .delete()
    .eq('endpoint', endpoint);
  if (error) throw error;
}

export async function apiFetchCronRuns(communityId: string): Promise<CronRunEntry[]> {
  const { data, error } = await supabase
    .from('kamil_cron_runs')
    .select('id, community_id, week_id, run_date, mode, in_app_sent, push_sent, whatsapp_sent, created_at')
    .eq('community_id', communityId)
    .order('created_at', { ascending: false })
    .limit(6);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    communityId: r.community_id,
    weekId: r.week_id,
    runDate: r.run_date,
    mode: r.mode,
    inAppSent: r.in_app_sent,
    pushSent: r.push_sent,
    whatsappSent: r.whatsapp_sent,
    createdAt: r.created_at,
  }));
}

export interface AutoReminderResult {
  ok: boolean;
  whatsappConfigured: boolean;
  pushReady: boolean;
  results: { communityId: string; mode: string; inApp: number; pushed: number; wa: number }[];
}

export async function apiTriggerAutoReminders(
  communityId: string,
  force = true
): Promise<AutoReminderResult> {
  const { data, error } = await supabase.functions.invoke('auto-reminders', {
    body: { communityId, force },
  });
  if (error) throw error;
  return data as AutoReminderResult;
}

export async function apiSetCustomCode(
  communityId: string,
  newCode: string
): Promise<string> {
  const { data, error } = await supabase.rpc('set_kamil_custom_code', {
    p_community_id: communityId,
    p_new_code: newCode,
  });
  if (error) throw error;
  return data as string;
}

export interface SuperAdminCommunityRow {
  id: string;
  name: string;
  code: string;
  roundNumber: number;
  durationDays: number;
  createdAt: string;
  creatorName: string;
  membersCount: number;
  completedCount: number;
  // Absents tant que la migration 20261223 n'est pas appliquée
  endDate?: string;
  assignedCount?: number;
  lastActivityAt?: string;
  creatorPhone?: string;
}

export interface SuperAdminAuditEntry {
  action: string;
  label: string;
  at: string;
}

export interface SuperAdminMember {
  userId: string;
  name: string;
  role: 'admin' | 'guest';
  assignedCount: number;
  completedCount: number;
}

export interface SuperAdminUser {
  id: string;
  name: string;
  createdAt: string;
  lastSignInAt: string | null;
  khatmCount: number;
  adminCount: number;
  hasPush: boolean;
  isSuperAdmin?: boolean;
}

export interface SuperAdminOverview {
  totalUsers: number;
  totalCommunities: number;
  totalPushSubscriptions: number;
  communities: SuperAdminCommunityRow[];
  lastCronAt?: string | null;
  isPrimary?: boolean;
  audit?: SuperAdminAuditEntry[];
}

export async function apiIsSuperAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('kamil_is_super_admin');
  if (error) return false;
  return Boolean(data);
}

export async function apiFetchSuperAdminOverview(): Promise<SuperAdminOverview> {
  const { data, error } = await supabase.rpc('kamil_superadmin_overview');
  if (error) throw error;
  return data as SuperAdminOverview;
}

export async function apiSuperAdminMembers(communityId: string): Promise<SuperAdminMember[]> {
  const { data, error } = await supabase.rpc('kamil_superadmin_members', {
    p_community_id: communityId,
  });
  if (error) throw error;
  return data as SuperAdminMember[];
}

export async function apiSuperAdminUsers(): Promise<SuperAdminUser[]> {
  const { data, error } = await supabase.rpc('kamil_superadmin_users');
  if (error) throw error;
  return data as SuperAdminUser[];
}

export interface SuperAdminResetRequest {
  userId: string;
  name: string;
  phone: string;
  createdAt: string;
}

export async function apiSuperAdminResetRequests(): Promise<SuperAdminResetRequest[]> {
  const { data, error } = await supabase.rpc('kamil_superadmin_reset_requests');
  if (error) throw error;
  return data as SuperAdminResetRequest[];
}

export interface ResetCodeResult {
  code: string;
  targetName: string;
  targetPhone?: string;
}

export async function apiSuperAdminResetCode(targetUserId: string): Promise<ResetCodeResult> {
  const { data, error } = await supabase.rpc('kamil_superadmin_reset_code', {
    p_target_user_id: targetUserId,
  });
  if (error) throw error;
  return data as ResetCodeResult;
}

export async function apiSuperAdminSetBackup(targetUserId: string, grant: boolean): Promise<void> {
  const { error } = await supabase.rpc('kamil_superadmin_set_backup', {
    p_target_user_id: targetUserId,
    p_grant: grant,
  });
  if (error) throw error;
}

export async function apiSuperAdminDeleteCommunity(communityId: string): Promise<void> {
  const { error } = await supabase.rpc('kamil_superadmin_delete_community', {
    p_community_id: communityId,
  });
  if (error) throw error;
}

export async function apiRemoveMember(
  communityId: string,
  targetUserId: string
): Promise<number> {
  const { data, error } = await supabase.rpc('remove_kamil_member', {
    p_community_id: communityId,
    p_target_user_id: targetUserId,
  });
  if (error) throw error;
  return (data as number) ?? 0;
}

export async function apiSetMemberMute(
  communityId: string,
  userId: string,
  muted: boolean
): Promise<void> {
  await mustUpdate(
    supabase
      .from('kamil_members')
      .update({ reminders_muted: muted })
      .eq('community_id', communityId)
      .eq('user_id', userId)
      .select('user_id')
  );
}
