import { useEffect, useState } from 'react';
import { BellRing, BookOpen, Shield, Trash2, Users, X } from 'lucide-react';
import {
  apiFetchSuperAdminOverview,
  apiSuperAdminDeleteCommunity,
  type SuperAdminOverview,
} from '../services/kamilApi';

interface BackofficeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDeleted: (name: string) => void;
  onError: (msg: string) => void;
}

export function BackofficeModal({
  isOpen,
  onClose,
  onDeleted,
  onError,
}: BackofficeModalProps) {
  const [data, setData] = useState<SuperAdminOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    apiFetchSuperAdminOverview()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          onError(err instanceof Error ? err.message : 'Erreur de chargement du back-office.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose, onError]);

  if (!isOpen) return null;

  const handleDelete = async (id: string, name: string) => {
    if (
      !window.confirm(
        `Supprimer définitivement le Khatm « ${name} » et toutes ses données ? Cette action est irréversible.`
      )
    ) {
      return;
    }
    setDeletingId(id);
    try {
      await apiSuperAdminDeleteCommunity(id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              totalCommunities: Math.max(0, prev.totalCommunities - 1),
              communities: prev.communities.filter((c) => c.id !== id),
            }
          : prev
      );
      onDeleted(name);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backoffice-title"
      onClick={onClose}
    >
      <div className="modal-panel" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="backoffice-title" className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Shield size={18} color="var(--emerald)" />
              <span>Back-office Super-Admin</span>
            </h2>
            <p className="modal-sub">
              Vue globale en lecture seule (aucun accès aux numéros privés ni aux règles des autres Khatms).
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        {loading && !data ? (
          <div className="empty-state" style={{ padding: '24px 12px' }}>
            <span>Chargement des statistiques...</span>
          </div>
        ) : data ? (
          <>
            <div className="stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10, marginBottom: 16 }}>
              <div className="settings-section-card" style={{ textAlign: 'center', padding: '12px 10px' }}>
                <Users size={16} color="var(--emerald)" style={{ marginBottom: 4 }} />
                <div className="tabular" style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                  {data.totalUsers}
                </div>
                <div className="setting-hint">Comptes</div>
              </div>
              <div className="settings-section-card" style={{ textAlign: 'center', padding: '12px 10px' }}>
                <BookOpen size={16} color="var(--emerald)" style={{ marginBottom: 4 }} />
                <div className="tabular" style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                  {data.totalCommunities}
                </div>
                <div className="setting-hint">Khatms</div>
              </div>
              <div className="settings-section-card" style={{ textAlign: 'center', padding: '12px 10px' }}>
                <BellRing size={16} color="var(--gold)" style={{ marginBottom: 4 }} />
                <div className="tabular" style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                  {data.totalPushSubscriptions}
                </div>
                <div className="setting-hint">Push actifs</div>
              </div>
            </div>

            {data.communities.length === 0 ? (
              <div className="empty-state">
                <strong>Aucun Khatm sur la plateforme</strong>
              </div>
            ) : (
              <div className="stack" style={{ gap: 8, maxHeight: '52vh', overflowY: 'auto' }}>
                {data.communities.map((c) => (
                  <div
                    key={c.id}
                    className="settings-section-card"
                    style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>{c.name}</strong>
                        <span className="code-badge tabular">{c.code}</span>
                      </div>
                      <div className="setting-hint tabular">
                        Créé par {c.creatorName} · {c.membersCount} membre{c.membersCount > 1 ? 's' : ''} · {c.completedCount}/30 juz · Tour #{c.roundNumber} · {new Date(c.createdAt).toLocaleDateString('fr-FR')}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-danger-ghost btn-sm"
                      disabled={deletingId === c.id}
                      onClick={() => void handleDelete(c.id, c.name)}
                    >
                      <Trash2 size={14} />
                      <span>{deletingId === c.id ? 'Suppression...' : 'Supprimer'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
