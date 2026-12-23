import {
  ArrowLeft,
  Bell,
  BookOpen,
  History,
  LogOut,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
} from 'lucide-react';
import type { ActiveTab, CommunityRole, UserProfile } from '../types/kamil';

interface HeaderBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  communityName: string;
  communityCode: string;
  currentUser: UserProfile;
  currentUserRole: CommunityRole;
  unreadNotifCount: number;
  onOpenNotifications: () => void;
  onLogout: () => void;
  onBackToHub: () => void;
  reminderCount: number;
  isReminderAlert: boolean;
  onOpenSettings: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function HeaderBar({
  activeTab,
  onTabChange,
  communityName,
  communityCode,
  currentUser,
  currentUserRole,
  unreadNotifCount,
  onOpenNotifications,
  onLogout,
  onBackToHub,
  reminderCount,
  isReminderAlert,
  onOpenSettings,
}: HeaderBarProps) {
  const isAdmin = currentUserRole === 'admin';

  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <div className="header-left-group">
            <button
              type="button"
              className="back-hub-btn"
              onClick={onBackToHub}
              aria-label="Retour à mes Khatms"
              title="Mes Khatms"
            >
              <ArrowLeft size={16} />
              <span className="hide-xs">Khatms</span>
            </button>

            <div className="brand-compact">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="brand-name-sm" title={communityName}>{communityName}</span>
                <span className={`role-tag is-compact hide-xs ${isAdmin ? 'is-admin' : 'is-guest'}`}>
                  {isAdmin ? <ShieldCheck size={11} /> : <UserRound size={11} />}
                  <span>{isAdmin ? 'Admin' : 'Invité'}</span>
                </span>
              </div>
              <span className="brand-sub tabular">Code : {communityCode}</span>
            </div>
          </div>

          <nav className="header-nav desktop-only" aria-label="Navigation principale">
            <button
              type="button"
              aria-current={activeTab === 'board' ? 'page' : undefined}
              className={`nav-tab ${activeTab === 'board' ? 'is-active' : ''}`}
              onClick={() => onTabChange('board')}
            >
              <BookOpen size={16} />
              <span>30 juz</span>
            </button>

            <button
              type="button"
              aria-current={activeTab === 'participants' ? 'page' : undefined}
              className={`nav-tab ${activeTab === 'participants' ? 'is-active' : ''}`}
              onClick={() => onTabChange('participants')}
            >
              <Users size={16} />
              <span>Lecteurs</span>
            </button>

            <button
              type="button"
              aria-current={activeTab === 'reminders' ? 'page' : undefined}
              className={`nav-tab ${activeTab === 'reminders' ? 'is-active' : ''}`}
              onClick={() => onTabChange('reminders')}
            >
              <Bell size={16} />
              <span>Rappels</span>
              {reminderCount > 0 && (
                <span className={`nav-count tabular ${isReminderAlert ? 'is-alert' : ''}`}>
                  {reminderCount}
                </span>
              )}
            </button>

            <button
              type="button"
              aria-current={activeTab === 'history' ? 'page' : undefined}
              className={`nav-tab ${activeTab === 'history' ? 'is-active' : ''}`}
              onClick={() => onTabChange('history')}
            >
              <History size={16} />
              <span>Historique</span>
            </button>
          </nav>

          <div className="header-actions">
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

            <div className="user-chip hide-xs" title={`Connecté en tant que ${currentUser.name}`}>
              <span className="reader-avatar">{getInitials(currentUser.name)}</span>
              <span className="user-chip-name">{currentUser.name}</span>
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={onOpenSettings}
              aria-label="Paramètres"
              title="Mon profil et paramètres"
            >
              <Settings size={17} />
            </button>

            <button
              type="button"
              className="icon-btn hide-xs"
              onClick={onLogout}
              aria-label="Se déconnecter"
              title="Se déconnecter"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </header>

      <nav className="mobile-bottom-nav" aria-label="Navigation mobile">
        <button
          type="button"
          aria-current={activeTab === 'board' ? 'page' : undefined}
              className={`bottom-nav-btn ${activeTab === 'board' ? 'is-active' : ''}`}
          onClick={() => onTabChange('board')}
        >
          <BookOpen size={20} />
          <span>30 juz</span>
        </button>

        <button
          type="button"
          aria-current={activeTab === 'participants' ? 'page' : undefined}
              className={`bottom-nav-btn ${activeTab === 'participants' ? 'is-active' : ''}`}
          onClick={() => onTabChange('participants')}
        >
          <Users size={20} />
          <span>Lecteurs</span>
        </button>

        <button
          type="button"
          aria-current={activeTab === 'reminders' ? 'page' : undefined}
              className={`bottom-nav-btn ${activeTab === 'reminders' ? 'is-active' : ''}`}
          onClick={() => onTabChange('reminders')}
        >
          <span className="bottom-nav-icon-wrap">
            <Bell size={20} />
            {reminderCount > 0 && (
              <span className={`bottom-nav-badge tabular ${isReminderAlert ? 'is-alert' : ''}`}>
                {reminderCount}
              </span>
            )}
          </span>
          <span>Rappels</span>
        </button>

        <button
          type="button"
          aria-current={activeTab === 'history' ? 'page' : undefined}
              className={`bottom-nav-btn ${activeTab === 'history' ? 'is-active' : ''}`}
          onClick={() => onTabChange('history')}
        >
          <History size={20} />
          <span>Historique</span>
        </button>
      </nav>
    </>
  );
}
