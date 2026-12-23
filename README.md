# Al-Kamil · Lecture collective du Coran par Juz

Application web mobile-first multi-communautés propulsée par **React + TypeScript + Vite + Supabase (Auth, PostgreSQL, RLS, Realtime)** et polices **Plus Jakarta Sans** et **Scheherazade New** (arabe), servies par l'application elle-même.

## Fonctionnalités

- **Authentification sécurisée Supabase** (numéro WhatsApp + mot de passe ; mot de passe oublié via une demande dans l’application, puis un code à 6 chiffres envoyé sur WhatsApp par le Super-Admin).
- **Multi-communautés avec règles personnalisées par Khatm** :
  - Durée flexible : **1 semaine**, **2 semaines**, **1 mois**, **2 mois** ou nombre de jours personnalisé.
  - Jour de début au choix (Dimanche → Samedi, Samedi → Samedi, etc.).
  - Jours de rappel configurables : rappels ciblés (non validés uniquement) et rappels collectifs (à tous les participants).
  - Jour de **suggestion de libération** : propose de libérer un juz si le lecteur ne peut pas finir avant la clôture, et **notifie automatiquement les autres membres** pour l'entraide.
- **Sécurité côté serveur (PostgreSQL RLS + triggers + RPC atomiques)** :
  - Créateur = **Admin** (gestion des règles, clôture, promotion de co-admins, déverrouillage explicite journalisé).
  - Invités : peuvent valider/décocher/libérer **uniquement leurs propres juz**.
  - Un juz validé est **verrouillé** côté base de données : personne d'autre ne peut le décocher.
- **Notifications en temps réel** (`kamil_notifications`) + partage WhatsApp rapide.

## Déploiement sur Vercel

1. Pousse ce dépôt sur GitHub / GitLab / Bitbucket.
2. Importe le projet dans [Vercel](https://vercel.com/new) (le fichier `vercel.json` est déjà configuré).
3. Ajoute les variables d'environnement dans **Vercel → Settings → Environment Variables** :
   - `VITE_SUPABASE_URL` : URL de ton projet Supabase (`https://<ref>.supabase.co`)
   - `VITE_SUPABASE_PUBLISHABLE_KEY` : clé publishable Supabase (`sb_publishable_...`)
4. Déploie !
5. Applique les migrations de `supabase/migrations/` puis déploie les Edge Functions de `supabase/functions/` (`phone-signup`, `phone-reset`, `auto-reminders`) sans vérification JWT (`--no-verify-jwt`).

Le projet Vercel est relié à GitHub : chaque push sur `main` publie le site automatiquement.

## Développement local

```bash
cp .env.example .env
npm install
npm run dev
```

## Tests

```bash
npm test                          # règles de cycle, de rappel et de téléphone
npx playwright install chromium   # une seule fois
npm run test:e2e                  # parcours complets et accessibilité, mobile et ordinateur
```

Les parcours utilisent un serveur Supabase simulé en mémoire (`e2e/mock.ts`) : ils ne touchent jamais la base de production.
