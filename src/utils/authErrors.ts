export function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Numéro WhatsApp ou mot de passe incorrect.';
  }
  if (lower.includes('email not confirmed')) {
    return 'La confirmation d’email est encore active dans Supabase. Désactive « Confirm email » dans Authentication → Providers → Email ou valide le lien reçu.';
  }
  if (
    lower.includes('user already registered') ||
    lower.includes('already been registered') ||
    lower.includes('idx_kamil_profiles_phone_unique') ||
    lower.includes('duplicate key')
  ) {
    return 'Un compte existe déjà avec ce numéro de téléphone.';
  }
  if (lower.includes('different from the old password')) {
    return 'Choisis un mot de passe différent de l’ancien.';
  }
  if (lower.includes('weak') || lower.includes('pwned')) {
    return 'Ce mot de passe est trop faible ou trop connu. Choisis-en un autre.';
  }
  if (lower.includes('password should be at least')) {
    return 'Le mot de passe doit contenir au moins 8 caractères.';
  }
  if (
    lower.includes('invalid email') ||
    lower.includes('unable to validate email') ||
    lower.includes('email_address_invalid') ||
    (lower.includes('email address') && lower.includes('is invalid'))
  ) {
    return 'Adresse email invalide ou refusée par le serveur.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Trop de tentatives. Réessaie dans quelques instants.';
  }
  if (lower.includes('network') || lower.includes('fetch')) {
    return 'Impossible de joindre le serveur Supabase. Vérifie ta connexion.';
  }
  return message;
}
