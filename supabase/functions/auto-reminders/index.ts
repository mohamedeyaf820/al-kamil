import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { initPush, sendPush, sendWA } from "./channels.ts";

const H = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const J = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: H });
const APP_URL = "https://al-kamil-mocha.vercel.app";

function addDays(dateId: string, days: number): string {
  const d = new Date(`${dateId}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: H });
  if (req.method !== "POST") return J({ error: "Method not allowed" }, 405);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const body = await req.json().catch(() => ({}));
  const force = Boolean(body.force);
  const cid = typeof body.communityId === "string" ? body.communityId : null;

  const { data: secretRows } = await sb
    .from("kamil_automation_secrets")
    .select("key,value")
    .in("key", ["cron_secret", "vapid_public_key", "vapid_private_key"]);
  const secrets = new Map<string, string>();
  for (const r of secretRows ?? []) secrets.set(r.key, r.value);

  const cronHeader = req.headers.get("x-cron-secret");
  const cronOk = Boolean(cronHeader) && cronHeader === secrets.get("cron_secret");
  if (!cronOk) {
    const auth = req.headers.get("authorization") ?? "";
    const jwt = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
    if (!jwt || !cid) return J({ error: "Unauthorized" }, 401);
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt);
    if (userErr || !userData.user) return J({ error: "Unauthorized" }, 401);
    const { data: membership } = await sb
      .from("kamil_members")
      .select("role")
      .eq("community_id", cid)
      .eq("user_id", userData.user.id)
      .maybeSingle();
    if (!membership || membership.role !== "admin") return J({ error: "Forbidden" }, 403);
  }

  const pushOk = initPush(secrets.get("vapid_public_key") ?? "", secrets.get("vapid_private_key") ?? "");
  const waToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const waPhoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const waOk = Boolean(waToken && waPhoneId);

  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const hour = now.getUTCHours();
  const dow = now.getUTCDay();

  let query = sb.from("kamil_communities").select("*");
  if (cid) query = query.eq("id", cid);
  const { data: communities, error: commErr } = await query;
  if (commErr) return J({ error: commErr.message }, 500);

  const results: unknown[] = [];

  for (const c of communities ?? []) {
    const closeIso = addDays(c.current_week_id, Math.max(0, Number(c.duration_days ?? 7) - 1));
    const reminderDays: number[] = Array.isArray(c.reminder_days) ? c.reminder_days : [];
    const allDays: number[] = Array.isArray(c.remind_all_days) ? c.remind_all_days : [];
    const releaseDay = c.release_suggestion_day === null ? null : Number(c.release_suggestion_day);
    const commHour = Number(c.reminder_hour ?? 9);

    // Toutes les conditions (jour, heure, fin de cycle) sont vérifiées dans la RPC.
    if (c.auto_release_enabled) {
      const { data: released, error: relErr } = await sb.rpc("kamil_auto_release", { p_community_id: c.id });
      if (relErr) console.error("auto_release", c.id, relErr.message);
      else if (Number(released) > 0) results.push({ communityId: c.id, mode: "auto_release", released });
    }

    if (!c.reminders_enabled && !force) continue;

    const { data: members } = await sb
      .from("kamil_members")
      .select("user_id,reminders_muted")
      .eq("community_id", c.id);
    const memberIds = (members ?? []).map((m) => String(m.user_id));
    if (memberIds.length === 0) continue;
    const communityMute = new Map<string, boolean>();
    for (const m of members ?? []) communityMute.set(String(m.user_id), Boolean(m.reminders_muted));

    const { data: profiles } = await sb
      .from("kamil_profiles")
      .select("id,name,phone,reminders_muted,preferred_reminder_hour,push_opt_in")
      .in("id", memberIds);
    const { data: assignments } = await sb
      .from("kamil_juz_assignments")
      .select("juz_number,user_id,completed,friday_confirmed,released_for_help")
      .eq("community_id", c.id);
    const { data: subs } = await sb
      .from("kamil_push_subscriptions")
      .select("id,user_id,endpoint,p256dh,auth")
      .in("user_id", memberIds);

    const byUser = new Map<string, { juz: number; done: boolean; confirmed: boolean | null }[]>();
    const releasedJuz: number[] = [];
    let doneCount = 0;
    for (const a of assignments ?? []) {
      if (a.completed) doneCount += 1;
      if (!a.user_id && a.released_for_help) releasedJuz.push(a.juz_number);
      if (a.user_id) {
        const list = byUser.get(a.user_id) ?? [];
        list.push({ juz: a.juz_number, done: Boolean(a.completed), confirmed: a.friday_confirmed });
        byUser.set(a.user_id, list);
      }
    }
    releasedJuz.sort((a, b) => a - b);

    // Le bilan part uniquement le jour de clôture ; rien d'automatique après l'échéance.
    const modes: string[] = [];
    if (today === closeIso) modes.push("closing_summary");
    else if (today > closeIso) {
      if (force) modes.push("pending");
    } else if (releaseDay === dow) {
      modes.push("release_suggestion");
      if (releasedJuz.length > 0) modes.push("available_juz");
    } else if (allDays.includes(dow)) modes.push("all");
    else if (reminderDays.includes(dow) || force) modes.push("pending");

    const thanked = (profiles ?? [])
      .filter((p) => (byUser.get(p.id) ?? []).some((x) => x.done))
      .map((p) => String(p.name));

    for (const mode of modes) {
      let inApp = 0;
      let pushed = 0;
      let wa = 0;
      const notifications: Record<string, unknown>[] = [];
      const recipients: { uid: string; phone: string; pushOptIn: boolean; title: string; body: string }[] = [];

      for (const p of profiles ?? []) {
        const targetHour = p.preferred_reminder_hour ?? commHour;
        if (!force && Number(targetHour) !== hour) continue;

        const muted = Boolean(p.reminders_muted) || Boolean(communityMute.get(p.id));
        if (muted && mode !== "closing_summary" && mode !== "available_juz") continue;

        const mine = byUser.get(p.id) ?? [];
        const pending = mine.filter((x) => !x.done).map((x) => x.juz).sort((a, b) => a - b);
        const unconfirmed = mine
          .filter((x) => !x.done && x.confirmed !== true)
          .map((x) => x.juz)
          .sort((a, b) => a - b);

        let title = "";
        let text = "";
        let type = "reminder";
        let juz: number | null = pending[0] ?? null;

        if (mode === "closing_summary") {
          type = "round_closed";
          title = `Bilan de clôture - ${c.name}`;
          text = `${doneCount}/30 juz validés pour le tour #${c.round_number}. Merci à ${
            thanked.length ? thanked.join(", ") : "tous les lecteurs"
          }.`;
          juz = null;
        } else if (mode === "release_suggestion") {
          if (unconfirmed.length === 0) continue;
          type = "release_suggestion";
          title = "Peux-tu terminer ton juz ?";
          text = `Juz ${unconfirmed.join(", ")} (${c.name}) : confirme ta lecture ou libère-le pour les volontaires.`;
          juz = unconfirmed[0] ?? null;
        } else if (mode === "available_juz") {
          if (pending.length > 0) continue;
          type = "juz_available";
          title = `Entraide : ${releasedJuz.length} juz disponible(s)`;
          text = `Juz ${releasedJuz.join(", ")} libre(s) dans ${c.name}.`;
          juz = releasedJuz[0] ?? null;
        } else if (mode === "all") {
          title = `Rappel de lecture - ${c.name}`;
          text = pending.length > 0
            ? `N'oublie pas de valider : Juz ${pending.join(", ")}.`
            : `Merci pour ta lecture dans ${c.name}.`;
        } else {
          if (pending.length === 0) continue;
          title = `Rappel : Juz ${pending.join(", ")}`;
          text = `${c.name} : il te reste Juz ${pending.join(", ")} avant le ${closeIso}.`;
        }

        notifications.push({
          community_id: c.id,
          user_id: p.id,
          type,
          title: title.slice(0, 140),
          body: text.slice(0, 500),
          juz_number: juz,
        });
        recipients.push({
          uid: p.id,
          phone: String(p.phone ?? ""),
          pushOptIn: p.push_opt_in !== false,
          title,
          body: text,
        });
      }

      if (notifications.length === 0) continue;

      const { error: insertErr } = await sb.from("kamil_notifications").insert(notifications);
      if (insertErr) console.error("notifications", c.id, insertErr.message);
      else inApp = notifications.length;

      for (const r of recipients) {
        if (pushOk && r.pushOptIn && c.push_reminders_enabled !== false) {
          for (const sub of (subs ?? []).filter((s) => s.user_id === r.uid)) {
            const status = await sendPush(sub, { title: r.title, body: r.body, url: `${APP_URL}/?khatm=${c.id}`, tag: `${c.id}-${mode}` });
            if (status === "ok") pushed += 1;
            else if (status === "gone") await sb.from("kamil_push_subscriptions").delete().eq("id", sub.id);
          }
        }
        if (waOk && r.phone) {
          const sent = await sendWA(r.phone, `${r.title} - ${r.body} ${APP_URL}`, mode === "release_suggestion", waToken, waPhoneId);
          if (sent) wa += 1;
        }
      }

      // Plusieurs heures personnelles le même jour : on cumule au lieu d'écraser.
      const { data: previous } = await sb
        .from("kamil_cron_runs")
        .select("in_app_sent,push_sent,whatsapp_sent")
        .eq("community_id", c.id)
        .eq("week_id", c.current_week_id)
        .eq("run_date", today)
        .eq("mode", mode)
        .maybeSingle();
      await sb.from("kamil_cron_runs").upsert(
        {
          community_id: c.id,
          week_id: c.current_week_id,
          run_date: today,
          mode,
          in_app_sent: inApp + (previous?.in_app_sent ?? 0),
          push_sent: pushed + (previous?.push_sent ?? 0),
          whatsapp_sent: wa + (previous?.whatsapp_sent ?? 0),
        },
        { onConflict: "community_id,week_id,run_date,mode" }
      );

      results.push({ communityId: c.id, mode, inApp, pushed, wa });
    }
  }

  return J({ ok: true, whatsappConfigured: waOk, pushReady: pushOk, results });
});
