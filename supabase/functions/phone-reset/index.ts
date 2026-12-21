import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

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
  if (code.length !== 6) {
    return J({ error: "Code a 6 chiffres invalide." }, 400);
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return J({ error: "Mot de passe invalide (min 6 caracteres)." }, 400);
  }

  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const { data: profile } = await sb
    .from("kamil_profiles")
    .select("id")
    .eq("phone", phone)
    .maybeSingle();

  if (!profile) return J({ error: "Code invalide ou expire." }, 400);

  const codeHash = await sha256Hex(code);
  const nowIso = new Date().toISOString();

  const { data: resetRow } = await sb
    .from("kamil_password_resets")
    .select("id")
    .eq("user_id", profile.id)
    .eq("code_hash", codeHash)
    .is("used_at", null)
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!resetRow) return J({ error: "Code invalide ou expire." }, 400);

  const { error: updErr } = await sb.auth.admin.updateUserById(profile.id, {
    password: newPassword,
  });
  if (updErr) return J({ error: updErr.message }, 400);

  await sb
    .from("kamil_password_resets")
    .update({ used_at: nowIso })
    .eq("id", resetRow.id);

  return J({ ok: true }, 200);
});
