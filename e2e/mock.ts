import { expect, test as base, type Page, type Route } from '@playwright/test';

/** Serveur Supabase simulé en mémoire. Toutes les personnes et tous les numéros sont fictifs. */

type Row = Record<string, unknown>;

export const ME = 'u-moi';
export const NOW = '2026-12-23T10:30:00Z'; // un mercredi, 4e jour d'un cycle démarré dimanche

export interface Db {
  kamil_communities: Row[];
  kamil_members: Row[];
  kamil_juz_assignments: Row[];
  kamil_logs: Row[];
  kamil_archived_rounds: Row[];
  kamil_notifications: Row[];
  kamil_cron_runs: Row[];
  kamil_push_subscriptions: Row[];
  profiles: Row[];
}

export interface Mock {
  db: Db;
  calls: { method: string; path: string; body: unknown }[];
  /** Requêtes sorties vers un hôte non prévu : doit rester vide. */
  leaks: string[];
  superAdmin: boolean;
  /** Fait échouer les chemins qui contiennent cette chaîne. */
  failOn: string | null;
  /** Simule un refus RLS : l'écriture « réussit » mais ne touche aucune ligne. */
  denyWrites: boolean;
}

const profile = (id: string, name: string, phone: string, extra: Row = {}): Row => ({
  id, name, phone, contact_email: '', reminders_muted: false, preferred_reminder_hour: null,
  email_opt_in: true, push_opt_in: true, created_at: '2026-11-01T08:00:00Z', ...extra,
});

export const juzRow = (community_id: string, juz_number: number, extra: Row = {}): Row => ({
  community_id, juz_number, user_id: null, assigned_at: null, completed: false, completed_at: null,
  completed_by_user_id: null, note: '', friday_confirmed: null, half_done: false,
  released_for_help: false, released_by_name: null, updated_at: NOW, ...extra,
});

export const communityRow = (id: string, extra: Row = {}): Row => ({
  id, name: 'Khatm Famille Teranga', description: 'Lecture hebdomadaire en famille', code: 'TERANGA',
  created_by_user_id: ME, round_number: 4, current_week_id: '2026-12-20', duration_days: 7,
  start_day_of_week: 0, reminder_days: [3, 4], remind_all_days: [], release_suggestion_day: 5,
  reminders_enabled: true, wednesday_enabled: true, thursday_enabled: true, friday_deadline_enabled: true,
  reminder_hour: 9, email_reminders_enabled: false, push_reminders_enabled: true,
  auto_release_enabled: false, auto_release_hour: 20, max_juz_per_user: null,
  created_at: '2026-11-20T08:00:00Z', ...extra,
});

export function seed(): Db {
  const c = 'c-1';
  const done = (user_id: string): Row => ({
    user_id, assigned_at: '2026-12-20T09:00:00Z', completed: true,
    completed_at: '2026-12-22T19:15:00Z', completed_by_user_id: user_id,
  });
  const taken = (user_id: string): Row => ({ user_id, assigned_at: '2026-12-20T09:00:00Z' });
  const plan: Record<number, Row> = {
    1: done('u-awa'), 2: done('u-awa'), 3: done('u-awa'), 4: { ...taken(ME), half_done: true }, 5: taken(ME),
    6: done(ME), 7: taken('u-ibou'), 8: taken('u-ibou'), 9: done('u-fatou'), 10: taken('u-long'),
    11: { ...taken('u-ibou'), friday_confirmed: true }, 12: { released_for_help: true, released_by_name: 'Moussa' },
    13: done('u-fatou'), 14: taken('u-muet'), 15: done('u-awa'), 20: taken('u-parti'),
  };
  return {
    profiles: [
      profile(ME, 'Aminata Exemple', '+221770000001'),
      profile('u-awa', 'Awa Test', '+221770000002'),
      profile('u-ibou', 'Ibou Test', '+221770000003'),
      profile('u-fatou', 'Fatou Test', '+221770000004'),
      profile('u-long', 'Mouhamadou Moustapha Abdoulaye Ndiaye-Diop', ''),
      profile('u-muet', 'Khady Pause', '+221770000006', { reminders_muted: true }),
    ],
    kamil_communities: [
      communityRow(c),
      communityRow('c-2', {
        name: 'Cercle du mois', description: '', code: 'MOIS30', created_by_user_id: 'u-awa', duration_days: 30,
        current_week_id: '2026-12-06', round_number: 2, remind_all_days: [1], reminder_days: [1, 3],
      }),
    ],
    kamil_members: [
      { community_id: c, user_id: ME, role: 'admin', reminders_muted: false },
      ...['u-awa', 'u-ibou', 'u-fatou', 'u-long', 'u-muet'].map((user_id) => ({
        community_id: c, user_id, role: 'guest', reminders_muted: false,
      })),
      { community_id: 'c-2', user_id: 'u-awa', role: 'admin', reminders_muted: false },
      { community_id: 'c-2', user_id: ME, role: 'guest', reminders_muted: false },
    ],
    kamil_juz_assignments: [
      ...Array.from({ length: 30 }, (_, i) => juzRow(c, i + 1, plan[i + 1])),
      ...Array.from({ length: 30 }, (_, i) =>
        juzRow('c-2', i + 1, i < 6 ? done('u-awa') : i < 9 ? taken('u-awa') : {})
      ),
    ],
    kamil_logs: [
      { id: 'l-1', community_id: c, week_id: '2026-12-20', user_id: 'u-ibou', user_name: 'Ibou Test', juz_numbers: [7, 8], sent_at: '2026-12-22T09:00:00Z', channel: 'whatsapp', stage: 'general', detail: null },
    ],
    kamil_archived_rounds: [
      {
        id: 'a-3', community_id: c, round_number: 3, week_id: '2026-12-13', start_date: '2026-12-13', end_date: '2026-12-19',
        closed_at: '2026-12-19T20:00:00Z', completed_count: 30, assigned_count: 30, participants_count: 3,
        readers_summary: [
          { name: 'Aminata Exemple', juzNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], completedCount: 10 },
          { name: 'Awa Test', juzNumbers: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20], completedCount: 10 },
          { name: 'Ibou Test', juzNumbers: [21, 22, 23, 24, 25, 26, 27, 28, 29, 30], completedCount: 10 },
        ],
        assignments_snapshot: [],
      },
      {
        id: 'a-2', community_id: c, round_number: 2, week_id: '2026-12-06', start_date: '2026-12-06', end_date: '2026-12-12',
        closed_at: '2026-12-12T20:00:00Z', completed_count: 24, assigned_count: 28, participants_count: 4,
        readers_summary: [{ name: 'Awa Test', juzNumbers: [1, 2, 3], completedCount: 3 }], assignments_snapshot: [],
      },
    ],
    kamil_notifications: [
      { id: 'n-1', community_id: c, user_id: ME, type: 'reminder', title: 'Rappel : Juz 4, 5', body: 'Khatm Famille Teranga : il te reste Juz 4, 5.', juz_number: 4, read_at: null, created_at: '2026-12-23T09:00:00Z' },
      { id: 'n-2', community_id: c, user_id: ME, type: 'juz_available', title: 'Entraide : 1 juz disponible', body: 'Juz 12 libre dans Khatm Famille Teranga.', juz_number: 12, read_at: null, created_at: '2026-12-22T09:00:00Z' },
    ],
    kamil_cron_runs: [
      { id: 'r-1', community_id: c, week_id: '2026-12-20', run_date: '2026-12-23', mode: 'pending', in_app_sent: 3, push_sent: 2, whatsapp_sent: 0, created_at: '2026-12-23T09:00:05Z' },
    ],
    kamil_push_subscriptions: [],
  };
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

const SESSION_USER = {
  id: ME, aud: 'authenticated', role: 'authenticated', email: 'p221770000001@phone.alkamil.app',
  user_metadata: { full_name: 'Aminata Exemple', phone: '+221770000001' }, app_metadata: {},
  created_at: '2026-11-01T08:00:00Z',
};

function session() {
  const exp = Math.floor(Date.parse('2027-06-01T00:00:00Z') / 1000);
  const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return {
    access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: ME, exp, role: 'authenticated' })}.${part('x')}`,
    refresh_token: 'jeton-de-test', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: SESSION_USER,
  };
}

function matches(row: Row, params: URLSearchParams): boolean {
  for (const [key, raw] of params) {
    if (['select', 'order', 'limit', 'columns', 'on_conflict'].includes(key)) continue;
    const [op, ...rest] = raw.split('.');
    const value = rest.join('.');
    if (op === 'eq' && String(row[key]) !== value) return false;
    if (op === 'is' && value === 'null' && row[key] != null) return false;
  }
  return true;
}

class SqlError extends Error {}

function rpc(mock: Mock, name: string, args: Record<string, never>): unknown {
  const { db } = mock;
  const a = args as Record<string, unknown>;
  const cid = a.p_community_id;
  const juz = () => db.kamil_juz_assignments.filter((r) => r.community_id === cid);
  const community = () => db.kamil_communities.find((r) => r.id === cid)!;
  const free: Row = { user_id: null, completed: false, completed_at: null, completed_by_user_id: null, half_done: false, friday_confirmed: null, note: '' };
  switch (name) {
    case 'kamil_get_visible_profiles': return db.profiles;
    case 'kamil_is_super_admin': return mock.superAdmin;
    case 'kamil_get_vapid_public_key': return 'cle';
    case 'claim_kamil_juz': {
      const rows = juz().filter((r) => (a.p_juz_numbers as number[]).includes(r.juz_number as number));
      if (rows.some((r) => r.user_id)) throw new SqlError('Ce juz vient d’être pris par un autre lecteur.');
      for (const r of rows) Object.assign(r, free, { user_id: a.p_target_user_id ?? ME, assigned_at: NOW, released_for_help: false, released_by_name: null });
      return null;
    }
    case 'release_kamil_juz': {
      const row = juz().find((r) => r.juz_number === a.p_juz_number)!;
      Object.assign(row, free, { released_for_help: a.p_mark_for_help, released_by_name: 'Aminata Exemple' });
      return null;
    }
    case 'admin_undo_juz_validation':
      Object.assign(juz().find((r) => r.juz_number === a.p_juz_number)!, { completed: false, completed_at: null });
      return null;
    case 'close_kamil_round': {
      const c = community();
      c.round_number = (c.round_number as number) + 1;
      c.current_week_id = '2026-12-27';
      for (const r of juz()) Object.assign(r, a.p_strategy === 'reset' ? free : { completed: false, completed_at: null, half_done: false });
      return c.round_number;
    }
    case 'create_kamil_community': {
      const id = `c-${db.kamil_communities.length + 1}`;
      db.kamil_communities.unshift(communityRow(id, {
        name: a.p_name, description: a.p_description, duration_days: a.p_duration_days, code: 'NOUVEAU', round_number: 1,
        reminder_days: a.p_reminder_days, remind_all_days: a.p_remind_all_days, release_suggestion_day: a.p_release_suggestion_day,
      }));
      db.kamil_members.push({ community_id: id, user_id: ME, role: 'admin', reminders_muted: false });
      for (let n = 1; n <= 30; n++) db.kamil_juz_assignments.push(juzRow(id, n));
      return id;
    }
    case 'join_kamil_by_code': {
      if (a.p_code === 'AMIS99') {
        db.kamil_communities.unshift(communityRow('c-9', { name: 'Khatm des amis', code: 'AMIS99', created_by_user_id: 'u-awa' }));
        db.kamil_members.push({ community_id: 'c-9', user_id: 'u-awa', role: 'admin', reminders_muted: false }, { community_id: 'c-9', user_id: ME, role: 'guest', reminders_muted: false });
        for (let n = 1; n <= 30; n++) db.kamil_juz_assignments.push(juzRow('c-9', n));
        return 'c-9';
      }
      const c = db.kamil_communities.find((r) => r.code === a.p_code);
      if (!c) throw new SqlError('Code d’invitation introuvable.');
      return c.id;
    }
    case 'toggle_kamil_admin_role': {
      const m = db.kamil_members.find((r) => r.community_id === cid && r.user_id === a.p_target_user_id)!;
      m.role = m.role === 'admin' ? 'guest' : 'admin';
      return m.role;
    }
    case 'remove_kamil_member': {
      db.kamil_members = db.kamil_members.filter((r) => !(r.community_id === cid && r.user_id === a.p_target_user_id));
      const mine = juz().filter((r) => r.user_id === a.p_target_user_id && !r.completed);
      for (const r of mine) Object.assign(r, free);
      return mine.length;
    }
    case 'set_kamil_custom_code': community().code = a.p_new_code; return a.p_new_code;
    case 'send_kamil_reminder_notifications': return 3;
    case 'kamil_superadmin_overview':
      return {
        totalUsers: 6, totalCommunities: 2, totalPushSubscriptions: 3, lastCronAt: '2026-12-23T09:00:05Z', isPrimary: true,
        communities: db.kamil_communities.map((c) => ({
          id: c.id, name: c.name, code: c.code, roundNumber: c.round_number, durationDays: c.duration_days, createdAt: c.created_at,
          creatorName: 'Aminata Exemple', creatorPhone: '+221770000001', membersCount: 6, completedCount: 7, assignedCount: 15,
          endDate: '2026-12-26', lastActivityAt: NOW,
        })),
        audit: [{ action: 'reset_code', label: 'Code généré pour Ibou Test', at: '2026-12-21T10:00:00Z' }],
      };
    case 'kamil_superadmin_members':
      return [{ userId: 'u-awa', name: 'Awa Test', role: 'guest', assignedCount: 4, completedCount: 4 }];
    case 'kamil_superadmin_users':
      return db.profiles.map((p) => ({ id: p.id, name: p.name, createdAt: p.created_at, lastSignInAt: NOW, khatmCount: 1, adminCount: 0, hasPush: false, isSuperAdmin: p.id === ME }));
    case 'kamil_superadmin_reset_requests':
      return [{ userId: 'u-ibou', name: 'Ibou Test', phone: '+221770000003', createdAt: NOW }];
    case 'kamil_superadmin_reset_code': return { code: '123456', targetName: 'Ibou Test', targetPhone: '+221770000003' };
    case 'kamil_superadmin_set_backup': return null;
    case 'kamil_superadmin_delete_community':
      db.kamil_communities = db.kamil_communities.filter((c) => c.id !== cid);
      return null;
  }
  throw new SqlError(`RPC non simulée : ${name}`);
}

async function handle(mock: Mock, route: Route): Promise<void> {
  const req = route.request();
  const url = new URL(req.url());
  const json = (body: unknown, status = 200) =>
    route.fulfill({ status, headers: CORS, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });

  let body: unknown = null;
  try { body = req.postDataJSON(); } catch { /* corps vide */ }
  mock.calls.push({ method: req.method(), path: url.pathname, body });
  if (mock.failOn && url.pathname.includes(mock.failOn)) return json({ message: 'Service indisponible' }, 500);

  if (url.pathname === '/auth/v1/token') {
    const creds = body as { password?: string } | null;
    return creds?.password === 'mauvais-mdp'
      ? json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400)
      : json(session());
  }
  if (url.pathname === '/auth/v1/user') return json(SESSION_USER);
  if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: CORS });
  if (url.pathname.startsWith('/functions/v1/auto-reminders')) {
    return json({ ok: true, whatsappConfigured: false, pushReady: true, results: [{ communityId: 'c-1', mode: 'pending', inApp: 3, pushed: 2, wa: 0 }] });
  }
  if (url.pathname.startsWith('/functions/v1/')) return json({ ok: true });

  const rpcName = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
  if (rpcName) {
    try { return await json(rpc(mock, rpcName, (body ?? {}) as Record<string, never>)); }
    catch (err) { return json({ message: (err as Error).message, code: 'P0001' }, 400); }
  }

  const table = url.pathname.match(/^\/rest\/v1\/(\w+)$/)?.[1];
  const rows = table === 'kamil_profiles' ? mock.db.profiles : mock.db[table as keyof Db];
  if (!rows) return json({ message: `Table non simulée : ${url.pathname}` }, 404);
  const wantsRows = (req.headers()['prefer'] ?? '').includes('return=representation');
  if (req.method() === 'GET') {
    let found = rows.filter((r) => matches(r, url.searchParams));
    const order = url.searchParams.get('order')?.split('.');
    if (order) {
      const [key, dir] = order;
      found = [...found].sort((x, y) => (dir === 'desc' ? -1 : 1) * (x[key]! < y[key]! ? -1 : x[key]! > y[key]! ? 1 : 0));
    }
    // PostgREST plafonne à 1000 lignes
    const range = req.headers()['range'];
    const offset = Number(url.searchParams.get('offset') ?? range?.split('-')[0] ?? 0);
    const limit = Math.min(1000, Number(url.searchParams.get('limit') ?? 1000));
    return json(found.slice(offset, offset + limit));
  }
  if (req.method() === 'PATCH') {
    const found = mock.denyWrites ? [] : rows.filter((r) => matches(r, url.searchParams));
    for (const r of found) {
      Object.assign(r, body);
      if (table === 'kamil_juz_assignments' && 'completed' in (body as Row)) {
        r.completed_at = r.completed ? NOW : null;
        r.completed_by_user_id = r.completed ? ME : null;
      }
    }
    return wantsRows ? json(found) : route.fulfill({ status: 204, headers: CORS });
  }
  if (req.method() === 'POST') {
    rows.push({ id: `new-${rows.length}`, sent_at: NOW, detail: null, ...(body as Row) });
    return route.fulfill({ status: 201, headers: CORS });
  }
  return route.fulfill({ status: 204, headers: CORS });
}

export async function install(page: Page, opts: { signedIn?: boolean; now?: string } = {}): Promise<Mock> {
  const mock: Mock = { db: seed(), calls: [], leaks: [], superAdmin: false, failOn: null, denyWrites: false };
  await page.clock.setFixedTime(new Date(opts.now ?? NOW));
  await page.routeWebSocket(/.*/, () => { /* temps réel muet */ });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://127.0.0.1:5199' || url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
    if (url.origin === 'http://127.0.0.1:54321') return handle(mock, route);
    mock.leaks.push(url.href);
    return route.abort();
  });
  if (opts.signedIn !== false) {
    await page.addInitScript((s) => {
      if (window.sessionStorage.getItem('deja-initialise')) return;
      window.sessionStorage.setItem('deja-initialise', '1');
      window.localStorage.setItem('sb-127-auth-token', s);
      window.localStorage.setItem('al_kamil_push_prompt_dismissed_at', String(Date.now()));
    }, JSON.stringify(session()));
  }
  return mock;
}

/** Le serveur simulé est toujours installé, la personne connectée sauf `signedIn: false` ; toute fuite réseau ou erreur JS fait échouer le test. */
export const test = base.extend<{ mock: Mock; signedIn: boolean }>({
  signedIn: [true, { option: true }],
  mock: [async ({ page, signedIn }, provide) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const mock = await install(page, { signedIn });
    await provide(mock);
    expect(mock.leaks, 'aucun appel vers un hôte extérieur').toEqual([]);
    expect(errors, 'aucune erreur JavaScript').toEqual([]);
  }, { auto: true }],
});
export { expect };
