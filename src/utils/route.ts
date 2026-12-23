import type { ActiveTab } from '../types/kamil';

/** Khatm et onglet ouverts, gardés dans l'adresse pour que « Retour » et l'actualisation fonctionnent. */
export interface AppRoute {
  communityId: string | null;
  tab: ActiveTab;
}

const TAB_SLUGS: Record<ActiveTab, string> = {
  board: 'juz',
  participants: 'lecteurs',
  reminders: 'rappels',
  history: 'historique',
};

export function readRoute(search: string): AppRoute {
  const params = new URLSearchParams(search);
  const slug = params.get('vue');
  const tab = (Object.keys(TAB_SLUGS) as ActiveTab[]).find((t) => TAB_SLUGS[t] === slug) ?? 'board';
  return { communityId: params.get('khatm') || null, tab };
}

/** Garde les autres paramètres, dont `join` (lien d'invitation). */
export function writeRoute(search: string, route: AppRoute): string {
  const params = new URLSearchParams(search);
  params.delete('khatm');
  params.delete('vue');
  if (route.communityId) {
    params.set('khatm', route.communityId);
    if (route.tab !== 'board') params.set('vue', TAB_SLUGS[route.tab]);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}
