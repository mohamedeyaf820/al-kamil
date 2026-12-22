import webpush from "npm:web-push@3.6.7";
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

/** Prévient les Super-Admins qu'une personne attend un code. Les échecs sont sans conséquence. */
export async function notifySuperAdmins(sb: SupabaseClient, name: string): Promise<void> {
  const { data: rows } = await sb
    .from("kamil_automation_secrets")
    .select("key,value")
    .in("key", ["vapid_public_key", "vapid_private_key"]);
  const secrets = new Map((rows ?? []).map((r) => [String(r.key), String(r.value)]));
  const pub = secrets.get("vapid_public_key");
  const priv = secrets.get("vapid_private_key");
  if (!pub || !priv) return;
  webpush.setVapidDetails("mailto:contact@alkamil.app", pub, priv);

  const { data: admins } = await sb.from("kamil_super_admins").select("user_id");
  const ids = (admins ?? []).map((a) => String(a.user_id));
  if (ids.length === 0) return;
  const { data: subs } = await sb
    .from("kamil_push_subscriptions")
    .select("endpoint,p256dh,auth")
    .in("user_id", ids);

  const payload = JSON.stringify({
    title: "Mot de passe oublié",
    body: `${name} attend un code. Ouvre le back-office.`,
    url: "https://al-kamil-mocha.vercel.app",
    tag: "reset-request",
  });
  await Promise.allSettled(
    (subs ?? []).map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)
    )
  );
}
