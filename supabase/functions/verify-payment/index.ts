// Imports are pinned to npm: specifiers — the esm.sh / deno.land CDN imports
// used by the older functions fail to resolve on this project's edge runtime
// (deploying them yields BOOT_ERROR), while npm: resolves at boot.
import { createClient } from "npm:@supabase/supabase-js@2";

/**
 * verify-payment — the client-facing path that activates premium.
 *
 * Why this exists: `user_plans` used to be writable from the browser, so any
 * signed-in user could grant themselves premium from the console (and the
 * premium page shipped a public "simulate payment" button). Clients can no
 * longer write `user_plans` at all — see the RLS migration
 * `harden_premium_rls.sql`. Activation now requires a Paystack reference that
 * this function independently verifies against Paystack's API before granting.
 *
 * Contract: POST { reference: string } with the caller's Supabase access token.
 * Returns:  { plan, plan_expires_at, reference, granted }
 *
 * The actual write goes through grant_premium_for_reference(), which claims the
 * reference atomically so this function and the Paystack webhook can both fire
 * for the same payment without granting it twice.
 */

// Accepted plans. Keep this list in sync with the PlanDef constants in
// src/app/pages/PremiumUpgrade.tsx. Paystack amounts are in the minor unit of
// the charged currency (kobo for NGN, cents for USD/KES/GHS etc.), so the
// number below is per-currency. Any of these price+currency pairs grants a
// 24-hour Premium pass.
const PLANS = [
  { amount: 10000, currency: "KES" }, // KSh 100 — Kenya daily pass
  { amount: 99,    currency: "USD" }, // $0.99   — global daily pass
];
const PASS_HOURS = 24;
const REFERENCE_MAX_LENGTH = 120;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const paystackSecret = Deno.env.get("PAYSTACK_SECRET_KEY");

  if (!supabaseUrl || !serviceKey || !anonKey) {
    console.error("verify-payment: Supabase environment is not configured");
    return json({ error: "Server configuration error" }, 500);
  }
  if (!paystackSecret) {
    // Never grant premium without being able to verify the payment.
    console.error("verify-payment: PAYSTACK_SECRET_KEY is not set");
    return json({ error: "Payment verification is unavailable" }, 500);
  }

  // ── Caller identity ────────────────────────────────────────────────────────
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) return json({ error: "Missing bearer token" }, 401);

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  const user = userData?.user;

  if (userError || !user) return json({ error: "Invalid or expired session" }, 401);

  // ── Input ──────────────────────────────────────────────────────────────────
  let reference = "";
  try {
    const body = await req.json();
    reference = typeof body?.reference === "string" ? body.reference.trim() : "";
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  if (!reference || reference.length > REFERENCE_MAX_LENGTH) {
    return json({ error: "A valid payment reference is required" }, 400);
  }

  const paymentServiceClient = createClient(supabaseUrl, serviceKey);

  // ── Replay guard (also avoids spending a Paystack call on retries) ─────────
  const { data: existing } = await paymentServiceClient
    .from("payment_logs")
    .select("user_id, status, expires_at")
    .eq("reference", reference)
    .maybeSingle();

  if (existing) {
    if (existing.user_id !== user.id) {
      console.warn("verify-payment: reference reuse attempt blocked");
      return json({ error: "This payment reference has already been used" }, 409);
    }
    if (existing.status === "success") {
      const { data: current } = await paymentServiceClient
        .from("user_plans")
        .select("plan, plan_expires_at")
        .eq("user_id", user.id)
        .maybeSingle();
      return json({
        plan: current?.plan ?? "premium",
        plan_expires_at: current?.plan_expires_at ?? existing.expires_at ?? null,
        reference,
        granted: false,
      });
    }
  }

  // ── Verify with Paystack — the authoritative check ─────────────────────────
  let tx: Record<string, unknown>;
  try {
    const res = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${paystackSecret}` } },
    );
    const payload = await res.json();

    if (!res.ok || payload?.status !== true || !payload?.data) {
      console.error(`verify-payment: Paystack rejected reference (HTTP ${res.status})`);
      return json({ error: "Payment could not be verified" }, 402);
    }
    tx = payload.data as Record<string, unknown>;
  } catch (err) {
    console.error("verify-payment: Paystack request failed:", err);
    return json({ error: "Payment verification is temporarily unavailable" }, 503);
  }

  if (tx.status !== "success") {
    return json({ error: `Payment is not successful (status: ${String(tx.status)})` }, 402);
  }

  // A reference is only valid for a recognized price+currency pair. Without
  // this check a 1-unit charge in any currency would buy the same 24h pass.
  const txAmount = Number(tx.amount);
  const txCurrency = String(tx.currency ?? "");
  const recognizedPlan = PLANS.some(
    (p) => p.amount === txAmount && p.currency === txCurrency,
  );
  if (!recognizedPlan) {
    console.error(
      `verify-payment: amount/currency mismatch (got ${txAmount} ${txCurrency}; ` +
        `expected one of ${PLANS.map((p) => `${p.amount} ${p.currency}`).join(", ")})`,
    );
    return json({ error: "Payment amount does not match the plan price" }, 402);
  }

  // Attribution: when the checkout stamped a user_id, it must be this caller.
  const metadata = (tx.metadata ?? {}) as Record<string, unknown>;
  const attributedUserId = typeof metadata.user_id === "string" ? metadata.user_id : null;
  if (attributedUserId && attributedUserId !== user.id) {
    console.error("verify-payment: reference attributed to a different account");
    return json({ error: "This payment belongs to a different account" }, 403);
  }

  // ── Grant (atomic; replays are no-ops) ─────────────────────────────────────
  const { data: grant, error: grantError } = await paymentServiceClient.rpc(
    "grant_premium_for_reference",
    {
      p_user_id: user.id,
      p_reference: reference,
      p_amount: Number(tx.amount),
      p_currency: String(tx.currency),
      p_hours: PASS_HOURS,
      p_plan_name: "Premium Daily Pass",
    },
  );

  if (grantError) {
    console.error("verify-payment: failed to grant premium:", grantError.message);
    return json({ error: "Could not activate premium" }, 500);
  }

  return json({
    plan: grant?.plan ?? "premium",
    plan_expires_at: grant?.plan_expires_at ?? null,
    reference,
    granted: Boolean(grant?.granted),
  });
});
