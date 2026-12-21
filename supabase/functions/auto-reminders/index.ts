import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const APP_URL = "https://al-kamil-mocha.vercel.app";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: CORS_HEADERS });
}

function addDaysIso(weekId: string, days: number): string {
  const d = new Date(`${weekId}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function sendWhatsAppMessage(
  phone: string,
  text: string,
  isReleaseQuestion: boolean,
  token: string | undefined,
  phoneNumberId: string | undefined
): Promise<boolean> {
  if (!token || !phoneNumberId) return false;
  const to = phone.replace(/[^0-9]/g, "");
  if (to.length < 8) return false;

  const payload = isReleaseQuestion
    ? {
        messaging_product: "whatsapp",
        to,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text },
          action: {
            buttons: [
              { type: "reply", reply: { id: "confirm_juz", title: "Je confirme" } },
              { type: "reply", reply: { id: "release_juz", title: "Liberer mon juz" } },
            ],
          },
        },
      }
    : {
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { preview_url: false, body: text },
      };

  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return res.ok;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Missing Supabase server config" }, 500);
  }

  const sb = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const body = (await req.json().catch(() => ({}))) as {
    communityId?: string;
    force?: boolean;
  };
  const force = Boolean(body.force);
  const targetCommunityId = typeof body.communityId === "string" ? body.communityId : null;

  // Read automation secrets from locked-down internal table
  const { data: secretRows } = await sb
    .from("kamil_automation_secrets")
    .select("key, value")
    .in("key", ["cron_secret", "vapid_public_key", "vapid_private_key"]);

  const secretMap = new Map<string, string>();
  for (const row of secretRows ?? []) secretMap.set(row.key, row.value);

  const cronHeader = req.headers.get("x-cron-secret") ?? "";
  const isCronAuth = Boolean(cronHeader) && cronHeader === secretMap.get("cron_secret");

  if (!isCronAuth) {
    const authHeader = req.headers.get("authorization") ?? "";
    const jwt = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
    if (!jwt || !targetCommunityId) return json({ error: "Unauthorized" }, 401);
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt);
    if (userErr || !userData.user) return json({ error: "Unauthorized" }, 401);
    const { data: member } = await sb
      .from("kamil_members")
      .select("role")
      .eq("community_id", targetCommunityId)
      .eq("user_id", userData.user.id)
      .maybeSingle();
    if (!member || member.role !== "admin") return json({ error: "Forbidden" }, 403);
  }

  const vapidPub = secretMap.get("vapid_public_key") ?? "";
  const vapidPriv = secretMap.get("vapid_private_key") ?? "";
  const pushReady = Boolean(vapidPub && vapidPriv);
  if (pushReady) {
    webpush.setVapidDetails("mailto:contact@alkamil.app", vapidPub, vapidPriv);
  }

  const waToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const waPhoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const whatsappConfigured = Boolean(waToken && waPhoneId);

  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const currentHour = now.getUTCHours();
  const dayOfWeek = now.getUTCDay();

  let commQuery = sb.from("kamil_communities").select("*");
  if (targetCommunityId) commQuery = commQuery.eq("id", targetCommunityId);
  const { data: communities } = await commQuery;

  const results: Array<Record<string, unknown>> = [];

  for (const c of communities ?? []) {
    if (!c.reminders_enabled && !force) continue;
    if (!force && Number(c.reminder_hour ?? 9) !== currentHour) continue;

    const durationDays = Number(c.duration_days ?? 7);
    const closingDateIso = addDaysIso(c.current_week_id, Math.max(0, durationDays - 1));
    const reminderDays: number[] = Array.isArray(c.reminder_days) ? c.reminder_days : [];
    const remindAllDays: number[] = Array.isArray(c.remind_all_days) ? c.remind_all_days : [];
    const releaseDay = c.release_suggestion_day === null ? null : Number(c.release_suggestion_day);

    const { data: members } = await sb
      .from("kamil_members")
      .select("user_id")
      .eq("community_id", c.id);
    const memberIds = (members ?? []).map((m) => m.user_id as string);
    if (memberIds.length === 0) continue;

    const { data: profiles } = await sb
      .from("kamil_profiles")
      .select("id, name, phone, reminders_muted, push_opt_in")
      .in("id", memberIds);

    const { data: assignments } = await sb
      .from("kamil_juz_assignments")
      .select("juz_number, user_id, completed, friday_confirmed, released_for_help")
      .eq("community_id", c.id);

    const { data: pushSubs } = await sb
      .from("kamil_push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .in("user_id", memberIds);

    const byUser = new Map<string, Array<{ juz_number: number; completed: boolean; friday_confirmed: boolean | null }>>();
    const releasedJuz: number[] = [];
    let completedTotal = 0;

    for (const a of assignments ?? []) {
      if (a.completed) completedTotal += 1;
      if (!a.user_id && a.released_for_help) releasedJuz.push(a.juz_number);
      if (a.user_id) {
        const list = byUser.get(a.user_id) ?? [];
        list.push(a);
        byUser.set(a.user_id, list);
      }
    }

    const modes: string[] = [];
    if (todayIso >= closingDateIso) {
      modes.push("closing_summary");
    } else if (releaseDay === dayOfWeek) {
      modes.push("release_suggestion");
      if (releasedJuz.length > 0) modes.push("available_juz");
    } else if (remindAllDays.includes(dayOfWeek)) {
      modes.push("all");
    } else if (reminderDays.includes(dayOfWeek)) {
      modes.push("pending");
    } else if (force) {
      modes.push("pending");
    }

    for (const mode of modes) {
      if (!force) {
        const { data: existingRun } = await sb
          .from("kamil_cron_runs")
          .select("id")
          .eq("community_id", c.id)
          .eq("week_id", c.current_week_id)
          .eq("run_date", todayIso)
          .eq("mode", mode)
          .maybeSingle();
        if (existingRun) continue;
      }

      let inAppSent = 0;
      let pushSent = 0;
      let whatsappSent = 0;

      const notifRows: Array<Record<string, unknown>> = [];
      const recipientMessages: Array<{
        userId: string;
        phone: string;
        pushOptIn: boolean;
        title: string;
        body: string;
        waText: string;
        isRelease: boolean;
      }> = [];

      const thankedNames = (profiles ?? [])
        .filter((p) => (byUser.get(p.id) ?? []).some((x) => x.completed))
        .map((p) => p.name as string);

      for (const p of profiles ?? []) {
        if (p.reminders_muted && mode !== "closing_summary" && mode !== "available_juz") continue;
        const userJuz = byUser.get(p.id) ?? [];
        const pending = userJuz.filter((j) => !j.completed).map((j) => j.juz_number).sort((a, b) => a - b);
        const unconfirmed = userJuz
          .filter((j) => !j.completed && j.friday_confirmed !== true)
          .map((j) => j.juz_number)
          .sort((a, b) => a - b);

        let title = "";
        let msg = "";
        let type = "reminder";
        let juzNum: number | null = pending[0] ?? null;

        if (mode === "closing_summary") {
          type = "round_closed";
          title = `Bilan de cloture - ${c.name}`;
          msg = `${completedTotal}/30 juz valides pour ce tour #${c.round_number}. Merci a ${
            thankedNames.length ? thankedNames.join(", ") : "tous les lecteurs"
          }.`;
          juzNum = null;
        } else if (mode === "release_suggestion") {
          if (unconfirmed.length === 0) continue;
          type = "release_suggestion";
          title = `Peux-tu terminer ton juz avant cloture ?`;
          msg = `Juz ${unconfirmed.join(", ")} (${c.name}) : confirme ta lecture ou libere-le pour les volontaires.`;
          juzNum = unconfirmed[0] ?? null;
        } else if (mode === "available_juz") {
          if (pending.length > 0 || releasedJuz.length === 0) continue;
          type = "juz_available";
          title = `Entraide : ${releasedJuz.length} juz disponible(s)`;
          msg = `Juz ${releasedJuz.sort((a, b) => a - b).join(", ")} libre(s) dans ${c.name}. Veux-tu aider le groupe ?`;
          juzNum = releasedJuz[0] ?? null;
        } else if (mode === "all") {
          title = `Rappel de lecture - ${c.name}`;
          msg =
            pending.length > 0
              ? `N'oublie pas de lire et valider : Juz ${pending.join(", ")}.`
              : `Merci pour ta participation a ${c.name}.`;
        } else {
          if (pending.length === 0) continue;
          title = `Rappel : Juz ${pending.join(", ")}`;
          msg = `${c.name} : il te reste Juz ${pending.join(", ")} a valider avant le ${closingDateIso}.`;
        }

        notifRows.push({
          community_id: c.id,
          user_id: p.id,
          type,
          title,
          body: msg,
          juz_number: juzNum,
        });

        recipientMessages.push({
          userId: p.id,
          phone: String(p.phone ?? ""),
          pushOptIn: p.push_opt_in !== false,
          title,
          body: msg,
          waText: `${title}\n${msg}\n${APP_URL}`,
          isRelease: mode === "release_suggestion",
        });
      }

      if (notifRows.length > 0) {
        const { error: insErr } = await sb.from("kamil_notifications").insert(notifRows);
        if (!insErr) inAppSent = notifRows.length;
      }

      for (const r of recipientMessages) {
        if (pushReady && r.pushOptIn && c.push_reminders_enabled !== false) {
          const userSubs = (pushSubs ?? []).filter((s) => s.user_id === r.userId);
          for (const sub of userSubs) {
            try {
              await webpush.sendNotification(
                { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
                JSON.stringify({ title: r.title, body: r.body, url: APP_URL, tag: `${c.id}-${mode}` })
              );
              pushSent += 1;
            } catch (err) {
              const code = Number((err as { statusCode?: number })?.statusCode ?? 0);
              if (code === 404 || code === 410) {
                await sb.from("kamil_push_subscriptions").delete().eq("id", sub.id);
              }
            }
          }
        }

        if (whatsappConfigured && r.phone) {
          const sent = await sendWhatsAppMessage(r.phone, r.waText, r.isRelease, waToken, waPhoneId);
          if (sent) whatsappSent += 1;
        }
      }

      await sb.from("kamil_cron_runs").upsert(
        {
          community_id: c.id,
          week_id: c.current_week_id,
          run_date: todayIso,
          mode,
          in_app_sent: inAppSent,
          push_sent: pushSent,
          whatsapp_sent: whatsappSent,
        },
        { onConflict: "community_id,week_id,run_date,mode" }
      );

      results.push({
        communityId: c.id,
        communityName: c.name,
        mode,
        inAppSent,
        pushSent,
        whatsappSent,
      });
    }
  }

  return json({ ok: true, whatsappConfigured, pushReady, results }, 200);
});
