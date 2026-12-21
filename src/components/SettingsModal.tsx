import { useEffect, useState } from 'react';
import { BellRing, Copy, Download, LogOut, RefreshCw, ShieldCheck, Smartphone, UserRound, X } from 'lucide-react';
import { COUNTRY_CODES, isValidE164, normalizePhone, splitDialCode } from '../utils/phone';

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
  onUpdateMyProfile: (name: string, phone: string, contactEmail: string) => void;
  onCopyCode: () => void;
  onRotateCode: () => void;
  onExportJson: () => void;
  onLogout: () => void;
  pushSupported: boolean;
  pushSubscribed: boolean;
  pushBusy: boolean;
  onTogglePush: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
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
  onRotateCode,
  onExportJson,
  onLogout,
  pushSupported,
  pushSubscribed,
  pushBusy,
  onTogglePush,
  canInstallPwa,
  onInstallPwa,
}: SettingsModalProps) {
  const parsed = splitDialCode(currentUserPhone);
  const [nameDraft, setNameDraft] = useState(communityName);
  const [myName, setMyName] = useState(currentUserName);
  const [dialCode, setDialCode] = useState(parsed.dialCode);
  const [myPhoneLocal, setMyPhoneLocal] = useState(parsed.local);
  const [myEmail, setMyEmail] = useState(currentUserEmail);
  const [profileError, setProfileError] = useState('');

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
              Rôle dans ce Khatm : <strong>{isAdmin ? 'Admin' : 'Invité'}</strong>
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        <form
          className="settings-section-card"
          onSubmit={(e) => {
            e.preventDefault();
            setProfileError('');
            if (myName.trim().length < 2) {
              setProfileError('Entre un nom d’au moins 2 caractères.');
              return;
            }
            const e164 = normalizePhone(dialCode, myPhoneLocal);
            if (!isValidE164(e164)) {
              setProfileError('Numéro WhatsApp obligatoire et invalide (ex : 77 123 45 67).');
              return;
            }
            const cleanEmail = myEmail.trim().toLowerCase();
            if (cleanEmail && !cleanEmail.includes('@')) {
              setProfileError('Adresse email facultative invalide.');
              return;
            }
            onUpdateMyProfile(myName.trim(), e164, cleanEmail);
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <UserRound size={16} color="var(--emerald)" />
            <strong>Mon profil</strong>
          </div>

          <div className="form-field" style={{ marginBottom: 10 }}>
            <label htmlFor="my-name-input" className="form-label">
              Nom affiché
            </label>
            <input
              id="my-name-input"
              type="text"
              className="input"
              value={myName}
              onChange={(e) => {
                setMyName(e.target.value);
                setProfileError('');
              }}
              required
            />
          </div>

          <div className="form-field" style={{ marginBottom: 10 }}>
            <label htmlFor="my-phone-input" className="form-label">
              Numéro WhatsApp (obligatoire)
            </label>
            <div className="phone-input-group">
              <select
                aria-label="Indicatif pays"
                className="select phone-dial-select tabular"
                value={dialCode}
                onChange={(e) => setDialCode(e.target.value)}
              >
                {COUNTRY_CODES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.short}
                  </option>
                ))}
              </select>
              <input
                id="my-phone-input"
                type="tel"
                className="input tabular"
                placeholder="77 123 45 67"
                value={myPhoneLocal}
                onChange={(e) => {
                  setMyPhoneLocal(e.target.value);
                  setProfileError('');
                }}
                required
              />
            </div>
            <span className="setting-hint">
              Visible uniquement par toi et les admins de tes Khatms.
            </span>
          </div>

          <div className="form-field" style={{ marginBottom: 10 }}>
            <label htmlFor="my-email-input" className="form-label">
              Email (facultatif)
            </label>
            <input
              id="my-email-input"
              type="email"
              className="input"
              placeholder="Optionnel"
              value={myEmail}
              onChange={(e) => {
                setMyEmail(e.target.value);
                setProfileError('');
              }}
            />
          </div>

          {profileError && <p className="form-error" style={{ marginBottom: 8 }}>{profileError}</p>}

          <button type="submit" className="btn-primary btn-sm">
            Enregistrer mon profil
          </button>
        </form>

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
              <span>Seul l'administrateur peut renommer ce Khatm, clôturer le cycle ou modifier les rappels.</span>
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
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn-secondary btn-sm" onClick={onCopyCode}>
              <Copy size={14} />
              <span>Copier</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                title="Générer un nouveau code d'invitation"
                onClick={onRotateCode}
              >
                <RefreshCw size={14} />
                <span>Régénérer</span>
              </button>
            )}
          </div>
        </div>

        {pushSupported && (
          <div className="setting-row" style={{ marginTop: 8 }}>
            <div>
              <div className="setting-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <BellRing size={14} color="var(--emerald)" />
                <span>Notifications Push (téléphone)</span>
              </div>
              <div className="setting-hint">
                {pushSubscribed
                  ? 'Activées sur cet appareil pour les rappels automatiques.'
                  : 'Reçois les rappels même quand l’application est fermée.'}
              </div>
            </div>
            <button
              type="button"
              className={pushSubscribed ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'}
              disabled={pushBusy}
              onClick={onTogglePush}
            >
              <Smartphone size={14} />
              <span>{pushBusy ? '...' : pushSubscribed ? 'Désactiver' : 'Activer'}</span>
            </button>
          </div>
        )}

        {canInstallPwa && (
          <div className="setting-row" style={{ marginTop: 8 }}>
            <div>
              <div className="setting-label">Installer Al-Kamil</div>
              <div className="setting-hint">Ajoute l’app sur ton écran d’accueil (PWA).</div>
            </div>
            <button type="button" className="btn-secondary btn-sm" onClick={onInstallPwa}>
              <Download size={14} />
              <span>Installer</span>
            </button>
          </div>
        )}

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
