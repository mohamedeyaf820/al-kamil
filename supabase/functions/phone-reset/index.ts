import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { notifySuperAdmins } from "./push.ts";
import { isLeakedPassword, LEAKED_PASSWORD_MESSAGE } from "./pwned.ts";

const H = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const J = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: H });

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: H });
  if (req.method !== "POST") return J({ error: "Method not allowed" }, 405);

  const b = await req.json().catch(() => null);
  if (!b) return J({ error: "Invalid JSON" }, 400);

  const phone = String(b.phone || "").trim();
  const code = String(b.code || "").replace(/[^0-9]/g, "");
  const newPassword = String(b.newPassword || "");
  const digits = phone.replace(/[^0-9]/g, "");

  if (!phone.startsWith("+") || digits.length < 8 || digits.length > 15) {
    return J({ error: "Numero WhatsApp invalide." }, 400);
  }

  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  // Demande de code : la réponse est la même que le numéro existe ou non.
  if (b.action === "request") {
    const rawIp = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "unknown")
      .split(",")[0]
      .trim();
    const ipKey = `reset:${await sha256Hex(rawIp)}`;
    const phoneKey = `reset:${phone}`;
    const since = new Date(Date.now() - 3600000).toISOString();
    for (const [column, value] of [["ip_hash", ipKey], ["phone", phoneKey]]) {
      const { count, error } = await sb
        .from("kamil_signup_attempts")
        .select("id", { count: "exact", head: true })
        .eq(column, value)
        .gt("created_at", since);
      if (error) return J({ error: "Demande impossible. Reessaie." }, 500);
      if ((count ?? 0) >= 5) return J({ error: "Trop de demandes. Reessaie dans 1 heure." }, 429);
    }
    await sb.from("kamil_signup_attempts").insert({ ip_hash: ipKey, phone: phoneKey });

    const { data: account } = await sb
      .from("kamil_profiles")
      .select("id,name")
      .eq("phone", phone)
      .maybeSingle();
    if (account) {
      const { data: pending } = await sb
        .from("kamil_reset_requests")
        .select("created_at")
        .eq("user_id", account.id)
        .maybeSingle();
      const { error } = await sb
        .from("kamil_reset_requests")
        .upsert({ user_id: account.id, created_at: new Date().toISOString() });
      if (error) return J({ error: "Demande impossible. Reessaie." }, 500);
      // Pas de nouvelle alerte pour une demande répétée dans les 10 minutes.
      if (!pending || Date.now() - Date.parse(pending.created_at) > 600000) {
        await notifySuperAdmins(sb, String(account.name)).catch((e) => console.error("notify", e));
      }
    }
    return J({ ok: true }, 200);
  }
  if (code.length !== 6) {
    return J({ error: "Code a 6 chiffres invalide." }, 400);
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return J({ error: "Mot de passe invalide (min 8 caracteres)." }, 400);
  }
  // Avant de consommer le code : un refus ne doit pas le brûler.
  if (await isLeakedPassword(newPassword)) {
    return J({ error: LEAKED_PASSWORD_MESSAGE }, 400);
  }

  const { data: profile } = await sb
    .from("kamil_profiles")
    .select("id")
    .eq("phone", phone)
    .maybeSingle();

  if (!profile) return J({ error: "Code invalide ou expire." }, 400);

  const codeHash = await sha256Hex(code);

  // Vérification atomique côté base : 5 essais maximum par code, usage unique.
  const { data: valid, error: codeErr } = await sb.rpc("kamil_consume_reset_code", {
    p_user_id: profile.id,
    p_code_hash: codeHash,
  });
  if (codeErr) return J({ error: "Verification impossible. Reessaie." }, 500);
  if (!valid) return J({ error: "Code invalide ou expire." }, 400);

  const { error: updErr } = await sb.auth.admin.updateUserById(profile.id, {
    password: newPassword,
  });
  if (updErr) {
    // Le mot de passe a été refusé : le code reste utilisable (la limite de 5 essais s'applique toujours).
    await sb
      .from("kamil_password_resets")
      .update({ used_at: null })
      .eq("user_id", profile.id)
      .eq("code_hash", codeHash);
    return J({ error: updErr.message }, 400);
  }

  return J({ ok: true }, 200);
});
