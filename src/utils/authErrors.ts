export function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Email ou mot de passe incorrect.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirme d’abord ton adresse email via le lien reçu dans ta boîte mail.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Un compte existe déjà avec cet email. Connecte-toi plutôt.';
  }
  if (lower.includes('password should be at least')) {
    return 'Le mot de passe doit contenir au moins 6 caractères.';
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'Adresse email invalide.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Trop de tentatives. Réessaie dans quelques instants.';
  }
  if (lower.includes('network') || lower.includes('fetch')) {
    return 'Impossible de joindre le serveur Supabase. Vérifie ta connexion.';
  }
  return message;
}
