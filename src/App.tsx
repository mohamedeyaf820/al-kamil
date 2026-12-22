import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Award, BellRing, CheckCircle2, Copy, HandHeart, KeyRound, MessageCircle, Phone, X } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CommunitiesHub } from './components/CommunitiesHub';
import { CycleBanner } from './components/CycleBanner';
import { HeaderBar } from './components/HeaderBar';
import { JuzBoard } from './components/JuzBoard';

const BackofficeModal = lazy(() =>
  import('./components/BackofficeModal').then((m) => ({ default: m.BackofficeModal }))
);
const ClaimJuzModal = lazy(() =>
  import('./components/ClaimJuzModal').then((m) => ({ default: m.ClaimJuzModal }))
);
const CloseRoundModal = lazy(() =>
  import('./components/CloseRoundModal').then((m) => ({ default: m.CloseRoundModal }))
);
const HistoryView = lazy(() =>
  import('./components/HistoryView').then((m) => ({ default: m.HistoryView }))
);
const JuzDetailDrawer = lazy(() =>
  import('./components/JuzDetailDrawer').then((m) => ({ default: m.JuzDetailDrawer }))
);
const NotificationsDrawer = lazy(() =>
  import('./components/NotificationsDrawer').then((m) => ({ default: m.NotificationsDrawer }))
);
const ParticipantsView = lazy(() =>
  import('./components/ParticipantsView').then((m) => ({ default: m.ParticipantsView }))
);
const RemindersView = lazy(() =>
  import('./components/RemindersView').then((m) => ({ default: m.RemindersView }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  apiAdminUndoValidation,
  apiAssignUser,
  apiClaimJuz,
  apiCloseRound,
  apiConfirmFriday,
  apiCreateCommunity,
  apiDeletePushSubscription,
  apiFetchCronRuns,
  apiGenerateResetCode,
  apiGetVapidPublicKey,
  apiIsSuperAdmin,
  apiJoinByCode,
  apiLogReminder,
  apiMarkAllNotificationsRead,
  apiMarkNotificationRead,
  apiReleaseJuz,
  apiRemoveMember,
  apiSavePushSubscription,
  apiSetCustomCode,
  apiSendNotifications,
  apiSetMemberMute,
  apiToggleAdminRole,
  apiToggleComplete,
  apiToggleHalfDone,
  apiTriggerAutoReminders,
  apiUpdateCommunitySettings,
  apiUpdateNote,
  apiUpdateProfile,
  fetchWorkspaceData,
  type ResetCodeResult,
} from './services/kamilApi';
import type {
  ActiveTab,
  AppNotification,
  Community,
  CommunityRulesPayload,
  CronRunEntry,
  JuzFilter,
  NextRoundStrategy,
  ReminderSettings,
  UserProfile,
} from './types/kamil';
import { translateAuthError } from './utils/authErrors';
import { buildClosingSummary } from './utils/closingSummary';
import { formatDurationLabel, formatJuzList, getEffectiveNow } from './utils/cycle';
import {
  getExistingPushSubscription,
  isPushSupported,
  subscribeDeviceToPush,
  unsubscribeDeviceFromPush,
} from './utils/push';
import {
  canAdminUndoValidation,
  canEditJuzNote,
  canReassignJuz,
  canReleaseJuz,
  canUncheckJuzDirect,
  canValidateJuz,
  getUserRole,
  isCommunityAdmin,
} from './utils/permissions';
import {
  COUNTRY_CODES,
  DEFAULT_DIAL_CODE,
  isValidE164,
  normalizePhone,
} from './utils/phone';
import { buildWhatsAppUrl, evaluateReminders } from './utils/reminders';
import { exportAppStateAsJson } from './utils/storage';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface ToastItem {
  id: string;
  message: string;
  tone?: 'default' | 'gold' | 'error';
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function extractErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return translateAuthError(err.message);
  }
  return 'Une erreur est survenue. Réessaie.';
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [activeCommunityId, setActiveCommunityId] = useState<string | null>(null);
  const [simulatedDayByComm, setSimulatedDayByComm] = useState<Record<string, number | null>>({});

  const [activeTab, setActiveTab] = useState<ActiveTab>('board');
  const [filter, setFilter] = useState<JuzFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedJuzNumber, setSelectedJuzNumber] = useState<number | null>(null);
  const [claimModal, setClaimModal] = useState<{ open: boolean; readerId: string | null }>({
    open: false,
    readerId: null,
  });
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [clockTick, setClockTick] = useState(() => Date.now());
  const [quickDialCode, setQuickDialCode] = useState(DEFAULT_DIAL_CODE);
  const [quickPhoneLocal, setQuickPhoneLocal] = useState('');
  const [savingQuickPhone, setSavingQuickPhone] = useState(false);
  const [pushSupported] = useState(() => isPushSupported());
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushPromptDismissed, setPushPromptDismissed] = useState(() => {
    try {
      const ts = Number(window.localStorage.getItem('al_kamil_push_prompt_dismissed_at') || 0);
      return ts > 0 && Date.now() - ts < 7 * 24 * 3600 * 1000;
    } catch {
      return false;
    }
  });
  const [installPromptEvent, setInstallPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [cronRuns, setCronRuns] = useState<CronRunEntry[]>([]);
  const [autoRunBusy, setAutoRunBusy] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [backofficeOpen, setBackofficeOpen] = useState(false);
  const [resetCodeModal, setResetCodeModal] = useState<ResetCodeResult | null>(null);
  const refreshTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'default' | 'gold' | 'error' = 'default') => {
      const id = makeId('toast');
      setToasts((prev) => [...prev.slice(-1), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Listen to real Supabase Auth session
  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setAuthReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setUsers([]);
        setCommunities([]);
        setActiveCommunityId(null);
        setSelectedJuzNumber(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const refreshData = useCallback(
    async (silent = false) => {
      if (!session?.user) return;
      if (!silent) setDataLoading(true);
      try {
        const res = await fetchWorkspaceData();
        setUsers(res.users);
        setCommunities(res.communities);
        setNotifications(res.notifications);
        setActiveCommunityId((prev) =>
          prev && res.communities.some((c) => c.id === prev) ? prev : prev && res.communities.length === 0 ? null : prev
        );
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      } finally {
        if (!silent) setDataLoading(false);
      }
    },
    [session, showToast]
  );

  // Initial load on sign-in
  useEffect(() => {
    if (!session?.user) return;
    let active = true;
    fetchWorkspaceData()
      .then((res) => {
        if (!active) return;
        setUsers(res.users);
        setCommunities(res.communities);
        setNotifications(res.notifications);
      })
      .catch((err) => {
        if (!active) return;
        showToast(extractErrorMessage(err), 'error');
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session, showToast]);

  // Realtime updates across devices
  useEffect(() => {
    if (!session?.user) return;

    const scheduleRefresh = () => {
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = window.setTimeout(() => {
        void refreshData(true);
      }, 250);
    };

    const channel = supabase
      .channel('al-kamil-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kamil_juz_assignments' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kamil_communities' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kamil_members' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kamil_logs' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kamil_notifications' }, scheduleRefresh)
      .subscribe();

    return () => {
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
      void supabase.removeChannel(channel);
    };
  }, [session, refreshData]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  // Check existing Web Push subscription on mount
  useEffect(() => {
    if (!pushSupported) return;
    let active = true;
    getExistingPushSubscription()
      .then((sub) => {
        if (active) setPushSubscribed(Boolean(sub));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pushSupported]);

  // Capture PWA install prompt
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPromptEvent(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Capture ?join=CODE from URL so invited users land directly inside the Khatm
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawCode = params.get('join');
    if (rawCode && rawCode.trim()) {
      window.sessionStorage.setItem('al_kamil_pending_join', rawCode.trim().toUpperCase());
      params.delete('join');
      const qs = params.toString();
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  // Auto-join pending ?join=CODE once authenticated
  useEffect(() => {
    if (!session?.user) return;
    const pending = window.sessionStorage.getItem('al_kamil_pending_join');
    if (!pending) return;
    window.sessionStorage.removeItem('al_kamil_pending_join');
    apiJoinByCode(pending)
      .then(async (commId) => {
        await refreshData(true);
        setActiveCommunityId(commId);
        setActiveTab('board');
        showToast(`Bienvenue dans le Khatm (${pending}) !`, 'gold');
      })
      .catch((err) => {
        showToast(extractErrorMessage(err), 'error');
      });
  }, [session, refreshData, showToast]);

  // Check if current user is the global Super-Admin
  useEffect(() => {
    if (!session?.user) return;
    let active = true;
    apiIsSuperAdmin()
      .then((ok) => {
        if (active) setIsSuperAdmin(ok);
      })
      .catch(() => {
        if (active) setIsSuperAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [session]);

  // Load recent automatic cron runs for the active community
  useEffect(() => {
    if (!session?.user || !activeCommunityId) return;
    let active = true;
    apiFetchCronRuns(activeCommunityId)
      .then((rows) => {
        if (active) setCronRuns(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [session, activeCommunityId]);

  const currentUser: UserProfile | null = useMemo(() => {
    if (!session?.user) return null;
    const found = users.find((u) => u.id === session.user.id);
    if (found) return found;
    const rawEmail = session.user.email ?? '';
    const isSyntheticEmail = rawEmail.toLowerCase().endsWith('@phone.alkamil.app');
    return {
      id: session.user.id,
      name:
        (session.user.user_metadata?.full_name as string | undefined) ||
        (isSyntheticEmail ? undefined : rawEmail.split('@')[0]) ||
        'Lecteur',
      phone: (session.user.user_metadata?.phone as string | undefined) || '',
      contactEmail:
        (session.user.user_metadata?.contact_email as string | undefined) ||
        (isSyntheticEmail ? '' : rawEmail),
      remindersMuted: false,
      preferredReminderHour: null,
      emailOptIn: true,
      pushOptIn: true,
      createdAt: session.user.created_at,
    };
  }, [session, users]);

  const activeCommunity = useMemo(
    () => communities.find((c) => c.id === activeCommunityId) ?? null,
    [communities, activeCommunityId]
  );

  const simulatedDayOffset = activeCommunity ? (simulatedDayByComm[activeCommunity.id] ?? null) : null;

  const usersById = useMemo(() => {
    const map = new Map(users.map((u) => [u.id, u]));
    if (currentUser && !map.has(currentUser.id)) map.set(currentUser.id, currentUser);
    return map;
  }, [users, currentUser]);

  const currentUserIsAdmin = useMemo(
    () => (activeCommunity && currentUser ? isCommunityAdmin(activeCommunity, currentUser.id) : false),
    [activeCommunity, currentUser]
  );

  const currentUserRole = useMemo(
    () => (activeCommunity && currentUser ? getUserRole(activeCommunity, currentUser.id) : 'guest'),
    [activeCommunity, currentUser]
  );

  const effectiveNow = useMemo(() => {
    if (!activeCommunity) return new Date(clockTick);
    return getEffectiveNow(activeCommunity.currentWeekId, simulatedDayOffset, new Date(clockTick));
  }, [activeCommunity, simulatedDayOffset, clockTick]);

  const activeDayIndex = activeCommunity
    ? simulatedDayOffset !== null
      ? simulatedDayOffset
      : effectiveNow.getDay()
    : 0;

  const communityMembers = useMemo(() => {
    if (!activeCommunity) return [];
    const allowed = new Set(activeCommunity.memberUserIds);
    const list = users.filter((u) => allowed.has(u.id));
    if (currentUser && allowed.has(currentUser.id) && !list.some((u) => u.id === currentUser.id)) {
      list.push(currentUser);
    }
    return list;
  }, [activeCommunity, users, currentUser]);

  const evaluation = useMemo(() => {
    if (!activeCommunity) return null;
    return evaluateReminders(
      activeCommunity.name,
      communityMembers,
      activeCommunity.assignments,
      activeCommunity.reminderLogs,
      activeCommunity.reminderSettings,
      activeCommunity.currentWeekId,
      activeCommunity.durationDays,
      activeDayIndex
    );
  }, [activeCommunity, communityMembers, activeDayIndex]);

  const pendingMineByKey = useMemo(() => {
    const set = new Set<string>();
    if (!currentUser) return set;
    for (const c of communities) {
      for (const a of c.assignments) {
        if (a.userId === currentUser.id && !a.completed) {
          set.add(`${c.id}:${a.juzNumber}`);
        }
      }
    }
    return set;
  }, [communities, currentUser]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.readAt).length,
    [notifications]
  );

  const handleCopyText = useCallback(
    (text: string, feedback: string) => {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(text)
          .then(() => showToast(feedback))
          .catch(() => showToast('Copie impossible automatiquement.', 'error'));
      } else {
        showToast('Copie non prise en charge sur ce navigateur.', 'error');
      }
    },
    [showToast]
  );

  const handleLogout = useCallback(async () => {
    await supabase.auth.signOut();
    showToast('Tu es déconnecté.');
  }, [showToast]);

  const handleSelectCommunity = useCallback((communityId: string) => {
    setActiveCommunityId(communityId);
    setActiveTab('board');
    setFilter('all');
    setSearchQuery('');
    setSelectedJuzNumber(null);
  }, []);

  const handleCreateCommunity = useCallback(
    async (payload: CommunityRulesPayload) => {
      try {
        const newId = await apiCreateCommunity(payload);
        await refreshData(true);
        setActiveCommunityId(newId);
        setActiveTab('board');
        setFilter('all');
        showToast(`Khatm « ${payload.name} » créé avec tes règles. Tu es Admin.`, 'gold');
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [refreshData, showToast]
  );

  const handleSendInAppNotifications = useCallback(
    async (mode: 'pending' | 'all' | 'release_suggestion' | 'available_juz') => {
      if (!activeCommunity || !currentUserIsAdmin) return;
      try {
        const sent = await apiSendNotifications(activeCommunity.id, mode);
        await refreshData(true);
        if (sent === 0) {
          showToast('Aucun destinataire concerné pour cet envoi.');
        } else {
          showToast(`${sent} notification${sent > 1 ? 's' : ''} envoyée${sent > 1 ? 's' : ''} aux membres.`, 'gold');
        }
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUserIsAdmin, refreshData, showToast]
  );

  const handleMarkNotifRead = useCallback(
    async (id: string) => {
      try {
        await apiMarkNotificationRead(id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n))
        );
      } catch {
        // Ignore silently
      }
    },
    []
  );

  const handleMarkAllNotifRead = useCallback(async () => {
    if (!currentUser) return;
    try {
      await apiMarkAllNotificationsRead(currentUser.id);
      const nowIso = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? nowIso })));
      showToast('Toutes les notifications sont marquées comme lues.');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  }, [currentUser, showToast]);

  const handleOpenJuzFromNotif = useCallback(
    (communityId: string, juzNumber: number | null, notifId: string) => {
      void handleMarkNotifRead(notifId);
      setActiveCommunityId(communityId);
      setActiveTab('board');
      if (juzNumber) setSelectedJuzNumber(juzNumber);
    },
    [handleMarkNotifRead]
  );

  const handleJoinByCode = useCallback(
    async (code: string): Promise<string | null> => {
      try {
        const commId = await apiJoinByCode(code);
        await refreshData(true);
        handleSelectCommunity(commId);
        showToast('Communauté rejointe en tant qu’invité.');
        return null;
      } catch (err) {
        return extractErrorMessage(err);
      }
    },
    [refreshData, handleSelectCommunity, showToast]
  );

  const handleLockedAttempt = useCallback(
    (juzNumber: number, ownerName: string, isCompleted: boolean) => {
      if (isCompleted) {
        showToast(`Juz ${juzNumber} validé par ${ownerName} · Verrouillé.`);
      } else {
        showToast(`Juz ${juzNumber} réservé à ${ownerName}.`);
      }
    },
    [showToast]
  );

  const handleToggleComplete = useCallback(
    async (juzNumber: number) => {
      if (!activeCommunity || !currentUser) return;
      const target = activeCommunity.assignments.find((a) => a.juzNumber === juzNumber);
      if (!target || !target.userId) return;
      const ownerName = usersById.get(target.userId)?.name ?? 'ce lecteur';

      if (target.completed) {
        if (!canUncheckJuzDirect(target, currentUser.id)) {
          showToast(`Juz ${juzNumber} validé par ${ownerName} · Verrouillé.`);
          return;
        }
      } else if (!canValidateJuz(target, currentUser.id, currentUserIsAdmin)) {
        showToast(`Seul ${ownerName} peut valider ce juz.`);
        return;
      }

      const nextCompleted = !target.completed;
      const nextTotal =
        activeCommunity.assignments.filter((a) => a.completed).length + (nextCompleted ? 1 : -1);

      try {
        await apiToggleComplete(activeCommunity.id, juzNumber, nextCompleted);
        await refreshData(true);
        if (nextCompleted && nextTotal === 30) {
          showToast('Alhamdulillah ! Les 30 juz sont tous validés.', 'gold');
        } else if (nextCompleted) {
          showToast(`Juz ${juzNumber} validé et verrouillé.`);
        } else {
          showToast(`Juz ${juzNumber} remis en cours.`);
        }
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUser, currentUserIsAdmin, usersById, refreshData, showToast]
  );

  const handleAdminUndoValidation = useCallback(
    async (juzNumber: number) => {
      if (!activeCommunity || !currentUser) return;
      const target = activeCommunity.assignments.find((a) => a.juzNumber === juzNumber);
      if (!target || !canAdminUndoValidation(target, currentUser.id, currentUserIsAdmin)) return;
      try {
        await apiAdminUndoValidation(activeCommunity.id, juzNumber);
        await refreshData(true);
        showToast(`Validation du juz ${juzNumber} annulée et journalisée.`);
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUser, currentUserIsAdmin, refreshData, showToast]
  );

  const handleToggleAdminRole = useCallback(
    async (targetUserId: string) => {
      if (!activeCommunity || !currentUserIsAdmin) return;
      try {
        const nextRole = await apiToggleAdminRole(activeCommunity.id, targetUserId);
        await refreshData(true);
        const name = usersById.get(targetUserId)?.name ?? 'Ce membre';
        showToast(nextRole === 'admin' ? `${name} est maintenant admin.` : `${name} est maintenant invité.`);
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUserIsAdmin, usersById, refreshData, showToast]
  );

  const handleQuickTakeJuz = useCallback(
    async (juzNumber: number) => {
      if (!activeCommunity || !currentUser) return;
      const target = activeCommunity.assignments.find((a) => a.juzNumber === juzNumber);
      if (!target || target.userId) return;
      const wasFreed = target.releasedForHelp;

      try {
        await apiClaimJuz(activeCommunity.id, [juzNumber], currentUser.id);
        await refreshData(true);
        showToast(
          wasFreed
            ? `Merci ${currentUser.name} ! Tu as repris le juz ${juzNumber}.`
            : `${currentUser.name} a pris le juz ${juzNumber}.`,
          wasFreed ? 'gold' : 'default'
        );
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUser, refreshData, showToast]
  );

  const handleConfirmClaim = useCallback(
    async (payload: { juzNumbers: number[]; userId: string }) => {
      if (!activeCommunity) return;
      try {
        await apiClaimJuz(activeCommunity.id, payload.juzNumbers, payload.userId);
        await refreshData(true);
        const targetName = usersById.get(payload.userId)?.name ?? 'Lecteur';
        showToast(`${targetName} a pris ${formatJuzList(payload.juzNumbers)}.`);
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, usersById, refreshData, showToast]
  );

  const handleAssignUser = useCallback(
    async (juzNumber: number, userId: string) => {
      if (!activeCommunity || !currentUser) return;
      const existing = activeCommunity.assignments.find((a) => a.juzNumber === juzNumber);
      if (!existing) return;

      try {
        if (existing.userId === null) {
          await apiClaimJuz(activeCommunity.id, [juzNumber], userId);
        } else {
          if (!canReassignJuz(existing, currentUserIsAdmin)) {
            showToast('Action réservée à l’admin ou juz déjà validé.', 'error');
            return;
          }
          await apiAssignUser(activeCommunity.id, juzNumber, userId);
        }
        await refreshData(true);
        const targetName = usersById.get(userId)?.name ?? 'Lecteur';
        showToast(`Juz ${juzNumber} attribué à ${targetName}.`);
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUser, currentUserIsAdmin, usersById, refreshData, showToast]
  );

  const handleUpdateNote = useCallback(
    async (juzNumber: number, note: string) => {
      if (!activeCommunity || !currentUser) return;
      const existing = activeCommunity.assignments.find((a) => a.juzNumber === juzNumber);
      if (!existing || !canEditJuzNote(existing, currentUser.id, currentUserIsAdmin)) return;
      try {
        await apiUpdateNote(activeCommunity.id, juzNumber, note);
        await refreshData(true);
        showToast('Note enregistrée.');
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUser, currentUserIsAdmin, refreshData, showToast]
  );

  const handleConfirmFriday = useCallback(
    async (juzNumber: number) => {
      if (!activeCommunity) return;
      try {
        await apiConfirmFriday(activeCommunity.id, juzNumber);
        await refreshData(true);
        showToast(
          `Confirmé : le juz ${juzNumber} sera lu avant ${evaluation?.closingDateLabel ?? 'la clôture'}.`
        );
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, evaluation, refreshData, showToast]
  );

  const handleReleaseJuz = useCallback(
    async (juzNumber: number, markForHelp: boolean) => {
      if (!activeCommunity || !currentUser) return;
      const target = activeCommunity.assignments.find((a) => a.juzNumber === juzNumber);
      if (!target || !canReleaseJuz(target, currentUser.id, currentUserIsAdmin)) {
        showToast('Ce juz est verrouillé et ne peut pas être libéré.', 'error');
        return;
      }
      try {
        await apiReleaseJuz(activeCommunity.id, juzNumber, markForHelp);
        await refreshData(true);
        showToast(
          markForHelp
            ? `Juz ${juzNumber} libéré et proposé aux lecteurs ayant déjà fini.`
            : `Juz ${juzNumber} libéré.`
        );
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUser, currentUserIsAdmin, refreshData, showToast]
  );

  const handleUpdateUser = useCallback(
    async (
      userId: string,
      patch: {
        name?: string;
        phone?: string;
        contactEmail?: string;
        remindersMuted?: boolean;
        preferredReminderHour?: number | null;
      }
    ) => {
      try {
        await apiUpdateProfile(userId, patch);
        await refreshData(true);
        showToast('Profil mis à jour.');
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [refreshData, showToast]
  );

  const handleSaveQuickPhone = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!currentUser) return;
      const e164 = normalizePhone(quickDialCode, quickPhoneLocal);
      if (!isValidE164(e164)) {
        showToast('Numéro de téléphone invalide (ex: 77 123 45 67).', 'error');
        return;
      }
      setSavingQuickPhone(true);
      try {
        await apiUpdateProfile(currentUser.id, { phone: e164 });
        setQuickPhoneLocal('');
        await refreshData(true);
        showToast('Numéro WhatsApp enregistré.', 'gold');
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      } finally {
        setSavingQuickPhone(false);
      }
    },
    [currentUser, quickDialCode, quickPhoneLocal, refreshData, showToast]
  );

  const handleToggleUserMute = useCallback(
    async (userId: string) => {
      const target = usersById.get(userId);
      if (!target) return;
      const nextMuted = !target.remindersMuted;
      try {
        await apiUpdateProfile(userId, { remindersMuted: nextMuted });
        await refreshData(true);
        showToast(
          nextMuted ? `Rappels en pause pour ${target.name}.` : `Rappels réactivés pour ${target.name}.`
        );
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [usersById, refreshData, showToast]
  );

  const handleLogReminder = useCallback(
    async (
      user: UserProfile,
      pendingJuz: number[],
      channel: 'whatsapp' | 'clipboard' | 'browser' | 'manual'
    ) => {
      if (!activeCommunity || !evaluation) return;
      try {
        await apiLogReminder(
          activeCommunity.id,
          activeCommunity.currentWeekId,
          user,
          pendingJuz,
          channel,
          evaluation.stage === 'release_suggestion'
            ? 'friday'
            : evaluation.stage === 'closing'
            ? 'saturday'
            : evaluation.stage === 'pending'
            ? 'thursday'
            : evaluation.stage === 'remind_all'
            ? 'wednesday'
            : 'general'
        );
        await refreshData(true);
        if (channel === 'manual') showToast(`Rappel marqué pour ${user.name}.`);
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, evaluation, refreshData, showToast]
  );

  const handleUpdateSettings = useCallback(
    async (patch: Partial<ReminderSettings> & { name?: string; durationDays?: number }) => {
      if (!activeCommunity || !currentUserIsAdmin) return;
      try {
        await apiUpdateCommunitySettings(activeCommunity.id, patch);
        await refreshData(true);
        if (patch.name) showToast('Nom de la communauté mis à jour.');
        else if (patch.durationDays) showToast('Durée du cycle mise à jour.');
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUserIsAdmin, refreshData, showToast]
  );

  const handleTestBrowserNotification = useCallback(async () => {
    if (!activeCommunity || !evaluation) return;
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Notifications non disponibles sur ce navigateur.');
      return;
    }
    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission();
    if (permission === 'granted') {
      new Notification(`Al-Kamil · ${activeCommunity.name}`, {
        body: evaluation.candidates[0]
          ? `Rappel pour ${evaluation.candidates[0].user.name} : juz ${evaluation.candidates[0].pendingJuz.join(', ')} avant ${evaluation.closingDateLabel}.`
          : 'Tous les juz validés : aucun rappel nécessaire.',
      });
      showToast('Notification de test envoyée.');
    } else {
      showToast('Autorisez les notifications dans votre navigateur.');
    }
  }, [activeCommunity, evaluation, showToast]);

  const handleTogglePushSubscription = useCallback(async () => {
    if (!currentUser || !pushSupported) return;
    setPushBusy(true);
    try {
      if (pushSubscribed) {
        const endpoint = await unsubscribeDeviceFromPush();
        if (endpoint) await apiDeletePushSubscription(endpoint);
        setPushSubscribed(false);
        showToast('Notifications Push désactivées sur cet appareil.');
      } else {
        const vapidPub = await apiGetVapidPublicKey();
        if (!vapidPub) throw new Error('Clé Push serveur introuvable.');
        const sub = await subscribeDeviceToPush(vapidPub);
        await apiSavePushSubscription(currentUser.id, sub);
        setPushSubscribed(true);
        showToast('Notifications Push activées sur cet appareil !', 'gold');
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setPushBusy(false);
    }
  }, [currentUser, pushSupported, pushSubscribed, showToast]);

  const handleInstallPwa = useCallback(async () => {
    if (!installPromptEvent) return;
    await installPromptEvent.prompt();
    const { outcome } = await installPromptEvent.userChoice;
    if (outcome === 'accepted') {
      setInstallPromptEvent(null);
      showToast('Al-Kamil est installé sur ton écran d’accueil.', 'gold');
    }
  }, [installPromptEvent, showToast]);

  const handleTriggerAutoReminders = useCallback(async () => {
    if (!activeCommunity || !currentUserIsAdmin) return;
    setAutoRunBusy(true);
    try {
      const res = await apiTriggerAutoReminders(activeCommunity.id, true);
      const rows = await apiFetchCronRuns(activeCommunity.id);
      setCronRuns(rows);
      await refreshData(true);
      const first = res.results?.[0];
      if (!first) {
        showToast('Aucun rappel à envoyer pour aujourd’hui.');
      } else {
        showToast(
          `Envoi auto terminé : ${first.inApp} in-app, ${first.pushed ?? 0} push${first.wa > 0 ? `, ${first.wa} WA` : ''}.`,
          'gold'
        );
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setAutoRunBusy(false);
    }
  }, [activeCommunity, currentUserIsAdmin, refreshData, showToast]);

  const handleToggleCommunityMute = useCallback(
    async (muted: boolean) => {
      if (!activeCommunity || !currentUser) return;
      try {
        await apiSetMemberMute(activeCommunity.id, currentUser.id, muted);
        await refreshData(true);
        showToast(
          muted
            ? `Mode calme activé pour « ${activeCommunity.name} ».`
            : `Rappels réactivés pour « ${activeCommunity.name} ».`
        );
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUser, refreshData, showToast]
  );

  const handleQuickValidateFromNotif = useCallback(
    async (communityId: string, juzNumber: number, notifId: string) => {
      try {
        await apiToggleComplete(communityId, juzNumber, true);
        await apiMarkNotificationRead(notifId);
        await refreshData(true);
        showToast(`Alhamdulillah ! Juz ${juzNumber} validé.`, 'gold');
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [refreshData, showToast]
  );

  const handleToggleHalfDone = useCallback(
    async (juzNumber: number, nextHalfDone: boolean) => {
      if (!activeCommunity) return;
      try {
        await apiToggleHalfDone(activeCommunity.id, juzNumber, nextHalfDone);
        await refreshData(true);
        showToast(
          nextHalfDone
            ? `Juz ${juzNumber} : 1er Hizb (1/2) enregistré.`
            : `Juz ${juzNumber} remis en cours.`
        );
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, refreshData, showToast]
  );

  const handleSetCustomCode = useCallback(
    async (newCode: string) => {
      if (!activeCommunity || !currentUserIsAdmin) return;
      try {
        const savedCode = await apiSetCustomCode(activeCommunity.id, newCode);
        await refreshData(true);
        showToast(`Lien d’invitation mis à jour : ?join=${savedCode}`, 'gold');
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUserIsAdmin, refreshData, showToast]
  );

  const handleDismissPushPrompt = useCallback(() => {
    setPushPromptDismissed(true);
    try {
      window.localStorage.setItem('al_kamil_push_prompt_dismissed_at', String(Date.now()));
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleRemoveMember = useCallback(
    async (target: UserProfile) => {
      if (!activeCommunity || !currentUserIsAdmin) return;
      if (
        !window.confirm(
          `Retirer ${target.name} de ce Khatm ? Ses juz non validés redeviendront libres.`
        )
      ) {
        return;
      }
      try {
        const released = await apiRemoveMember(activeCommunity.id, target.id);
        await refreshData(true);
        showToast(`${target.name} retiré (${released} juz libéré${released > 1 ? 's' : ''}).`);
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUserIsAdmin, refreshData, showToast]
  );

  const handleGenerateResetCode = useCallback(
    async (target: UserProfile) => {
      if (!activeCommunity || !currentUserIsAdmin) return;
      try {
        const res = await apiGenerateResetCode(activeCommunity.id, target.id);
        setResetCodeModal(res);
        showToast(`Code temporaire généré pour ${target.name} (15 min).`, 'gold');
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUserIsAdmin, showToast]
  );

  const handleConfirmCloseRound = useCallback(
    async (strategy: NextRoundStrategy) => {
      if (!activeCommunity || !currentUserIsAdmin) {
        showToast('Seul l’admin peut clôturer le tour.', 'error');
        return;
      }
      try {
        const nextRound = await apiCloseRound(activeCommunity.id, strategy);
        setSimulatedDayByComm((prev) => ({ ...prev, [activeCommunity.id]: null }));
        await refreshData(true);
        showToast(`Tour clôturé. Bienvenue au tour #${nextRound}.`, 'gold');
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    },
    [activeCommunity, currentUserIsAdmin, refreshData, showToast]
  );

  // --- Missing config screen ---
  if (!isSupabaseConfigured) {
    return (
      <div className="loading-screen">
        <strong>Configuration Supabase requise</strong>
        <span>Renseigne VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY dans le fichier .env.</span>
      </div>
    );
  }

  // --- Auth loading ---
  if (!authReady) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <span>Vérification de la session...</span>
      </div>
    );
  }

  // --- Screen 1: Real Supabase Auth ---
  if (!session || !currentUser) {
    return (
      <>
        <AuthScreen />
        {toasts.length > 0 && (
          <div className="toast-container" aria-live="polite">
            {toasts.map((t) => (
              <div key={t.id} className={`toast ${t.tone === 'gold' ? 'is-gold' : ''}`}>
                <CheckCircle2 size={16} color={t.tone === 'error' ? '#f87171' : '#6ED4AE'} />
                <span>{t.message}</span>
              </div>
            ))}
          </div>
        )}
      </>
    );
  }

  if (dataLoading && communities.length === 0) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <span>Chargement de tes communautés...</span>
      </div>
    );
  }

  const missingPhoneBanner =
    !dataLoading && currentUser && !currentUser.phone ? (
      <div className="phone-prompt-banner" role="region" aria-label="Ajouter un numéro WhatsApp">
        <div className="notice-left">
          <Phone size={18} style={{ flexShrink: 0 }} />
          <div className="phone-prompt-text">
            <strong>Ajoute ton numéro WhatsApp pour recevoir les rappels de lecture</strong>
            <span>Obligatoire pour les nouveaux rappels. Visible uniquement par toi et tes Admins.</span>
          </div>
        </div>
        <form className="phone-prompt-form" onSubmit={(e) => void handleSaveQuickPhone(e)}>
          <div className="phone-input-group">
            <select
              className="select phone-dial-select"
              aria-label="Indicatif pays"
              value={quickDialCode}
              onChange={(e) => setQuickDialCode(e.target.value)}
            >
              {COUNTRY_CODES.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.short}
                </option>
              ))}
            </select>
            <input
              type="tel"
              className="input"
              aria-label="Numéro WhatsApp"
              placeholder="77 123 45 67"
              value={quickPhoneLocal}
              onChange={(e) => setQuickPhoneLocal(e.target.value)}
              autoComplete="tel-national"
              required
            />
          </div>
          <button type="submit" className="btn-amber btn-sm" disabled={savingQuickPhone}>
            {savingQuickPhone ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </form>
      </div>
    ) : null;

  // --- Screen 2: Multi-Community Hub ---
  if (!activeCommunity || !evaluation) {
    return (
      <>
        {missingPhoneBanner && (
          <div className="container" style={{ paddingTop: 16 }}>
            {missingPhoneBanner}
          </div>
        )}
        <CommunitiesHub
          currentUser={currentUser}
          communities={communities}
          unreadNotifCount={unreadNotifCount}
          onOpenNotifications={() => setNotifDrawerOpen(true)}
          isSuperAdmin={isSuperAdmin}
          onOpenBackoffice={() => setBackofficeOpen(true)}
          onSelectCommunity={handleSelectCommunity}
          onCreateCommunity={handleCreateCommunity}
          onJoinByCode={handleJoinByCode}
          onSwitchUser={() => void handleLogout()}
          onCopyCode={(code) => handleCopyText(code, `Code « ${code} » copié.`)}
        />
        <Suspense fallback={null}>
          <NotificationsDrawer
            isOpen={notifDrawerOpen}
            onClose={() => setNotifDrawerOpen(false)}
            notifications={notifications}
            onMarkRead={(id) => void handleMarkNotifRead(id)}
            onMarkAllRead={() => void handleMarkAllNotifRead()}
            onOpenJuzFromNotif={handleOpenJuzFromNotif}
            onQuickValidateJuz={(cid, jn, nid) => void handleQuickValidateFromNotif(cid, jn, nid)}
            pendingMineByKey={pendingMineByKey}
          />
          {isSuperAdmin && (
            <BackofficeModal
              isOpen={backofficeOpen}
              onClose={() => setBackofficeOpen(false)}
              onDeleted={(name) => {
                void refreshData(true);
                showToast(`Khatm « ${name} » supprimé définitivement.`, 'gold');
              }}
              onError={(msg) => showToast(msg, 'error')}
            />
          )}
        </Suspense>
        {toasts.length > 0 && (
          <div className="toast-container" aria-live="polite">
            {toasts.map((t) => (
              <div key={t.id} className={`toast ${t.tone === 'gold' ? 'is-gold' : ''}`}>
                <CheckCircle2 size={16} color={t.tone === 'error' ? '#f87171' : '#6ED4AE'} />
                <span>{t.message}</span>
              </div>
            ))}
          </div>
        )}
      </>
    );
  }

  // --- Screen 3: Active Kamil Community ---
  const completedCount = activeCommunity.assignments.filter((a) => a.completed).length;
  const assignedCount = activeCommunity.assignments.filter((a) => !!a.userId).length;
  const availableCount = 30 - assignedCount;

  const myAssignments = activeCommunity.assignments.filter((a) => a.userId === currentUser.id);
  const myPending = myAssignments.filter((a) => !a.completed);
  const myUnconfirmedFriday = myPending.filter((a) => a.fridayConfirmed !== true);
  const myFinishedAll = myAssignments.length > 0 && myPending.length === 0;

  const showReleaseQuestion =
    evaluation.isReleaseSuggestionDay && myUnconfirmedFriday.length > 0;
  const showSolidarityOffer =
    evaluation.releasedForHelpJuz.length > 0 && (myFinishedAll || myAssignments.length === 0);

  const selectedAssignment = selectedJuzNumber
    ? activeCommunity.assignments.find((a) => a.juzNumber === selectedJuzNumber) ?? null
    : null;

  const closingSummary =
    evaluation.stage === 'closing'
      ? buildClosingSummary(
          activeCommunity.name,
          activeCommunity.roundNumber,
          activeCommunity.currentWeekId,
          activeCommunity.durationDays,
          activeCommunity.assignments,
          usersById
        )
      : null;

  return (
    <div className="app-shell has-bottom-nav">
      <HeaderBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        communityName={activeCommunity.name}
        communityCode={activeCommunity.code}
        currentUser={currentUser}
        currentUserRole={currentUserRole}
        unreadNotifCount={unreadNotifCount}
        onOpenNotifications={() => setNotifDrawerOpen(true)}
        onLogout={() => void handleLogout()}
        onBackToHub={() => {
          setActiveCommunityId(null);
          setSelectedJuzNumber(null);
        }}
        reminderCount={evaluation.candidates.length}
        isReminderAlert={evaluation.isReminderDay && evaluation.candidates.length > 0}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="main-content">
        <div className="container">
          {missingPhoneBanner}
          {pushSupported && !pushSubscribed && !pushPromptDismissed && (
            <div className="notice-banner" role="region" aria-label="Activer les notifications Push" style={{ marginBottom: 14 }}>
              <div className="notice-left">
                <BellRing size={19} style={{ flexShrink: 0 }} />
                <div className="notice-text">
                  <strong>Active les rappels Push pour ne pas oublier tes juz</strong>
                  <span>Reçois une alerte directement sur ton téléphone les jours de rappel.</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  disabled={pushBusy}
                  onClick={() => void handleTogglePushSubscription()}
                >
                  {pushBusy ? 'Activation...' : 'Activer'}
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={handleDismissPushPrompt}
                >
                  Plus tard
                </button>
              </div>
            </div>
          )}
          <CycleBanner
            communityName={activeCommunity.name}
            communityCode={activeCommunity.code}
            roundNumber={activeCommunity.roundNumber}
            startDateId={activeCommunity.currentWeekId}
            durationDays={activeCommunity.durationDays}
            reminderSettings={activeCommunity.reminderSettings}
            effectiveNow={effectiveNow}
            activeDayOfWeek={activeDayIndex}
            isSimulated={simulatedDayOffset !== null}
            isAdmin={currentUserIsAdmin}
            completedCount={completedCount}
            assignedCount={assignedCount}
            availableCount={availableCount}
            onOpenCloseRound={() => setCloseModalOpen(true)}
            onCopyCode={() =>
              handleCopyText(activeCommunity.code, `Code « ${activeCommunity.code} » copié.`)
            }
          />

          {activeTab === 'board' && closingSummary && (
            <div className="action-card is-closing" role="region" aria-label="Bilan de clôture">
              <div className="action-card-head">
                <Award size={22} color="var(--gold)" style={{ flexShrink: 0 }} />
                <div className="action-card-body">
                  <strong>
                    {closingSummary.isComplete
                      ? `Alhamdulillah ! Khatm complet (30 / 30)`
                      : `Jour de clôture : ${closingSummary.completedCount} / 30 juz validés`}
                  </strong>
                  <span>
                    {closingSummary.thankedReaders.length > 0
                      ? `Merci à ${closingSummary.thankedReaders
                          .slice(0, 5)
                          .map((r) => r.name)
                          .join(', ')}${closingSummary.thankedReaders.length > 5 ? '…' : ''}.`
                      : 'Le bilan de ce tour est prêt à partager sur WhatsApp.'}
                  </span>
                </div>
              </div>
              <div className="action-card-btns" style={{ flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() =>
                    handleCopyText(closingSummary.whatsappText, 'Bilan copié pour WhatsApp.')
                  }
                >
                  <Copy size={14} />
                  <span>Copier le bilan</span>
                </button>
                <a
                  href={closingSummary.whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-whatsapp btn-sm"
                >
                  <MessageCircle size={14} />
                  <span>Partager WhatsApp</span>
                </a>
                {currentUserIsAdmin && (
                  <button
                    type="button"
                    className="btn-gold btn-sm"
                    onClick={() => setCloseModalOpen(true)}
                  >
                    Ouvrir le tour #{activeCommunity.roundNumber + 1}
                  </button>
                )}
              </div>
            </div>
          )}

          {activeTab === 'board' && showReleaseQuestion && (
            <div className="action-card is-friday" role="region" aria-label="Suggestion de libération">
              <div className="action-card-body">
                <strong>Suggestion de libération : peux-tu terminer avant {evaluation.closingDateLabel} ?</strong>
                <span>
                  Si tu ne peux pas terminer {formatJuzList(myUnconfirmedFriday.map((a) => a.juzNumber))}, libère-le pour notifier les autres lecteurs.
                </span>
              </div>
              <div className="action-card-list">
                {myUnconfirmedFriday.map((a) => (
                  <div key={a.juzNumber} className="action-card-row">
                    <strong className="tabular">Juz {a.juzNumber}</strong>
                    <div className="action-card-btns">
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => void handleConfirmFriday(a.juzNumber)}
                      >
                        Oui, je le lis
                      </button>
                      <button
                        type="button"
                        className="btn-danger-ghost btn-sm"
                        onClick={() => void handleReleaseJuz(a.juzNumber, true)}
                      >
                        Non, libérer
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'board' && showSolidarityOffer && (
            <div className="action-card is-help" role="region" aria-label="Proposition d'entraide">
              <div className="action-card-head">
                <HandHeart size={20} color="var(--emerald)" style={{ flexShrink: 0 }} />
                <div className="action-card-body">
                  <strong>
                    {myFinishedAll
                      ? `Alhamdulillah ${currentUser.name}, tu as fini ta lecture !`
                      : `Entraide : ${evaluation.releasedForHelpJuz.length} juz libéré${evaluation.releasedForHelpJuz.length > 1 ? 's' : ''}`}
                  </strong>
                  <span>
                    {(() => {
                      const raw = formatJuzList(evaluation.releasedForHelpJuz.map((a) => a.juzNumber));
                      return raw ? raw[0].toUpperCase() + raw.slice(1) : '';
                    })()}{' '}
                    {evaluation.releasedForHelpJuz.length > 1 ? 'sont disponibles' : 'est disponible'} avant {evaluation.closingDateLabel}. Veux-tu aider le groupe ?
                  </span>
                </div>
              </div>
              <div className="action-card-chips">
                {evaluation.releasedForHelpJuz.map((a) => (
                  <button
                    key={a.juzNumber}
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => void handleQuickTakeJuz(a.juzNumber)}
                  >
                    Reprendre Juz {a.juzNumber}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'board' &&
            !showReleaseQuestion &&
            (evaluation.stage === 'remind_all' || evaluation.stage === 'pending') &&
            evaluation.candidates.length > 0 && (
              <div className="notice-banner" role="status">
                <div className="notice-left">
                  <BellRing size={19} style={{ flexShrink: 0 }} />
                  <div className="notice-text">
                    <strong>{evaluation.headline}</strong>
                    <span>{evaluation.description}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-amber"
                  onClick={() => setActiveTab('reminders')}
                >
                  Voir les rappels
                </button>
              </div>
            )}

          {activeTab === 'board' && (
            <JuzBoard
              assignments={activeCommunity.assignments}
              usersById={usersById}
              currentUserId={currentUser.id}
              isAdmin={currentUserIsAdmin}
              filter={filter}
              onFilterChange={setFilter}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              isReminderDay={evaluation.isReminderDay}
              onToggleComplete={(num) => void handleToggleComplete(num)}
              onLockedAttempt={handleLockedAttempt}
              onQuickTakeJuz={(num) => void handleQuickTakeJuz(num)}
              onSelectJuz={(num) => setSelectedJuzNumber(num)}
              onOpenClaimModal={() => setClaimModal({ open: true, readerId: currentUser.id })}
            />
          )}

          <Suspense fallback={<div className="panel empty-state"><span>Chargement...</span></div>}>
            {activeTab === 'participants' && (
              <ParticipantsView
                community={activeCommunity}
                users={communityMembers}
                currentUserId={currentUser.id}
                isAdmin={currentUserIsAdmin}
                assignments={activeCommunity.assignments}
                communityName={activeCommunity.name}
                weekId={activeCommunity.currentWeekId}
                durationDays={activeCommunity.durationDays}
                stage={evaluation.stage}
                onToggleComplete={(num) => void handleToggleComplete(num)}
                onLockedAttempt={handleLockedAttempt}
                onToggleAdminRole={(uid) => void handleToggleAdminRole(uid)}
                onAddJuzForUser={(userId) => setClaimModal({ open: true, readerId: userId })}
                onOpenClaimModal={() => setClaimModal({ open: true, readerId: currentUser.id })}
                onUpdateUser={(uid, patch) => void handleUpdateUser(uid, patch)}
                onLogReminder={(u, nums, ch) => void handleLogReminder(u, nums, ch)}
                onGenerateResetCode={(u) => void handleGenerateResetCode(u)}
                onRemoveMember={(u) => void handleRemoveMember(u)}
              />
            )}

            {activeTab === 'reminders' && (
              <RemindersView
                evaluation={evaluation}
                settings={activeCommunity.reminderSettings}
                durationDays={activeCommunity.durationDays}
                simulatedDayOffset={simulatedDayOffset}
                reminderLogs={activeCommunity.reminderLogs}
                weekId={activeCommunity.currentWeekId}
                currentUserId={currentUser.id}
                isAdmin={currentUserIsAdmin}
                onSimulateDay={(dayIdx) =>
                  setSimulatedDayByComm((prev) => ({ ...prev, [activeCommunity.id]: dayIdx }))
                }
                onUpdateSettings={(patch) => void handleUpdateSettings(patch)}
                onSendInAppNotifications={(mode) => void handleSendInAppNotifications(mode)}
                onToggleUserMute={(uid) => void handleToggleUserMute(uid)}
                onConfirmReleaseDay={(num) => void handleConfirmFriday(num)}
                onReleaseJuz={(num, mark) => void handleReleaseJuz(num, mark)}
                onTakeFreedJuz={(num) => void handleQuickTakeJuz(num)}
                onLogReminder={(u, nums, ch) => void handleLogReminder(u, nums, ch)}
                onCopyText={handleCopyText}
                onTestBrowserNotification={() => void handleTestBrowserNotification()}
                cronRuns={cronRuns}
                autoRunBusy={autoRunBusy}
                onTriggerAutoReminders={() => void handleTriggerAutoReminders()}
                pushSupported={pushSupported}
                pushSubscribed={pushSubscribed}
                pushBusy={pushBusy}
                onTogglePush={() => void handleTogglePushSubscription()}
                canInstallPwa={Boolean(installPromptEvent)}
                onInstallPwa={() => void handleInstallPwa()}
              />
            )}

            {activeTab === 'history' && <HistoryView history={activeCommunity.history} />}
          </Suspense>
        </div>
      </main>

      <footer className="site-footer desktop-only">
        <div className="container footer-inner">
          <span>
            Al-Kamil · {formatDurationLabel(activeCommunity.durationDays)} · Synchronisé en temps réel
          </span>
          <span className="arabic-footer" lang="ar">
            وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا
          </span>
        </div>
      </footer>

      <Suspense fallback={null}>
        <ClaimJuzModal
          key={`claim-${claimModal.open}-${claimModal.readerId ?? 'me'}`}
          isOpen={claimModal.open}
          onClose={() => setClaimModal({ open: false, readerId: null })}
          assignments={activeCommunity.assignments}
          users={communityMembers}
          currentUserId={currentUser.id}
          isAdmin={currentUserIsAdmin}
          closingDateLabel={evaluation.closingDateLabel}
          initialReaderId={claimModal.readerId}
          onConfirmClaim={(payload) => void handleConfirmClaim(payload)}
        />

        <JuzDetailDrawer
          key={`drawer-${selectedAssignment?.juzNumber ?? 'closed'}-${selectedAssignment?.completed ? '1' : '0'}-${selectedAssignment?.halfDone ? 'h' : '0'}`}
          assignment={selectedAssignment}
          users={communityMembers}
          currentUserId={currentUser.id}
          isAdmin={currentUserIsAdmin}
          communityName={activeCommunity.name}
          weekId={activeCommunity.currentWeekId}
          durationDays={activeCommunity.durationDays}
          stage={evaluation.stage}
          onClose={() => setSelectedJuzNumber(null)}
          onToggleComplete={(num) => void handleToggleComplete(num)}
          onToggleHalfDone={(num, next) => void handleToggleHalfDone(num, next)}
          onAdminUndoValidation={(num) => void handleAdminUndoValidation(num)}
          onUpdateNote={(num, note) => void handleUpdateNote(num, note)}
          onRelease={(num, mark) => void handleReleaseJuz(num, mark)}
          onAssignUser={(num, uid) => void handleAssignUser(num, uid)}
          onConfirmFriday={(num) => void handleConfirmFriday(num)}
          onLogReminder={(u, nums, ch) => void handleLogReminder(u, nums, ch)}
        />

        <CloseRoundModal
          isOpen={closeModalOpen}
          onClose={() => setCloseModalOpen(false)}
          roundNumber={activeCommunity.roundNumber}
          weekId={activeCommunity.currentWeekId}
          durationDays={activeCommunity.durationDays}
          communityName={activeCommunity.name}
          assignments={activeCommunity.assignments}
          usersById={usersById}
          onConfirmCloseRound={(strategy) => void handleConfirmCloseRound(strategy)}
          onCopyText={handleCopyText}
        />

        <NotificationsDrawer
          isOpen={notifDrawerOpen}
          onClose={() => setNotifDrawerOpen(false)}
          notifications={notifications}
          onMarkRead={(id) => void handleMarkNotifRead(id)}
          onMarkAllRead={() => void handleMarkAllNotifRead()}
          onOpenJuzFromNotif={handleOpenJuzFromNotif}
          onQuickValidateJuz={(cid, jn, nid) => void handleQuickValidateFromNotif(cid, jn, nid)}
          pendingMineByKey={pendingMineByKey}
        />

        <SettingsModal
          key={`settings-${settingsOpen}-${activeCommunity.name}-${activeCommunity.code}-${currentUser.name}-${currentUser.phone}-${currentUser.contactEmail}-${currentUser.preferredReminderHour ?? 'd'}`}
          isOpen={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          communityName={activeCommunity.name}
          communityCode={activeCommunity.code}
          isAdmin={currentUserIsAdmin}
          currentUserName={currentUser.name}
          currentUserPhone={currentUser.phone}
          currentUserEmail={currentUser.contactEmail}
          preferredReminderHour={currentUser.preferredReminderHour}
          communityMuted={activeCommunity.mutedMemberUserIds.includes(currentUser.id)}
          onUpdateCommunityName={(name) => void handleUpdateSettings({ name })}
          onUpdateMyProfile={(name, phone, contactEmail, preferredReminderHour) =>
            void handleUpdateUser(currentUser.id, {
              name,
              phone,
              contactEmail,
              preferredReminderHour,
            })
          }
          onToggleCommunityMute={(muted) => void handleToggleCommunityMute(muted)}
          onCopyCode={() =>
            handleCopyText(activeCommunity.code, `Code « ${activeCommunity.code} » copié.`)
          }
          onCopyInviteLink={(text) =>
            handleCopyText(text, 'Lien + code d’invitation copiés.')
          }
          onSetCustomCode={(next) => void handleSetCustomCode(next)}
          onExportJson={() => {
            exportAppStateAsJson({
              version: 2,
              currentUserId: currentUser.id,
              activeCommunityId: activeCommunity.id,
              users,
              communities,
            });
            showToast('Sauvegarde JSON téléchargée.');
          }}
          onLogout={() => void handleLogout()}
          pushSupported={pushSupported}
          pushSubscribed={pushSubscribed}
          pushBusy={pushBusy}
          onTogglePush={() => void handleTogglePushSubscription()}
          canInstallPwa={Boolean(installPromptEvent)}
          onInstallPwa={() => void handleInstallPwa()}
        />
      </Suspense>

      {resetCodeModal && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-code-title"
          onClick={() => setResetCodeModal(null)}
        >
          <div className="modal-panel" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 id="reset-code-title" className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <KeyRound size={18} color="var(--emerald)" />
                  <span>Code de réinitialisation</span>
                </h2>
                <p className="modal-sub">Pour {resetCodeModal.targetName} · valable 15 min</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setResetCodeModal(null)}
                aria-label="Fermer"
              >
                <X size={18} />
              </button>
            </div>
            <div
              className="tabular"
              style={{
                textAlign: 'center',
                fontSize: '2rem',
                fontWeight: 800,
                letterSpacing: '0.22em',
                padding: '18px 12px',
                borderRadius: 14,
                background: 'var(--emerald-soft)',
                color: 'var(--emerald)',
                marginBottom: 14,
              }}
            >
              {resetCodeModal.code}
            </div>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginBottom: 16 }}>
              Envoie ce code à {resetCodeModal.targetName} sur WhatsApp. Il lui suffit de cliquer sur « Mot de passe oublié ? (code Admin) » sur l’écran de connexion.
            </p>
            <div className="closing-share-actions">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => handleCopyText(resetCodeModal.code, 'Code copié.')}
              >
                <Copy size={14} />
                <span>Copier le code</span>
              </button>
              {resetCodeModal.targetPhone && (
                <a
                  href={buildWhatsAppUrl(
                    resetCodeModal.targetPhone,
                    `Salam ${resetCodeModal.targetName}, voici ton code temporaire Al-Kamil pour changer ton mot de passe (valable 15 min) : ${resetCodeModal.code}\nSur l'écran de connexion : https://al-kamil-mocha.vercel.app`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-whatsapp btn-sm"
                >
                  <MessageCircle size={14} />
                  <span>Envoyer sur WhatsApp</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {toasts.length > 0 && (
        <div className="toast-container" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.tone === 'gold' ? 'is-gold' : ''}`}>
              <CheckCircle2
                size={16}
                color={t.tone === 'gold' ? '#E5C885' : t.tone === 'error' ? '#f87171' : '#6ED4AE'}
              />
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
