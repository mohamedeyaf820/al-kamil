import { useEffect } from 'react';
import { Bell, Check, CheckCheck, HandHeart, RotateCw, X } from 'lucide-react';
import type { AppNotification } from '../types/kamil';
import { formatTimeStamp } from '../utils/cycle';

interface NotificationsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpenJuzFromNotif: (communityId: string, juzNumber: number | null, notifId: string) => void;
  onQuickValidateJuz?: (communityId: string, juzNumber: number, notifId: string) => void;
  pendingMineByKey?: Set<string>;
}

export function NotificationsDrawer({
  isOpen,
  onClose,
  notifications,
  onMarkRead,
  onMarkAllRead,
  onOpenJuzFromNotif,
  onQuickValidateJuz,
  pendingMineByKey,
}: NotificationsDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.readAt).length;

  return (
    <div
      className="backdrop is-drawer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notif-drawer-title"
      onClick={onClose}
    >
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 id="notif-drawer-title" className="modal-title">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </h2>
            <p className="modal-sub">
              Rappels reçus et suggestions de juz libérés.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            className="btn-secondary btn-sm"
            style={{ alignSelf: 'flex-start' }}
            onClick={onMarkAllRead}
          >
            <CheckCheck size={14} />
            <span>Tout marquer comme lu</span>
          </button>
        )}

        {notifications.length === 0 ? (
          <div className="empty-state" style={{ padding: '32px 12px' }}>
            <strong>Aucune notification</strong>
            <span>Les rappels du Khatm et les juz libérés apparaîtront ici en temps réel.</span>
          </div>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            {notifications.map((n) => {
              const isUnread = !n.readAt;
              const Icon =
                n.type === 'juz_available'
                  ? HandHeart
                  : n.type === 'round_closed'
                  ? RotateCw
                  : Bell;

              return (
                <article
                  key={n.id}
                  className={`notif-card ${isUnread ? 'is-unread' : ''} is-${n.type}`}
                >
                  <div className="notif-card-head">
                    <span className="notif-icon">
                      <Icon size={16} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong className="notif-title">{n.title}</strong>
                      <p className="notif-body">{n.body}</p>
                      <span className="notif-time">{formatTimeStamp(n.createdAt)}</span>
                    </div>
                  </div>

                  <div className="notif-actions">
                    {onQuickValidateJuz &&
                      n.juzNumber &&
                      n.type !== 'juz_available' &&
                      pendingMineByKey?.has(`${n.communityId}:${n.juzNumber}`) && (
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          onClick={() => onQuickValidateJuz(n.communityId, n.juzNumber!, n.id)}
                        >
                          <Check size={14} />
                          <span>J'ai terminé Juz {n.juzNumber}</span>
                        </button>
                      )}
                    {n.type === 'juz_available' && n.juzNumber && (
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => {
                          onOpenJuzFromNotif(n.communityId, n.juzNumber, n.id);
                          onClose();
                        }}
                      >
                        Voir / Reprendre Juz {n.juzNumber}
                      </button>
                    )}
                    {n.type !== 'juz_available' && (
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => {
                          onOpenJuzFromNotif(n.communityId, n.juzNumber, n.id);
                          onClose();
                        }}
                      >
                        Ouvrir le Khatm
                      </button>
                    )}
                    {isUnread && (
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => onMarkRead(n.id)}
                      >
                        Marquer lu
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </aside>
    </div>
  );
}
