import type { Page } from '@playwright/test';
import { ME, expect, juzRow, test } from './mock';

const KHATM = '/?khatm=c-1';
const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const mine = (page: Page) => page.getByRole('region', { name: 'Mes juz à lire' });
const tab = (page: Page, name: string | RegExp) => page.getByRole('navigation').getByRole('button', { name }).filter({ visible: true });
const drawer = (page: Page) => page.getByRole('dialog');
const openJuz = (page: Page, n: number) => btn(page, `Juz ${n}, voir le détail`).click();
const juz = (mock: { db: { kamil_juz_assignments: Record<string, unknown>[] } }, n: number, c = 'c-1') =>
  mock.db.kamil_juz_assignments.find((r) => r.community_id === c && r.juz_number === n)!;
const called = (mock: { calls: { path: string }[] }, part: string) => mock.calls.filter((c) => c.path.includes(part)).length;

test.describe('Lire et valider', () => {
  test('valider puis annuler son juz', async ({ page, mock }) => {
    await page.goto(KHATM);
    await mine(page).getByRole('button', { name: 'Juz 5' }).click();
    await expect(page.getByText(/Alhamdulillah|validé/i).first()).toBeVisible();
    await expect(mine(page).getByText('1 restant')).toBeVisible();
    expect(juz(mock, 5).completed).toBe(true);
    await mine(page).getByRole('button', { name: 'Juz 5' }).click();
    await expect(mine(page).getByText('2 restants')).toBeVisible();
    expect(juz(mock, 5).completed).toBe(false);
  });

  test('un double appui ne valide qu’une fois', async ({ page, mock }) => {
    await page.goto(KHATM);
    await mine(page).getByRole('button', { name: 'Juz 5' }).dblclick();
    await expect(mine(page).getByText('1 restant')).toBeVisible();
    expect(juz(mock, 5).completed).toBe(true);
  });

  test('un refus du serveur est signalé et rien ne change à l’écran', async ({ page, mock }) => {
    mock.denyWrites = true;
    await page.goto(KHATM);
    await mine(page).getByRole('button', { name: 'Juz 5' }).click();
    await expect(page.getByRole('alert')).toContainText('Modification refusée');
    await expect(mine(page).getByText('2 restants')).toBeVisible();
  });

  test('prendre un juz libre, noter, puis le libérer', async ({ page, mock }) => {
    await page.goto(KHATM);
    await openJuz(page, 16);
    await drawer(page).getByRole('button', { name: 'Prendre le juz 16' }).click();
    await expect(mine(page).getByRole('button', { name: 'Juz 16' })).toBeVisible();
    await openJuz(page, 16);
    await drawer(page).getByLabel('Note d\'avancement').fill('Page 310');
    await drawer(page).getByRole('button', { name: 'Enregistrer la note' }).click();
    await expect.poll(() => juz(mock, 16).note).toBe('Page 310');
    await drawer(page).getByRole('button', { name: /Libérer ce juz/ }).click();
    await expect(mine(page).getByRole('button', { name: 'Juz 16' })).toBeHidden();
    expect(juz(mock, 16).user_id).toBeNull();
  });

  test('marquer la moitié lue', async ({ page, mock }) => {
    await page.goto(KHATM);
    await openJuz(page, 5);
    await drawer(page).getByRole('button', { name: /1er Hizb/ }).click();
    await expect.poll(() => juz(mock, 5).half_done).toBe(true);
  });

  test('réserver plusieurs juz ; la fenêtre reste ouverte si un juz vient d’être pris', async ({ page, mock }) => {
    await page.goto(KHATM);
    await btn(page, 'Prendre plusieurs juz').click();
    await drawer(page).getByRole('button', { name: /^17/ }).click();
    await drawer(page).getByRole('button', { name: /^18/ }).click();
    Object.assign(juz(mock, 17), { user_id: 'u-awa' });
    await drawer(page).getByRole('button', { name: /^Réserver/ }).click();
    await expect(page.getByRole('alert')).toContainText('vient d’être pris');
    await expect(drawer(page).getByRole('button', { name: 'Réserver (1)' })).toBeEnabled();
    await drawer(page).getByRole('button', { name: 'Réserver (1)' }).click();
    await expect(drawer(page)).toBeHidden();
    expect(juz(mock, 18).user_id).toBe(ME);
  });

  test('filtrer, chercher et passer en liste', async ({ page }) => {
    await page.goto(KHATM);
    await btn(page, /^Validés/).click();
    await expect(btn(page, /voir le détail/)).toHaveCount(7);
    await btn(page, /^Tous/).click();
    await page.getByRole('searchbox', { name: /Chercher un juz/ }).fill('ibou');
    await expect(btn(page, /voir le détail/)).toHaveCount(3);
    await page.getByRole('searchbox', { name: /Chercher un juz/ }).fill('');
    await btn(page, 'Vue liste').click();
    await expect(page.getByRole('row')).toHaveCount(31);
    await page.getByRole('row').getByRole('button', { name: 'Juz 4', exact: true }).click();
    await expect(drawer(page).getByRole('heading', { name: 'Juz 4' })).toBeVisible();
  });
});

test('vendredi : confirmer un juz et en libérer un autre', async ({ page, mock }) => {
  await page.clock.setFixedTime(new Date('2026-12-25T10:30:00Z'));
  await page.goto(KHATM);
  await expect(page.getByText(/Peux-tu terminer avant/)).toBeVisible();
  await expect(page.getByText(/tu peux les libérer pour prévenir/)).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/[{}]|undefined/);
  if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/vendredi-${page.viewportSize()!.width}.png` });
  const row = (n: number) => page.locator('.action-card-row').filter({ hasText: `Juz ${n}` });
  await row(4).getByRole('button').first().click();
  await expect.poll(() => juz(mock, 4).friday_confirmed).toBe(true);
  await row(5).getByRole('button').last().click();
  await expect.poll(() => juz(mock, 5)).toMatchObject({ user_id: null, released_for_help: true });
  await expect(page.getByText(/Peux-tu terminer avant/)).toBeHidden();
});

test.describe('Administrer un Khatm', () => {
  test.beforeEach(({ page }) => { page.on('dialog', (d) => void d.accept()); });

  test('annuler une validation et réattribuer', async ({ page, mock }) => {
    await page.goto(KHATM);
    await openJuz(page, 1);
    await drawer(page).getByRole('button', { name: /Déverrouiller/ }).click();
    await drawer(page).getByRole('button', { name: /Confirmer l'annulation/ }).click();
    await expect.poll(() => juz(mock, 1).completed).toBe(false);
    await drawer(page).getByLabel(/Lecteur assigné/).selectOption('u-fatou');
    await expect.poll(() => juz(mock, 1).user_id).toBe('u-fatou');
  });

  test('nommer un admin puis retirer un membre', async ({ page, mock }) => {
    await page.goto(`${KHATM}&vue=lecteurs`);
    const awa = page.getByRole('article').filter({ hasText: 'Awa Test' });
    await awa.getByRole('button', { name: 'Nommer admin' }).click();
    await expect(awa.getByRole('button', { name: 'Retirer admin' })).toBeVisible();
    const ibou = page.getByRole('article').filter({ hasText: 'Ibou Test' });
    await ibou.getByRole('button', { name: 'Retirer', exact: true }).click();
    await expect(ibou).toBeHidden();
    expect(mock.db.kamil_members.some((m) => m.user_id === 'u-ibou')).toBe(false);
  });

  test('clôturer le tour ; en cas d’échec la fenêtre reste ouverte', async ({ page, mock }) => {
    await page.goto(KHATM);
    await btn(page, /^Clôturer/).click();
    mock.failOn = 'close_kamil_round';
    const confirm = drawer(page).getByRole('button', { name: /Archiver et ouvrir le tour 5/ });
    await confirm.click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(confirm).toBeEnabled();
    mock.failOn = null;
    await confirm.click();
    await expect(drawer(page)).toBeHidden();
    await expect(page.getByText(/^Tour 5,/)).toBeVisible();
  });

  test('régler les rappels et prévenir les lecteurs', async ({ page, mock }) => {
    await page.goto(`${KHATM}&vue=rappels`);
    await page.getByRole('checkbox', { name: 'Rappels automatiques' }).click();
    await expect(page.getByText('Aucun rappel ne part pour ce Khatm.')).toBeVisible();
    expect(mock.db.kamil_communities.find((c) => c.id === 'c-1')!.reminders_enabled).toBe(false);
    await btn(page, '14 j').click();
    await expect.poll(() => mock.db.kamil_communities.find((c) => c.id === 'c-1')!.duration_days).toBe(14);
    await btn(page, 'Tous les membres').click();
    await expect.poll(() => called(mock, 'send_kamil_reminder_notifications')).toBe(1);
  });

  test('l’aperçu d’un autre jour ne change rien au tableau', async ({ page }) => {
    await page.goto(`${KHATM}&vue=rappels`);
    await page.getByText('Aperçu d’un autre jour').click();
    await page.getByRole('group', { name: 'Simulateur de jour' }).getByRole('button', { name: 'Ven' }).click();
    await expect(page.getByText('Aperçu du vendredi')).toBeVisible();
    await expect(btn(page, 'Tous les membres')).toBeHidden();
    await expect(btn(page, 'Reprendre')).toBeDisabled();
    await expect(btn(page, 'Pause')).toBeDisabled();
    await expect(btn(page, '14 j')).toBeDisabled();
    await expect(page.getByRole('checkbox', { name: 'Rappels automatiques' })).toBeDisabled();
    await page.getByText('Heure d’envoi et derniers envois').click();
    await expect(btn(page, 'Envoyer les rappels du jour')).toBeDisabled();
    await tab(page, /30 juz/).click();
    await expect(page.getByText(/Peux-tu terminer avant/)).toBeHidden();
    await expect(page.getByText('Jour de rappel', { exact: true })).toBeVisible();
  });
});

test.describe('Groupes', () => {
  test('créer un Khatm', async ({ page, mock }) => {
    await page.goto('/');
    await btn(page, 'Créer un Khatm').click();
    await drawer(page).getByLabel('Nom du Khatm').fill('Khatm du quartier');
    await btn(page, 'Créer ce Khatm').click();
    await expect(page.getByRole('heading', { name: 'Khatm du quartier' })).toBeVisible();
    await expect(page).toHaveURL(/khatm=c-3/);
    expect(mock.db.kamil_communities).toHaveLength(3);
  });

  test('rejoindre par code, bon et mauvais', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel(/Rejoindre par code/).fill('FAUX');
    await btn(page, 'Rejoindre').click();
    await expect(page.getByRole('alert')).toContainText('introuvable');
    await page.getByLabel(/Rejoindre par code/).fill('AMIS99');
    await btn(page, 'Rejoindre').click();
    await expect(page.getByRole('heading', { name: 'Khatm des amis' }).first()).toBeVisible();
    await expect(page).toHaveURL(/khatm=c-9/);
  });

  test('rejoindre par lien d’invitation', async ({ page }) => {
    await page.goto('/?join=AMIS99');
    await expect(page.getByRole('heading', { name: 'Khatm des amis' }).first()).toBeVisible();
    await expect(page).toHaveURL(/khatm=c-9/);
    expect(page.url()).not.toContain('join=');
  });

  test('sans aucun Khatm, l’accueil dit quoi faire', async ({ page, mock }) => {
    Object.assign(mock.db, { kamil_communities: [], kamil_members: [], kamil_juz_assignments: [] });
    await page.goto('/');
    await expect(page.getByText('Aucun Khatm pour l’instant')).toBeVisible();
  });

  test('un invité ne voit pas les commandes d’admin', async ({ page }) => {
    await page.goto('/?khatm=c-2');
    await expect(page.getByRole('heading', { name: 'Cercle du mois' })).toBeVisible();
    await expect(btn(page, /^Clôturer/)).toHaveCount(0);
    await tab(page, /Lecteurs/).click();
    await expect(btn(page, /Nommer admin|Retirer/)).toHaveCount(0);
    await tab(page, /Rappels/).click();
    await expect(page.getByRole('checkbox', { name: 'Rappels automatiques' })).toBeDisabled();
    await expect(page.getByText('Envoyer une notification')).toHaveCount(0);
  });

  test('30 juz sur 30 et cycle terminé', async ({ page, mock }) => {
    for (let n = 1; n <= 30; n++) Object.assign(juz(mock, n), { user_id: 'u-awa', completed: true, completed_at: '2026-12-27T08:00:00Z', half_done: false });
    await page.clock.setFixedTime(new Date('2026-12-28T10:00:00Z'));
    await page.goto(KHATM);
    await expect(page.getByText('Clôture atteinte')).toBeVisible();
    await expect(btn(page, /^Juz \d+, validé$/)).toHaveCount(30);
    await expect(page.getByText(/NaN|undefined|Invalid Date/)).toHaveCount(0);
  });
});

test.describe('Navigation et pannes', () => {
  test('« Retour » ferme la fenêtre, puis change d’onglet, puis revient à l’accueil', async ({ page }) => {
    await page.goto('/');
    await btn(page, 'Ouvrir Khatm Famille Teranga').click();
    await tab(page, /Lecteurs/).click();
    await expect(page).toHaveURL(/khatm=c-1&vue=lecteurs/);
    await btn(page, /Paramètres/).click();
    await expect(drawer(page)).toBeVisible();
    await page.goBack();
    await expect(drawer(page)).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Lecteurs et rôles' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Khatm Famille Teranga' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: /^Salam/ })).toBeVisible();
  });

  test('actualiser garde l’écran ouvert', async ({ page }) => {
    await page.goto(`${KHATM}&vue=historique`);
    await expect(page.getByRole('heading', { name: 'Historique des clôtures' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Historique des clôtures' })).toBeVisible();
  });

  test('lien vers un Khatm inaccessible', async ({ page }) => {
    await page.goto('/?khatm=inconnu');
    await expect(page.getByRole('alert')).toContainText('n’existe plus');
    await expect(page.getByRole('heading', { name: /^Salam/ })).toBeVisible();
    await expect(page).not.toHaveURL(/khatm=/);
  });

  test('panne au chargement : message et « Réessayer »', async ({ page, mock }) => {
    mock.failOn = 'kamil_communities';
    await page.goto('/');
    await expect(page.getByText(/n’ont pas pu être chargés/)).toBeVisible();
    await expect(page.getByText('Aucun Khatm pour l’instant')).toHaveCount(0);
    mock.failOn = null;
    await btn(page, 'Réessayer').click();
    await expect(page.getByRole('heading', { name: /^Salam/ })).toBeVisible();
  });
});

test.describe('Compte', () => {
  test('modifier son nom, changer le code, se déconnecter', async ({ page, mock }) => {
    await page.goto(KHATM);
    await btn(page, /Paramètres/).click();
    await drawer(page).getByLabel('Nom affiché').fill('Aminata Nouveau');
    await drawer(page).getByRole('button', { name: 'Enregistrer mon profil' }).click();
    await expect.poll(() => mock.db.profiles[0].name).toBe('Aminata Nouveau');
    await drawer(page).getByLabel(/Code \/ lien personnalisé/).fill('FAMILLE');
    await drawer(page).getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => mock.db.kamil_communities.find((c) => c.id === 'c-1')!.code).toBe('FAMILLE');
    await drawer(page).getByRole('button', { name: 'Se déconnecter' }).click();
    await expect(btn(page, 'Se connecter')).toBeVisible();
  });

  test('notifications : valider depuis la notification et tout marquer lu', async ({ page, mock }) => {
    await page.goto('/');
    await btn(page, /^Notifications, 2 non lues/).click();
    await drawer(page).getByRole('button', { name: /J'ai terminé Juz 4/ }).click();
    await expect.poll(() => juz(mock, 4).completed).toBe(true);
    await drawer(page).getByRole('button', { name: 'Tout marquer comme lu' }).click();
    await expect.poll(() => mock.db.kamil_notifications.every((n) => n.read_at)).toBe(true);
  });

  test.describe('sans session', () => {
  test.use({ signedIn: false });

  test('connexion refusée puis réussie', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Numéro WhatsApp').fill('77 000 00 01');
    await page.getByLabel('Mot de passe', { exact: true }).fill('mauvais-mdp');
    await btn(page, 'Se connecter').click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('alert')).not.toContainText('Invalid');
    await page.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe-de-test');
    await btn(page, 'Se connecter').click();
    await expect(page.getByRole('heading', { name: /^Salam/ })).toBeVisible();
  });

  test('inscription et mot de passe oublié', async ({ page, mock }) => {
    await page.goto('/');
    await btn(page, 'Mot de passe oublié ?').click();
    await page.getByLabel('Numéro WhatsApp').fill('77 000 00 01');
    await btn(page, 'Demander un code').click();
    await expect(page.getByRole('status')).toContainText('Demande envoyée');
    await page.getByLabel(/Code reçu/).fill('123456');
    await page.getByLabel('Nouveau mot de passe').fill('mot-de-passe-de-test');
    await btn(page, 'Changer mon mot de passe').click();
    await expect(page.getByRole('status')).toContainText('Mot de passe mis à jour');
    await btn(page, 'Créer un compte').click();
    await page.getByLabel('Prénom / Nom').fill('Nouvelle Personne');
    await page.getByLabel('Numéro WhatsApp').fill('77 000 00 99');
    await page.getByLabel('Mot de passe', { exact: true }).fill('court');
    await btn(page, 'Créer mon compte').click();
    await expect(page.getByRole('alert')).toContainText('8 caractères');
    await page.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe-de-test');
    await btn(page, 'Créer mon compte').click();
    await expect(page.getByRole('heading', { name: /^Salam/ })).toBeVisible();
    const signup = mock.calls.find((c) => c.path.endsWith('phone-signup'));
    expect(signup?.body).toMatchObject({ phone: '+221770000099', fullName: 'Nouvelle Personne' });
  });

  });

  test('Super-Admin : code de réinitialisation et suppression protégée', async ({ page, mock }) => {
    page.on('dialog', (d) => void d.accept());
    mock.superAdmin = true;
    await page.goto('/');
    await btn(page, 'Back-office').click();
    await drawer(page).getByRole('button', { name: 'Générer le code' }).click();
    await expect(drawer(page).getByText('123456')).toBeVisible();
    await drawer(page).getByRole('button', { name: 'Supprimer' }).first().click();
    const del = drawer(page).getByRole('button', { name: 'Supprimer définitivement' });
    await expect(del).toBeDisabled();
    await drawer(page).getByLabel(/Suppression définitive/).fill('Khatm Famille Teranga');
    await del.click();
    await expect.poll(() => mock.db.kamil_communities.some((c) => c.id === 'c-1')).toBe(false);
    await drawer(page).getByRole('button', { name: 'Comptes' }).click();
    await expect(drawer(page).getByText('Awa Test')).toBeVisible();
  });
});

test('plus de 1000 lignes de juz : rien n’est tronqué', async ({ page, mock }) => {
  for (let c = 0; c < 40; c++) for (let n = 1; n <= 30; n++) mock.db.kamil_juz_assignments.unshift(juzRow(`autre-${c}`, n));
  await page.goto(KHATM);
  await expect(mine(page).getByRole('button', { name: 'Juz 6' })).toBeVisible();
});
