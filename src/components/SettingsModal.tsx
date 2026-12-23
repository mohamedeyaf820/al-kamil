import { useState } from 'react';
import {
  BellOff,
  BellRing,
  Clock,
  Copy,
  Download,
  LogOut,
  MessageCircle,
  Share2,
  ShieldCheck,
  Smartphone,
  UserRound,
  X,
} from 'lucide-react';
import { ChangePasswordForm } from './ChangePasswordForm';
import { COUNTRY_CODES, isValidE164, normalizePhone, splitDialCode } from '../utils/phone';
import { useDialog } from '../utils/useDialog';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  communityName: string;
  communityCode: string;
  isAdmin: boolean;
  currentUserName: string;
  currentUserPhone: string;
  currentUserEmail: string;
  preferredReminderHour: number | null;
  communityMuted: boolean;
  onUpdateCommunityName: (name: string) => void;
  onUpdateMyProfile: (
    name: string,
    phone: string,
    contactEmail: string,
    preferredReminderHour: number | null
  ) => void;
  onToggleCommunityMute: (muted: boolean) => void;
  onCopyCode: () => void;
  onCopyInviteLink: (text: string) => void;
  onSetCustomCode: (newCode: string) => void;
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
  preferredReminderHour,
  communityMuted,
  onUpdateCommunityName,
  onUpdateMyProfile,
  onToggleCommunityMute,
  onCopyCode,
  onCopyInviteLink,
  onSetCustomCode,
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
  const [codeDraft, setCodeDraft] = useState(communityCode);
  const [codeError, setCodeError] = useState('');
  const [myName, setMyName] = useState(currentUserName);
  const [dialCode, setDialCode] = useState(parsed.dialCode);
  const [myPhoneLocal, setMyPhoneLocal] = useState(parsed.local);
  const [myEmail, setMyEmail] = useState(currentUserEmail);
  const [myHour, setMyHour] = useState<string>(
    preferredReminderHour === null ? 'default' : String(preferredReminderHour)
  );
  const [profileError, setProfileError] = useState('');

  const panelRef = useDialog<HTMLDivElement>(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div ref={panelRef} tabIndex={-1} className="modal-panel" onClick={(e) => e.stopPropagation()}>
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
            onUpdateMyProfile(
              myName.trim(),
              e164,
              cleanEmail,
              myHour === 'default' ? null : Number(myHour)
            );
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
              C’est aussi ton numéro de connexion : si tu le changes, connecte-toi ensuite avec le nouveau. Visible par toi, les admins de tes Khatms et le gestionnaire de l’application.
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

          <div className="form-field" style={{ marginBottom: 10 }}>
            <label htmlFor="my-hour-select" className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Clock size={14} color="var(--emerald)" />
              <span>Mon heure de rappel préférée (UTC/Dakar)</span>
            </label>
            <select
              id="my-hour-select"
              className="select"
              value={myHour}
              onChange={(e) => setMyHour(e.target.value)}
            >
              <option value="default">Même heure que le Khatm</option>
              {[6, 7, 8, 9, 10, 12, 13, 14, 16, 18, 19, 20, 21, 22].map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </div>

          {profileError && <p className="form-error" role="alert" style={{ marginBottom: 8 }}>{profileError}</p>}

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
                Renommer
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
            <div className="setting-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <BellOff size={14} color="var(--emerald)" />
              <span>Mode calme sur ce Khatm</span>
            </div>
            <div className="setting-hint">
              Coupe les rappels uniquement pour « {communityName} ».
            </div>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              aria-label="Mode calme sur ce Khatm"
              checked={communityMuted}
              onChange={(e) => onToggleCommunityMute(e.target.checked)}
            />
            <span className="switch-track"><span className="switch-thumb" /></span>
          </label>
        </div>

        <div className="settings-section-card" style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
            <strong style={{ fontSize: 'var(--text-sm)' }}>Inviter sur WhatsApp / Réseaux sociaux</strong>
            <span className="code-badge tabular">{communityCode}</span>
          </div>
          <p className="setting-hint" style={{ marginBottom: 10 }}>
            Lien direct : <strong>{`https://al-kamil-mocha.vercel.app/?join=${communityCode}`}</strong>
          </p>
          <div className="closing-share-actions">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() =>
                onCopyInviteLink(
                  `Rejoins notre Khatm « ${communityName} » sur Al-Kamil !\nCode : ${communityCode}\nLien direct : https://al-kamil-mocha.vercel.app/?join=${communityCode}`
                )
              }
            >
              <Copy size={14} />
              <span>Lien + Code</span>
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={onCopyCode}>
              <span>Code seul</span>
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                `Rejoins notre Khatm « ${communityName} » sur Al-Kamil !\nCode : ${communityCode}\nLien direct : https://al-kamil-mocha.vercel.app/?join=${communityCode}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-whatsapp btn-sm"
            >
              <MessageCircle size={14} />
              <span>WhatsApp</span>
            </a>
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(
                `Rejoins notre Khatm « ${communityName} » sur Al-Kamil (Code : ${communityCode}) https://al-kamil-mocha.vercel.app/?join=${communityCode}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary btn-sm"
            >
              <Share2 size={14} />
              <span>X</span>
            </a>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  // Annuler la feuille de partage rejette la promesse : rien à signaler
                  navigator.share({
                    title: `Khatm ${communityName} · Al-Kamil`,
                    text: `Rejoins notre Khatm « ${communityName} » (Code : ${communityCode})`,
                    url: `https://al-kamil-mocha.vercel.app/?join=${communityCode}`,
                  }).catch(() => undefined);
                }}
              >
                <Share2 size={14} />
                <span>Autres…</span>
              </button>
            )}
          </div>

          {isAdmin && (
            <form
              style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--surface-subtle)' }}
              onSubmit={(e) => {
                e.preventDefault();
                setCodeError('');
                const clean = codeDraft.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
                if (clean.length < 3 || clean.length > 24) {
                  setCodeError('Entre 3 et 24 caractères (lettres, chiffres ou tirets).');
                  return;
                }
                onSetCustomCode(clean);
              }}
            >
              <label htmlFor="custom-code-input" className="form-label" style={{ fontSize: '0.78rem', marginBottom: 6, display: 'block' }}>
                Code / lien personnalisé (Admin · fixe)
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="custom-code-input"
                  type="text"
                  className="input tabular"
                  placeholder="Ex : SPACEQURAN"
                  maxLength={24}
                  value={codeDraft}
                  onChange={(e) => {
                    setCodeDraft(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''));
                    setCodeError('');
                  }}
                />
                <button type="submit" className="btn-primary btn-sm">
                  Enregistrer
                </button>
              </div>
              {codeError && <p className="form-error" role="alert" style={{ marginTop: 6, marginBottom: 0 }}>{codeError}</p>}
            </form>
          )}
        </div>

        <ChangePasswordForm />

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
              <span>{pushBusy ? 'Patiente…' : pushSubscribed ? 'Désactiver' : 'Activer'}</span>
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
