import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { translateAuthError } from '../utils/authErrors';
import {
  COUNTRY_CODES,
  DEFAULT_DIAL_CODE,
  isValidE164,
  normalizePhone,
  phoneToAuthEmail,
} from '../utils/phone';

interface AuthScreenProps {
  onAuthSuccess?: () => void;
}

export function AuthScreen({ onAuthSuccess }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [name, setName] = useState('');
  const [dialCode, setDialCode] = useState(DEFAULT_DIAL_CODE);
  const [phoneInput, setPhoneInput] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [website, setWebsite] = useState(''); // anti-bot honeypot
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const switchMode = (next: 'login' | 'signup' | 'reset') => {
    setMode(next);
    setError('');
    setInfoMessage('');
  };

  const requestCode = async () => {
    setError('');
    setInfoMessage('');
    const e164 = normalizePhone(dialCode, phoneInput);
    if (!isValidE164(e164)) {
      setError('Entrez un numéro WhatsApp valide (ex : 77 123 45 67).');
      return;
    }
    setLoading(true);
    const { data, error: fnErr } = await supabase.functions.invoke('phone-reset', {
      body: { action: 'request', phone: e164 },
    });
    setLoading(false);
    if (fnErr || data?.error) {
      const body = await (fnErr as { context?: Response } | null)?.context?.json().catch(() => null);
      setError(translateAuthError(data?.error || body?.error || 'Demande impossible. Réessaie.'));
      return;
    }
    setInfoMessage(
      'Demande envoyée. Si ce numéro a un compte, le Super-Admin t’enverra un code sur WhatsApp : reviens ici pour le saisir.'
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const cleanEmail = email.trim().toLowerCase();

    // Les comptes créés avant la règle des 8 caractères doivent pouvoir se connecter.
    if (mode !== 'login' && password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }

    const e164 = normalizePhone(dialCode, phoneInput);
    if (!isValidE164(e164)) {
      setError('Entrez un numéro WhatsApp valide (ex : 77 123 45 67).');
      return;
    }

    if (mode === 'reset') {
      const cleanCode = resetCode.replace(/\D/g, '');
      if (cleanCode.length !== 6) {
        setError('Entre le code à 6 chiffres reçu sur WhatsApp.');
        return;
      }
      setLoading(true);
      const { data: fnData, error: fnErr } = await supabase.functions.invoke('phone-reset', {
        body: { phone: e164, code: cleanCode, newPassword: password },
      });
      setLoading(false);
      if (fnErr || (fnData && typeof fnData === 'object' && 'error' in fnData && fnData.error)) {
        let msg =
          (fnData && typeof fnData === 'object' && 'error' in fnData && typeof fnData.error === 'string'
            ? fnData.error
            : fnErr?.message) || 'Code invalide ou expiré.';
        if (fnErr && 'context' in fnErr) {
          try {
            const errBody = await (fnErr as { context?: Response }).context?.json();
            if (errBody?.error && typeof errBody.error === 'string') msg = errBody.error;
          } catch {
            // keep fallback
          }
        }
        setError(translateAuthError(msg));
        return;
      }
      setInfoMessage('Mot de passe mis à jour ! Tu peux maintenant te connecter.');
      setResetCode('');
      setMode('login');
      return;
    }

    if (mode === 'signup') {
      const cleanName = name.trim();
      if (cleanName.length < 2) {
        setError('Entrez votre prénom ou nom (au moins 2 caractères).');
        return;
      }
      if (cleanEmail && !cleanEmail.includes('@')) {
        setError('Adresse email facultative invalide.');
        return;
      }

      setLoading(true);
      const { data: fnData, error: fnErr } = await supabase.functions.invoke('phone-signup', {
        body: {
          fullName: cleanName,
          phone: e164,
          password,
          contactEmail: cleanEmail,
          website,
        },
      });
      if (fnErr || (fnData && typeof fnData === 'object' && 'error' in fnData && fnData.error)) {
        setLoading(false);
        let msg =
          (fnData && typeof fnData === 'object' && 'error' in fnData && typeof fnData.error === 'string'
            ? fnData.error
            : fnErr?.message) || 'Impossible de créer le compte.';
        if (fnErr && 'context' in fnErr) {
          try {
            const errBody = await (fnErr as { context?: Response }).context?.json();
            if (errBody?.error && typeof errBody.error === 'string') msg = errBody.error;
          } catch {
            // keep fallback msg
          }
        }
        setError(translateAuthError(msg));
        return;
      }

      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: phoneToAuthEmail(e164),
        password,
      });
      setLoading(false);

      if (signInErr) {
        setError(translateAuthError(signInErr.message));
        return;
      }

      if (data.session) {
        onAuthSuccess?.();
      }
      return;
    }

    // Login mode (phone-only)
    setLoading(true);
    const { data, error: signInErr } = await supabase.auth.signInWithPassword({
      email: phoneToAuthEmail(e164),
      password,
    });
    setLoading(false);

    if (signInErr) {
      setError(translateAuthError(signInErr.message));
      return;
    }

    if (data.session) onAuthSuccess?.();
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <svg className="brand-mark is-lg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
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
          <div>
            <h1 className="auth-title">Al-Kamil</h1>
            <p className="auth-arabic arabic-display" lang="ar">
              خَتْمُ الْقُرْآنِ
            </p>
          </div>
        </div>

        <p className="auth-desc">
          {mode === 'signup'
            ? 'Crée ton compte avec ton numéro WhatsApp pour rejoindre un Khatm et recevoir les rappels.'
            : mode === 'reset'
            ? 'Demande un code : le Super-Admin te l’enverra sur WhatsApp, cela peut prendre un moment. Saisis-le (valable 30 min) avec ton nouveau mot de passe.'
            : 'Connecte-toi avec ton numéro WhatsApp pour suivre tes juz et valider ta lecture.'}
        </p>

        {mode !== 'reset' && (
          <div className="segmented" role="tablist" style={{ width: '100%', marginBottom: 18 }}>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`seg-btn ${mode === 'login' ? 'is-active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => switchMode('login')}
            >
              Connexion
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={`seg-btn ${mode === 'signup' ? 'is-active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => switchMode('signup')}
            >
              Créer un compte
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === 'signup' && (
            <>
              <div className="form-field">
                <label htmlFor="auth-name" className="form-label">
                  Prénom / Nom
                </label>
                <input
                  id="auth-name"
                  type="text"
                  className="input input-lg"
                  placeholder="Ex : Ahmed"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError('');
                  }}
                  autoComplete="name"
                  required
                />
              </div>

              {/* Honeypot anti-bot field (hidden from real users) */}
              <div style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }} aria-hidden="true">
                <label htmlFor="auth-website">Site web</label>
                <input
                  id="auth-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="form-field">
            <label htmlFor="auth-phone" className="form-label">
              Numéro WhatsApp
            </label>
            <div className="phone-input-group">
              <select
                aria-label="Indicatif pays"
                className="select input-lg phone-dial-select tabular"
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
                id="auth-phone"
                type="tel"
                className="input input-lg tabular"
                placeholder="77 123 45 67"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  setError('');
                }}
                autoComplete="tel-national"
                required
                autoFocus
              />
            </div>
            {mode === 'signup' && (
              <span className="setting-hint">
                Obligatoire pour recevoir les rappels de tes juz. Visible par toi, les admins de tes Khatms et le gestionnaire de l’application.
              </span>
            )}
          </div>

          {mode === 'reset' && (
            <button
              type="button"
              className="btn-secondary"
              style={{ width: '100%', justifyContent: 'center', marginBottom: 14 }}
              disabled={loading}
              onClick={() => void requestCode()}
            >
              <KeyRound size={15} />
              <span>Demander un code</span>
            </button>
          )}

          {mode === 'reset' && (
            <div className="form-field">
              <label htmlFor="auth-reset-code" className="form-label">
                Code reçu (6 chiffres)
              </label>
              <input
                id="auth-reset-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="input input-lg tabular"
                placeholder="Ex : 482910"
                value={resetCode}
                onChange={(e) => {
                  setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setError('');
                }}
                required
              />
            </div>
          )}

          <div className="form-field">
            <label htmlFor="auth-password" className="form-label">
              {mode === 'reset' ? 'Nouveau mot de passe' : 'Mot de passe'}
            </label>
            <div className="password-field">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                className="input input-lg"
                placeholder={mode === 'login' ? '••••••••' : 'Au moins 8 caractères'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Masquer' : 'Afficher'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <div className="form-field">
              <label htmlFor="auth-contact-email" className="form-label">
                Email (facultatif)
              </label>
              <input
                id="auth-contact-email"
                type="email"
                className="input input-lg"
                placeholder="Optionnel (ex : toi@exemple.com)"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError('');
                }}
                autoComplete="email"
              />
            </div>
          )}

          {infoMessage && (
            <div className="auth-info-box" role="status">
              <KeyRound size={16} style={{ flexShrink: 0 }} />
              <span>{infoMessage}</span>
            </div>
          )}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="btn-primary btn-lg"
            style={{ width: '100%', marginTop: 8 }}
            disabled={loading}
          >
            {mode === 'reset' ? (
              <>
                <KeyRound size={17} />
                <span>{loading ? 'Mise à jour...' : 'Changer mon mot de passe'}</span>
              </>
            ) : (
              <>
                <span>
                  {loading
                    ? mode === 'signup'
                      ? 'Création...'
                      : 'Connexion...'
                    : mode === 'signup'
                    ? 'Créer mon compte'
                    : 'Se connecter'}
                </span>
                <ArrowRight size={17} />
              </>
            )}
          </button>

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
            {mode === 'login' && (
              <button
                type="button"
                className="text-link-btn"
                onClick={() => switchMode('reset')}
              >
                Mot de passe oublié ?
              </button>
            )}
            {mode === 'reset' && (
              <button
                type="button"
                className="text-link-btn"
                onClick={() => switchMode('login')}
              >
                Retour à la connexion
              </button>
            )}
          </div>
        </form>

        <p className="auth-security-note">
          Authentification sécurisée par Supabase · Numéro protégé, visible seulement par toi, les admins et le gestionnaire.
        </p>
      </div>
    </div>
  );
}
