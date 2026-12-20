# Al-Kamil · Lecture collective du Coran par Juz

Application web mobile-first multi-communautés propulsée par **React + TypeScript + Vite + Supabase (Auth, PostgreSQL, RLS, Realtime)** et calligraphie coranique **Amiri Quran / Noto Naskh Arabic**.

## Fonctionnalités

- **Authentification sécurisée Supabase** (Email + mot de passe, création de compte, mot de passe oublié).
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
5. Dans **Supabase → Authentication → URL Configuration**, ajoute ton URL Vercel (ex. `https://al-kamil.vercel.app`) dans **Site URL** et **Redirect URLs** afin que la confirmation email et la réinitialisation de mot de passe fonctionnent.

## Développement local

```bash
cp .env.example .env
npm install
npm run dev
```
