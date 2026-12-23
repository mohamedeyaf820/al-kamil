import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { translateAuthError } from '../utils/authErrors';
import { isLeakedPassword, LEAKED_PASSWORD_MESSAGE } from '../utils/pwned';

/** Changer son mot de passe tant qu'on est connecté, sans code ni Admin. */
export function ChangePasswordForm() {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    setBusy(true);
    if (await isLeakedPassword(password)) {
      setBusy(false);
      setError(LEAKED_PASSWORD_MESSAGE);
      return;
    }
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(translateAuthError(updateError.message));
      return;
    }
    setPassword('');
    setMessage('Mot de passe mis à jour.');
  };

  return (
    <form className="form-field" style={{ marginTop: 12 }} onSubmit={handleSubmit}>
      <label htmlFor="new-password" className="form-label">
        Changer mon mot de passe
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          id="new-password"
          type="password"
          className="input"
          autoComplete="new-password"
          placeholder="Nouveau mot de passe"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="submit" className="btn-primary btn-sm" disabled={busy || !password}>
          {busy ? 'Patiente…' : 'Changer'}
        </button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="setting-hint" role="status">{message}</p>}
    </form>
  );
}
