import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { isLeakedPassword, LEAKED_PASSWORD_MESSAGE } from "./pwned.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Méthode non autorisée." }, 405);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "Requête JSON invalide." }, 400);
  }

  // Honeypot : un champ invisible que seuls les robots remplissent.
  if (typeof payload.website === "string" && payload.website.trim() !== "") {
    return jsonResponse({ error: "Requête bloquée." }, 400);
  }

  const cleanName = typeof payload.fullName === "string" ? payload.fullName.trim() : "";
  const cleanPhone = typeof payload.phone === "string" ? payload.phone.trim() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const cleanEmail =
    typeof payload.contactEmail === "string" ? payload.contactEmail.trim().toLowerCase() : "";

  if (cleanName.length < 2 || cleanName.length > 80) {
    return jsonResponse({ error: "Entrez votre prénom ou nom (entre 2 et 80 caractères)." }, 400);
  }

  if (!/^\+[1-9]\d{7,14}$/.test(cleanPhone)) {
    return jsonResponse(
      { error: "Entrez un numéro WhatsApp valide (ex : +221771234567)." },
      400
    );
  }

  if (password.length < 8 || password.length > 128) {
    return jsonResponse(
      { error: "Le mot de passe doit contenir entre 8 et 128 caractères." },
      400
    );
  }

  if (cleanEmail && (!cleanEmail.includes("@") || cleanEmail.length > 120)) {
    return jsonResponse({ error: "Adresse email facultative invalide." }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Configuration serveur Supabase manquante." }, 500);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // Limite : 5 tentatives par heure, par appareil et par numéro.
  const rawIp = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "unknown")
    .split(",")[0]
    .trim();
  const ipHash = await sha256Hex(rawIp);
  const since = new Date(Date.now() - 3600000).toISOString();
  for (const [column, value] of [["ip_hash", ipHash], ["phone", cleanPhone]]) {
    const { count } = await supabaseAdmin
      .from("kamil_signup_attempts")
      .select("id", { count: "exact", head: true })
      .eq(column, value)
      .gt("created_at", since);
    if ((count ?? 0) >= 5) {
      return jsonResponse({ error: "Trop de tentatives. Réessaie dans 1 heure." }, 429);
    }
  }
  await supabaseAdmin.from("kamil_signup_attempts").insert({ ip_hash: ipHash, phone: cleanPhone });

  if (await isLeakedPassword(password)) {
    return jsonResponse({ error: LEAKED_PASSWORD_MESSAGE }, 400);
  }

  // Check if phone number is already registered in kamil_profiles
  const { data: existingProfile, error: checkErr } = await supabaseAdmin
    .from("kamil_profiles")
    .select("id")
    .eq("phone", cleanPhone)
    .maybeSingle();

  if (checkErr) {
    return jsonResponse({ error: "Impossible de vérifier le numéro de téléphone." }, 500);
  }

  if (existingProfile) {
    return jsonResponse({ error: "Un compte existe déjà avec ce numéro de téléphone." }, 409);
  }

  const authEmail = `p${cleanPhone.replace(/\D/g, "")}@phone.alkamil.app`;

  const { data, error: createErr } = await supabaseAdmin.auth.admin.createUser({
    email: authEmail,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: cleanName,
      phone: cleanPhone,
      contact_email: cleanEmail,
    },
  });

  if (createErr) {
    const lower = createErr.message.toLowerCase();
    if (
      lower.includes("already been registered") ||
      lower.includes("already exists") ||
      lower.includes("user already registered") ||
      lower.includes("duplicate key")
    ) {
      return jsonResponse({ error: "Un compte existe déjà avec ce numéro de téléphone." }, 409);
    }
    return jsonResponse({ error: createErr.message }, 400);
  }

  return jsonResponse({ ok: true, userId: data.user?.id }, 200);
});
