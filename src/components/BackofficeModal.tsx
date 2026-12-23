import { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  MessageCircle,
  Search,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  apiFetchSuperAdminOverview,
  apiSuperAdminDeleteCommunity,
  apiSuperAdminMembers,
  apiSuperAdminResetCode,
  apiSuperAdminResetRequests,
  apiSuperAdminSetBackup,
  type ResetCodeResult,
  type SuperAdminResetRequest,
  apiSuperAdminUsers,
  type SuperAdminCommunityRow,
  type SuperAdminMember,
  type SuperAdminOverview,
  type SuperAdminUser,
} from '../services/kamilApi';
import { toDateId } from '../utils/cycle';
import { buildWhatsAppUrl } from '../utils/reminders';
import { useDialog } from '../utils/useDialog';

interface BackofficeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDeleted: (name: string) => void;
  onError: (msg: string) => void;
  /** Proposé quand cet appareil ne reçoit pas encore les alertes. */
  canEnablePush: boolean;
  pushBusy: boolean;
  onEnablePush: () => void;
}

type Tab = 'khatms' | 'users' | 'audit';
type Sort = 'recent' | 'activity' | 'members' | 'name';

const INACTIVE_AFTER_MS = 14 * 86400000;

/** Les erreurs Supabase sont de simples objets, pas des instances d'Error. */
function errorText(err: unknown, fallback: string): string {
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : fallback;
}

function frDate(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleDateString('fr-FR') : 'jamais';
}

// Fonction stable : React ne la rappelle pas à chaque rendu
function scrollIntoViewOnMount(el: HTMLElement | null) {
  el?.scrollIntoView({ block: 'nearest' });
}

export function BackofficeModal({
  isOpen,
  onClose,
  onDeleted,
  onError,
  canEnablePush,
  pushBusy,
  onEnablePush,
}: BackofficeModalProps) {
  const [data, setData] = useState<SuperAdminOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [openedAt, setOpenedAt] = useState(0);
  const [tab, setTab] = useState<Tab>('khatms');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [users, setUsers] = useState<SuperAdminUser[] | null>(null);
  const [usersError, setUsersError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [members, setMembers] = useState<Record<string, SuperAdminMember[]>>({});
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetCode, setResetCode] = useState<ResetCodeResult | null>(null);
  const [requests, setRequests] = useState<SuperAdminResetRequest[]>([]);
  const [copied, setCopied] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetchSuperAdminOverview();
      // Absent tant que la migration 20261224 n'est pas appliquée
      setRequests(await apiSuperAdminResetRequests().catch(() => []));
      setData(res);
      setOpenedAt(Date.now());
      setFailed(false);
    } catch (err) {
      setFailed(true);
      onError(errorText(err, 'Erreur de chargement du back-office.'));
    }
  }, [onError]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => void loadOverview(), 0);
    return () => window.clearTimeout(timer);
  }, [isOpen, loadOverview]);
  const panelRef = useDialog<HTMLDivElement>(isOpen, onClose);

  if (!isOpen) return null;

  const needle = query.trim().toLocaleLowerCase('fr');
  const matches = (...values: string[]) =>
    !needle || values.some((v) => v.toLocaleLowerCase('fr').includes(needle));
  const today = toDateId(new Date(openedAt));

  const sorters: Record<Sort, (a: SuperAdminCommunityRow, b: SuperAdminCommunityRow) => number> = {
    recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
    activity: (a, b) => (b.lastActivityAt ?? '').localeCompare(a.lastActivityAt ?? ''),
    members: (a, b) => b.membersCount - a.membersCount,
    name: (a, b) => a.name.localeCompare(b.name, 'fr'),
  };
  const communities = (data?.communities ?? [])
    .filter((c) => matches(c.name, c.code, c.creatorName))
    .sort(sorters[sort]);

  const openUsersTab = async () => {
    setTab('users');
    setQuery('');
    try {
      setUsers(await apiSuperAdminUsers());
      setUsersError('');
    } catch (err) {
      setUsersError(errorText(err, 'Liste des comptes indisponible.'));
    }
  };

  const toggleMembers = async (id: string) => {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    try {
      const list = await apiSuperAdminMembers(id);
      setMembers((prev) => ({ ...prev, [id]: list }));
    } catch (err) {
      setOpenId(null);
      onError(errorText(err, 'Liste des membres indisponible.'));
    }
  };

  const handleReset = async (userId: string, name: string) => {
    if (!window.confirm(`Générer un code de réinitialisation pour ${name} ?`)) return;
    setBusyId(userId);
    try {
      setResetCode(await apiSuperAdminResetCode(userId));
      setCopied(false);
      void loadOverview();
    } catch (err) {
      onError(errorText(err, 'Code impossible à générer.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      onError('Copie impossible, recopie le code à la main.');
    }
  };

  const handleBackup = async (user: SuperAdminUser) => {
    const grant = !user.isSuperAdmin;
    const question = grant
      ? `Nommer ${user.name} Super-Admin de secours ? Cette personne verra les numéros, pourra générer des codes (y compris pour ton compte) et supprimer des Khatms.`
      : `Retirer les droits Super-Admin de ${user.name} ?`;
    if (!window.confirm(question)) return;
    setBusyId(user.id);
    try {
      await apiSuperAdminSetBackup(user.id, grant);
      setUsers(await apiSuperAdminUsers());
      await loadOverview();
    } catch (err) {
      onError(errorText(err, 'Modification impossible.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    setBusyId(id);
    try {
      await apiSuperAdminDeleteCommunity(id);
      setConfirmId(null);
      onDeleted(name);
      await loadOverview();
    } catch (err) {
      onError(errorText(err, 'Suppression impossible.'));
    } finally {
      setBusyId(null);
    }
  };

  const stats = data
    ? [
        { label: 'Comptes', value: data.totalUsers, Icon: Users },
        { label: 'Khatms', value: data.totalCommunities, Icon: BookOpen },
        { label: 'Appareils Push', value: data.totalPushSubscriptions, Icon: BellRing },
      ]
    : [];

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backoffice-title"
      onClick={onClose}
    >
      <div ref={panelRef} tabIndex={-1} className="modal-panel" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="backoffice-title" className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Shield size={18} color="var(--emerald)" />
              <span>Back-office Super-Admin</span>
            </h2>
            <p className="modal-sub">
              Supervision de la plateforme. Les numéros affichés servent à contacter les personnes : garde-les pour toi.
              {data?.lastCronAt ? ` Dernier rappel automatique le ${frDate(data.lastCronAt)}.` : ''}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        {!data ? (
          <div className="empty-state" style={{ padding: '24px 12px' }}>
            <span>{failed ? 'Chargement impossible.' : 'Chargement des statistiques…'}</span>
            {failed && (
              <button type="button" className="btn-secondary btn-sm" onClick={() => void loadOverview()}>
                Réessayer
              </button>
            )}
          </div>
        ) : (
          <div className="stack" style={{ gap: 12 }}>
            {canEnablePush && (
              <div className="settings-section-card">
                <div className="setting-label">Alertes désactivées sur cet appareil</div>
                <div className="setting-hint" style={{ marginBottom: 8 }}>
                  Sans elles, tu n’es pas prévenu quand quelqu’un demande un code. Sur iPhone, installe d’abord
                  l’application sur l’écran d’accueil.
                </div>
                <button type="button" className="btn-primary btn-sm" disabled={pushBusy} onClick={onEnablePush}>
                  <BellRing size={13} />
                  <span>{pushBusy ? 'Activation…' : 'Activer les alertes'}</span>
                </button>
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
              {stats.map(({ label, value, Icon }) => (
                <div key={label} className="settings-section-card" style={{ textAlign: 'center', padding: '12px 10px' }}>
                  <Icon size={16} color="var(--emerald)" style={{ marginBottom: 4 }} />
                  <div className="tabular" style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                    {value}
                  </div>
                  <div className="setting-hint">{label}</div>
                </div>
              ))}
            </div>

            {requests.length > 0 && (
              <div className="settings-section-card">
                <div className="setting-label">Mot de passe oublié ({requests.length})</div>
                <div className="exempt-list" style={{ marginTop: 6 }}>
                  {requests.map((r) => (
                    <div key={r.userId} className="exempt-row">
                      <span>
                        <strong>{r.name}</strong> · {r.phone} · {new Date(r.createdAt).toLocaleString('fr-FR')}
                      </span>
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        disabled={busyId === r.userId}
                        onClick={() => void handleReset(r.userId, r.name)}
                      >
                        <KeyRound size={13} />
                        <span>Générer le code</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="segmented">
              <button
                type="button"
                aria-pressed={tab === 'khatms'}
                className={`seg-btn ${tab === 'khatms' ? 'is-active' : ''}`}
                onClick={() => {
                  setTab('khatms');
                  setQuery('');
                }}
              >
                Khatms
              </button>
              <button
                type="button"
                aria-pressed={tab === 'users'}
                className={`seg-btn ${tab === 'users' ? 'is-active' : ''}`}
                onClick={() => void openUsersTab()}
              >
                Comptes
              </button>
              <button
                type="button"
                aria-pressed={tab === 'audit'}
                className={`seg-btn ${tab === 'audit' ? 'is-active' : ''}`}
                onClick={() => setTab('audit')}
              >
                Journal
              </button>
            </div>

            {tab !== 'audit' && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <Search size={15} aria-hidden="true" />
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 160 }}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={tab === 'khatms' ? 'Nom, code ou créateur' : 'Nom du compte'}
                  aria-label="Rechercher"
                />
                {tab === 'khatms' && (
                  <select
                    className="input"
                    style={{ width: 'auto' }}
                    value={sort}
                    onChange={(e) => setSort(e.target.value as Sort)}
                    aria-label="Trier"
                  >
                    <option value="recent">Plus récents</option>
                    <option value="activity">Dernière activité</option>
                    <option value="members">Plus de membres</option>
                    <option value="name">Nom</option>
                  </select>
                )}
              </div>
            )}

            {resetCode && (
              <div
                className="settings-section-card"
                role="status"
                key={resetCode.code}
                ref={scrollIntoViewOnMount}
              >
                <div className="setting-label">Code pour {resetCode.targetName}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <strong className="tabular" style={{ fontSize: '1.4rem', letterSpacing: '0.12em' }}>
                    {resetCode.code}
                  </strong>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => void handleCopy(resetCode.code)}>
                    <Copy size={13} />
                    <span>{copied ? 'Copié' : 'Copier'}</span>
                  </button>
                  {resetCode.targetPhone && (
                    <a
                      className="btn-whatsapp btn-sm"
                      target="_blank"
                      rel="noopener noreferrer"
                      href={buildWhatsAppUrl(
                        resetCode.targetPhone,
                        `Salam ${resetCode.targetName}, voici ton code Al-Kamil (valable 30 min) : ${resetCode.code}\nSur l'écran de connexion, touche « Mot de passe oublié ? » : https://al-kamil-mocha.vercel.app`
                      )}
                    >
                      <MessageCircle size={13} />
                      <span>Envoyer sur WhatsApp</span>
                    </a>
                  )}
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setResetCode(null)}>
                    Masquer
                  </button>
                </div>
                <div className="setting-hint">
                  Envoie-le uniquement au numéro du compte.
                </div>
              </div>
            )}

            <div className="stack" style={{ gap: 8 }}>
              {tab === 'khatms' &&
                (communities.length === 0 ? (
                  <div className="empty-state">
                    <strong>{needle ? 'Aucun résultat' : 'Aucun Khatm sur la plateforme'}</strong>
                  </div>
                ) : (
                  communities.map((c) => {
                    const overdue = Boolean(c.endDate && c.endDate < today);
                    const inactive = Boolean(
                      c.lastActivityAt && openedAt - Date.parse(c.lastActivityAt) > INACTIVE_AFTER_MS
                    );
                    const open = openId === c.id;
                    return (
                      <div key={c.id} className="settings-section-card">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong>{c.name}</strong>
                          <span className="code-badge tabular">{c.code}</span>
                          {overdue && <span className="code-badge">Tour à clôturer</span>}
                          {inactive && <span className="code-badge">Inactif</span>}
                        </div>
                        <div className="setting-hint tabular">
                          Créé par {c.creatorName} le {frDate(c.createdAt)} · {c.membersCount} membre
                          {c.membersCount > 1 ? 's' : ''} · {c.completedCount}/30 lus
                          {c.assignedCount !== undefined ? ` · ${c.assignedCount}/30 pris` : ''} · Tour #
                          {c.roundNumber}
                          {c.lastActivityAt ? ` · Activité le ${frDate(c.lastActivityAt)}` : ''}
                        </div>
                        {c.creatorPhone && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                            <a className="setting-hint tabular" href={`tel:${c.creatorPhone}`}>
                              {c.creatorPhone}
                            </a>
                            <a
                              className="btn-whatsapp btn-sm"
                              target="_blank"
                              rel="noopener noreferrer"
                              href={buildWhatsAppUrl(
                                c.creatorPhone,
                                `Salam ${c.creatorName}, je te contacte au sujet de ton Khatm « ${c.name} » sur Al-Kamil.`
                              )}
                            >
                              <MessageCircle size={13} />
                              <span>Contacter</span>
                            </a>
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            aria-expanded={open}
                            onClick={() => void toggleMembers(c.id)}
                          >
                            {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            <span>Membres</span>
                          </button>
                          <button
                            type="button"
                            className="btn-danger-ghost btn-sm"
                            onClick={() => {
                              setConfirmId(confirmId === c.id ? null : c.id);
                              setConfirmName('');
                            }}
                          >
                            <Trash2 size={13} />
                            <span>Supprimer</span>
                          </button>
                        </div>

                        {confirmId === c.id && (
                          <div className="stack" style={{ gap: 8, marginTop: 8 }}>
                            <label className="setting-hint">
                              Suppression définitive de toutes les données. Tape « {c.name} » pour confirmer.
                              <input
                                className="input"
                                value={confirmName}
                                onChange={(e) => setConfirmName(e.target.value)}
                              />
                            </label>
                            <button
                              type="button"
                              className="btn-danger-ghost btn-sm"
                              disabled={confirmName.trim() !== c.name.trim() || busyId === c.id}
                              onClick={() => void handleDelete(c.id, c.name)}
                            >
                              {busyId === c.id ? 'Suppression…' : 'Supprimer définitivement'}
                            </button>
                          </div>
                        )}

                        {open &&
                          (members[c.id] ? (
                            <div className="exempt-list" style={{ marginTop: 8 }}>
                              {members[c.id].map((m) => (
                                <div key={m.userId} className="exempt-row">
                                  <span>
                                    <strong>{m.name}</strong>
                                    {m.role === 'admin' ? ' · Admin' : ''} · {m.completedCount}/{m.assignedCount} lus
                                  </span>
                                  <button
                                    type="button"
                                    className="btn-secondary btn-sm"
                                    disabled={busyId === m.userId}
                                    onClick={() => void handleReset(m.userId, m.name)}
                                  >
                                    <KeyRound size={13} />
                                    <span>Code</span>
                                  </button>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="setting-hint">Chargement…</div>
                          ))}
                      </div>
                    );
                  })
                ))}

              {tab === 'users' &&
                (usersError ? (
                  <div className="empty-state">
                    <span>{usersError}</span>
                  </div>
                ) : !users ? (
                  <div className="empty-state">
                    <span>Chargement…</span>
                  </div>
                ) : (
                  users
                    .filter((u) => matches(u.name))
                    .map((u) => (
                      <div key={u.id} className="settings-section-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                          <div style={{ minWidth: 0 }}>
                            <strong>{u.name}</strong>
                            <div className="setting-hint tabular">
                              Inscrit le {frDate(u.createdAt)} · Dernière connexion : {frDate(u.lastSignInAt)} ·{' '}
                              {u.khatmCount} Khatm{u.khatmCount > 1 ? 's' : ''}
                              {u.adminCount > 0 ? ` (admin de ${u.adminCount})` : ''}
                              {u.hasPush ? ' · Push activé' : ''}
                              {u.isSuperAdmin ? ' · Super-Admin' : ''}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            <button
                            type="button"
                            className="btn-secondary btn-sm"
                            disabled={busyId === u.id}
                            onClick={() => void handleReset(u.id, u.name)}
                          >
                            <KeyRound size={13} />
                            <span>Code</span>
                          </button>
                            {data.isPrimary && (
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                disabled={busyId === u.id}
                                onClick={() => void handleBackup(u)}
                              >
                                <Shield size={13} />
                                <span>{u.isSuperAdmin ? 'Retirer' : 'Secours'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                ))}

              {tab === 'audit' &&
                ((data.audit ?? []).length === 0 ? (
                  <div className="empty-state">
                    <span>Aucune action Super-Admin enregistrée.</span>
                  </div>
                ) : (
                  data.audit?.map((entry) => (
                    <div key={`${entry.at}-${entry.label}`} className="settings-section-card">
                      <strong>{entry.label}</strong>
                      <div className="setting-hint tabular">
                        {entry.action} · {new Date(entry.at).toLocaleString('fr-FR')}
                      </div>
                    </div>
                  ))
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
