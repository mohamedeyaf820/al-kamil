import { useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar,
  CheckCircle2,
  Copy,
  HandHeart,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
  Users,
} from 'lucide-react';
import { CreateCommunityModal } from './CreateCommunityModal';
import { JuzArcade } from './JuzArcade';
import type { Community, CommunityRulesPayload, UserProfile } from '../types/kamil';
import { formatCycleRange, formatDayList, formatDurationLabel } from '../utils/cycle';
import { isCommunityAdmin } from '../utils/permissions';

interface CommunitiesHubProps {
  currentUser: UserProfile;
  communities: Community[];
  unreadNotifCount: number;
  onOpenNotifications: () => void;
  isSuperAdmin?: boolean;
  onOpenBackoffice?: () => void;
  onSelectCommunity: (communityId: string) => void;
  onCreateCommunity: (payload: CommunityRulesPayload) => Promise<boolean>;
  onJoinByCode: (code: string) => Promise<string | null>;
  onSwitchUser: () => void;
  onCopyCode: (code: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function CommunitiesHub({
  currentUser,
  communities,
  unreadNotifCount,
  onOpenNotifications,
  isSuperAdmin = false,
  onOpenBackoffice,
  onSelectCommunity,
  onCreateCommunity,
  onJoinByCode,
  onSwitchUser,
  onCopyCode,
}: CommunitiesHubProps) {
  const [search, setSearch] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const normalized = search.trim().toLowerCase();
  const visible = communities.filter((c) => {
    if (!normalized) return true;
    return (
      c.name.toLowerCase().includes(normalized) ||
      c.description.toLowerCase().includes(normalized) ||
      c.code.toLowerCase().includes(normalized)
    );
  });

  const myPendingTotal = communities
    .flatMap((c) => c.assignments)
    .filter((a) => a.userId === currentUser.id && !a.completed).length;

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setBusy(true);
    const errMsg = await onJoinByCode(joinCode.trim());
    setBusy(false);
    if (errMsg) setJoinError(errMsg);
    else {
      setJoinCode('');
      setJoinError('');
    }
  };

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="container header-inner is-hub">
          <div className="brand">
            <svg className="brand-mark" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <rect width="64" height="64" rx="16" fill="#0F4C3A" />
              <rect x="19" y="19" width="26" height="26" stroke="#E5C885" strokeWidth="2.5" rx="2" />
              <rect
                x="19"
                y="19"
                width="26"
                height="26"
                stroke="#E5C885"
                strokeWidth="2.5"
                rx="2"
                transform="rotate(45 32 32)"
              />
              <circle cx="32" cy="32" r="5" fill="#E5C885" />
            </svg>
            <span className="brand-text">
              <span className="brand-name">Al-Kamil</span>
              <span className="brand-sub">Mes Khatms</span>
            </span>
          </div>

          <div className="header-actions">
            {isSuperAdmin && onOpenBackoffice && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={onOpenBackoffice}
                aria-label="Back-office"
                title="Back-office Super-Admin"
              >
                <ShieldCheck size={14} />
                <span className="hide-xs">Back-office</span>
              </button>
            )}

            <button
              type="button"
              className="icon-btn notif-bell-btn"
              onClick={onOpenNotifications}
              aria-label={unreadNotifCount > 0 ? `Notifications, ${unreadNotifCount} non lues` : 'Notifications'}
              title="Notifications"
            >
              <Bell size={17} />
              {unreadNotifCount > 0 && (
                <span className="bell-badge tabular">{unreadNotifCount}</span>
              )}
            </button>

            <div className="user-chip">
              <span className="reader-avatar">{getInitials(currentUser.name)}</span>
              <span className="user-chip-name hide-xs">{currentUser.name}</span>
            </div>

            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={onSwitchUser}
              aria-label="Se déconnecter"
              title="Se déconnecter"
            >
              <LogOut size={14} />
              <span className="hide-xs">Déconnexion</span>
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        <div className="container">
          <section className="hub-hero">
            <div>
              <h1 className="hub-title">Salam {currentUser.name}</h1>
              <p className="hub-subtitle">
                {communities.length === 0
                  ? 'Crée un Khatm pour ton groupe, ou rejoins-en un avec son code.'
                  : myPendingTotal === 0
                  ? 'Tu n’as aucun juz en attente.'
                  : `Il te reste ${myPendingTotal} juz à lire.`}
              </p>
            </div>
            <button
              type="button"
              className="btn-gold btn-lg"
              onClick={() => setCreateOpen(true)}
            >
              <Plus size={18} />
              <span>Créer un Khatm</span>
            </button>
          </section>

          <div className="hub-toolbar">
            {communities.length > 3 && (
            <div className="search-box" style={{ flex: 1, minWidth: 220 }}>
              <Search size={15} className="search-icon" />
              <input
                type="search"
                className="search-input"
                placeholder="Rechercher un Khatm"
                aria-label="Rechercher un Khatm"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            )}

            <form onSubmit={handleJoinSubmit} className="join-code-form">
              <input
                type="text"
                className="input"
                placeholder="Code d'invitation"
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase());
                  setJoinError('');
                }}
                aria-label="Rejoindre par code d'invitation"
              />
              <button type="submit" className="btn-secondary" disabled={busy}>
                Rejoindre
              </button>
            </form>
          </div>
          {joinError && <p className="form-error" role="alert" style={{ marginTop: -8, marginBottom: 14 }}>{joinError}</p>}

          {visible.length === 0 ? (
            <div className="panel empty-state">
              <strong>{normalized ? 'Aucun Khatm ne correspond' : 'Aucun Khatm pour l’instant'}</strong>
              <span>
                {normalized
                  ? `Rien ne correspond à « ${search.trim()} ».`
                  : 'Crée le tien, ou entre le code reçu de ton groupe.'}
              </span>
              {normalized && (
                <button type="button" className="btn-secondary btn-sm" onClick={() => setSearch('')}>
                  Effacer la recherche
                </button>
              )}
            </div>
          ) : (
            <div className="communities-grid">
              {visible.map((community) => {
                const completedCount = community.assignments.filter((a) => a.completed).length;
                const assignedCount = community.assignments.filter((a) => !!a.userId).length;
                const availableCount = 30 - assignedCount;
                const releasedCount = community.assignments.filter(
                  (a) => !a.userId && a.releasedForHelp
                ).length;
                const memberCount = community.memberUserIds.length;
                const myJuz = community.assignments.filter((a) => a.userId === currentUser.id);
                const myDone = myJuz.filter((a) => a.completed).length;
                const userIsAdmin = isCommunityAdmin(community, currentUser.id);

                return (
                  <article key={community.id} className="community-card">
                    <div className="community-card-top">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <h2 className="community-name">{community.name}</h2>
                          <span className={`role-tag ${userIsAdmin ? 'is-admin' : 'is-guest'}`}>
                            {userIsAdmin ? <ShieldCheck size={12} /> : <UserRound size={12} />}
                            <span>{userIsAdmin ? 'Admin' : 'Invité'}</span>
                          </span>
                        </div>
                        <p className="community-week">
                          Tour {community.roundNumber}, {formatCycleRange(community.currentWeekId, community.durationDays)}
                        </p>
                      </div>

                      <button
                        type="button"
                        className="code-pill tabular"
                        onClick={() => onCopyCode(community.code)}
                        aria-label={`Copier le code d’invitation ${community.code}`}
                      >
                        <span>{community.code}</span>
                        <Copy size={12} />
                      </button>
                    </div>

                    <div className="community-rule-line">
                      <span className="signal-item">
                        <Calendar size={13} />
                        {formatDurationLabel(community.durationDays)}
                      </span>
                      <span className="signal-item">
                        <Bell size={13} />
                        {community.reminderSettings.enabled
                          ? formatDayList(community.reminderSettings.reminderDays)
                          : 'Rappels désactivés'}
                      </span>
                    </div>

                    {community.description && <p className="community-desc">{community.description}</p>}

                    <div className="community-progress">
                      <div className="community-progress-meta tabular">
                        <span>
                          <strong>{completedCount}</strong> / 30 juz validés
                        </span>
                      </div>
                      <JuzArcade assignments={community.assignments} currentUserId={currentUser.id} />
                    </div>

                    <div className="community-signals">
                      <span className="signal-item tabular">
                        <Users size={14} />
                        {memberCount} membre{memberCount > 1 ? 's' : ''}
                      </span>
                      {myJuz.length > 0 ? (
                        <span className={`signal-item ${myDone === myJuz.length ? 'is-gold' : 'is-emerald'}`}>
                          <CheckCircle2 size={14} />
                          Mes juz : {myDone}/{myJuz.length}
                        </span>
                      ) : (
                        <span className="signal-item tabular">
                          {availableCount} libre{availableCount > 1 ? 's' : ''}
                        </span>
                      )}
                      {releasedCount > 0 && (
                        <span className="signal-item is-amber">
                          <HandHeart size={14} />
                          {releasedCount} libéré{releasedCount > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className="btn-primary"
                      style={{ width: '100%' }}
                      aria-label={`Ouvrir ${community.name}`}
                      onClick={() => onSelectCommunity(community.id)}
                    >
                      <span>Ouvrir</span>
                      <ArrowRight size={16} />
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>

      <CreateCommunityModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={onCreateCommunity}
      />
    </div>
  );
}
