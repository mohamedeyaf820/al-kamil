import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound, MailCheck } from 'lucide-react';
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
  const [loginMethod, setLoginMethod] = useState<'phone' | 'email'>('phone');
  const [name, setName] = useState('');
  const [dialCode, setDialCode] = useState(DEFAULT_DIAL_CODE);
  const [phoneInput, setPhoneInput] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const switchMode = (next: 'login' | 'signup' | 'reset') => {
    setMode(next);
    setError('');
    setInfoMessage('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const cleanEmail = email.trim().toLowerCase();

    if (mode === 'reset') {
      if (!cleanEmail || !cleanEmail.includes('@')) {
        setError('Entrez une adresse email valide pour recevoir le lien.');
        return;
      }
      setLoading(true);
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.origin,
      });
      setLoading(false);
      if (resetErr) {
        setError(translateAuthError(resetErr.message));
        return;
      }
      setInfoMessage('Un email de réinitialisation a été envoyé si ce compte existe.');
      return;
    }

    if (password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    if (mode === 'signup') {
      const cleanName = name.trim();
      if (cleanName.length < 2) {
        setError('Entrez votre prénom ou nom (au moins 2 caractères).');
        return;
      }
      const e164 = normalizePhone(dialCode, phoneInput);
      if (!isValidE164(e164)) {
        setError('Entrez un numéro WhatsApp valide (ex : 77 123 45 67).');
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

    // Login mode
    if (loginMethod === 'email') {
      if (!cleanEmail || !cleanEmail.includes('@')) {
        setError('Entrez une adresse email valide.');
        return;
      }
      setLoading(true);
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      setLoading(false);
      if (signInErr) {
        setError(translateAuthError(signInErr.message));
        return;
      }
      if (data.session) onAuthSuccess?.();
      return;
    }

    const e164 = normalizePhone(dialCode, phoneInput);
    if (!isValidE164(e164)) {
      setError('Entrez un numéro WhatsApp valide.');
      return;
    }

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
            ? 'Entre l’email associé à ton compte pour recevoir un lien de réinitialisation.'
            : 'Connecte-toi pour suivre tes juz, valider ta lecture et recevoir tes rappels.'}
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
          )}

          {(mode === 'signup' || (mode === 'login' && loginMethod === 'phone')) && (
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
                  Obligatoire pour recevoir les rappels de tes juz. Visible uniquement par toi et les admins.
                </span>
              )}
            </div>
          )}

          {(mode === 'reset' || (mode === 'login' && loginMethod === 'email')) && (
            <div className="form-field">
              <label htmlFor="auth-email" className="form-label">
                Adresse email
              </label>
              <input
                id="auth-email"
                type="email"
                className="input input-lg"
                placeholder="toi@exemple.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError('');
                }}
                autoComplete="email"
                required
                autoFocus
              />
            </div>
          )}

          {mode !== 'reset' && (
            <div className="form-field">
              <label htmlFor="auth-password" className="form-label">
                Mot de passe
              </label>
              <div className="password-field">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input input-lg"
                  placeholder={mode === 'signup' ? 'Au moins 6 caractères' : '••••••••'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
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
          )}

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
              <MailCheck size={17} style={{ flexShrink: 0 }} />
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
                <span>{loading ? 'Envoi...' : 'Envoyer le lien'}</span>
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

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
              marginTop: 12,
            }}
          >
            {mode === 'login' && (
              <button
                type="button"
                className="text-link-btn"
                onClick={() => {
                  setLoginMethod((prev) => (prev === 'phone' ? 'email' : 'phone'));
                  setError('');
                }}
              >
                {loginMethod === 'phone'
                  ? 'Se connecter avec un email (ancien compte)'
                  : 'Se connecter avec un numéro'}
              </button>
            )}
            {mode === 'login' && loginMethod === 'email' && (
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
                onClick={() => {
                  setLoginMethod('email');
                  switchMode('login');
                }}
              >
                Retour à la connexion
              </button>
            )}
          </div>
        </form>

        <p className="auth-security-note">
          Authentification sécurisée par Supabase · Numéro protégé et visible uniquement par toi et les admins.
        </p>
      </div>
    </div>
  );
}
