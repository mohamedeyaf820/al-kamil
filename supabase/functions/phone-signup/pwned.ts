/**
 * Mot de passe présent dans une fuite connue ? (Pwned Passwords, gratuit)
 * Seuls les 5 premiers caractères de l'empreinte SHA-1 sont envoyés.
 * Si le service ne répond pas, on laisse passer.
 */
export async function isLeakedPassword(password: string): Promise<boolean> {
  try {
    const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password));
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    const res = await fetch(`https://api.pwnedpasswords.com/range/${hex.slice(0, 5)}`, {
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const suffix = hex.slice(5);
    return (await res.text()).split('\n').some((line) => {
      const [candidate, count] = line.trim().split(':');
      return candidate === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
}

export const LEAKED_PASSWORD_MESSAGE =
  'Ce mot de passe figure dans une fuite de données connue. Choisis-en un autre.';
