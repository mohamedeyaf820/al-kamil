import { useEffect, useState } from 'react';
import { Copy, Download, LogOut, ShieldCheck, UserRound, X } from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  communityName: string;
  communityCode: string;
  isAdmin: boolean;
  currentUserName: string;
  currentUserPhone: string;
  currentUserEmail: string;
  onUpdateCommunityName: (name: string) => void;
  onUpdateMyProfile: (name: string, phone: string) => void;
  onCopyCode: () => void;
  onExportJson: () => void;
  onLogout: () => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  communityName,
  communityCode,
  isAdmin,
  currentUserName,
  currentUserPhone,
  currentUserEmail,
  onUpdateCommunityName,
  onUpdateMyProfile,
  onCopyCode,
  onExportJson,
  onLogout,
}: SettingsModalProps) {
  const [nameDraft, setNameDraft] = useState(communityName);
  const [myName, setMyName] = useState(currentUserName);
  const [myPhone, setMyPhone] = useState(currentUserPhone);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="settings-modal-title" className="modal-title">
              Profil et paramètres
            </h2>
            <p className="modal-sub">
              Rôle dans ce Kamil : <strong>{isAdmin ? 'Admin' : 'Invité'}</strong>
              {currentUserEmail ? ` · ${currentUserEmail}` : ''}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        {/* Own profile */}
        <form
          className="settings-section-card"
          onSubmit={(e) => {
            e.preventDefault();
            if (myName.trim().length >= 2) {
              onUpdateMyProfile(myName.trim(), myPhone.trim());
            }
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <UserRound size={16} color="var(--emerald)" />
            <strong>Mon profil</strong>
          </div>
          <div className="form-row">
            <div className="form-field" style={{ marginBottom: 8 }}>
              <label htmlFor="my-name-input" className="form-label">
                Nom affiché
              </label>
              <input
                id="my-name-input"
                type="text"
                className="input"
                value={myName}
                onChange={(e) => setMyName(e.target.value)}
                required
              />
            </div>
            <div className="form-field" style={{ marginBottom: 8 }}>
              <label htmlFor="my-phone-input" className="form-label">
                WhatsApp
              </label>
              <input
                id="my-phone-input"
                type="tel"
                className="input"
                placeholder="+221 77 000 00 00"
                value={myPhone}
                onChange={(e) => setMyPhone(e.target.value)}
              />
            </div>
          </div>
          <button type="submit" className="btn-primary btn-sm">
            Enregistrer mon profil
          </button>
        </form>

        {/* Admin-only Community management */}
        {isAdmin ? (
          <form
            className="form-field"
            style={{ marginTop: 16 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (nameDraft.trim()) onUpdateCommunityName(nameDraft.trim());
            }}
          >
            <label htmlFor="community-rename-input" className="form-label">
              Nom de cette communauté (Admin)
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="community-rename-input"
                type="text"
                className="input"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
              />
              <button type="submit" className="btn-primary">
                OK
              </button>
            </div>
          </form>
        ) : (
          <div className="drawer-lock-card" style={{ marginTop: 16 }}>
            <ShieldCheck size={18} color="var(--text-muted)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Gestion réservée à l'admin</strong>
              <span>Seul l'administrateur peut renommer ce Kamil, clôturer la semaine ou modifier les rappels.</span>
            </div>
          </div>
        )}

        <div className="setting-row" style={{ marginTop: 10 }}>
          <div>
            <div className="setting-label">Code d'invitation</div>
            <div className="setting-hint tabular">
              Partage « {communityCode} » pour inviter des lecteurs
            </div>
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={onCopyCode}>
            <Copy size={14} />
            <span>Copier</span>
          </button>
        </div>

        <div
          style={{
            marginTop: 16,
            paddingTop: 14,
            borderTop: '1px solid var(--surface-subtle)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          {isAdmin ? (
            <button type="button" className="btn-secondary btn-sm" onClick={onExportJson}>
              <Download size={14} />
              <span>Exporter JSON</span>
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            className="btn-danger-ghost btn-sm"
            onClick={() => {
              onClose();
              onLogout();
            }}
          >
            <LogOut size={14} />
            <span>Se déconnecter</span>
          </button>
        </div>
      </div>
    </div>
  );
}
