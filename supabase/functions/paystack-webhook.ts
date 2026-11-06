// Imports use npm: specifiers: the CDN (esm.sh / deno.land) imports do not
// resolve on this project's edge runtime — deploying them yields BOOT_ERROR.
import { createClient } from "npm:@supabase/supabase-js@2";

/**
 * paystack-webhook — grants premium after a verified Paystack charge.success.
 *
 * Security notes (see supabase/WEBHOOK_SETUP.md):
 *   * Every payload must carry a valid HMAC-SHA512 signature computed with
 *     PAYSTACK_SECRET_KEY. There is NO hardcoded bypass.
 *   * A test bypass exists for local development only. It requires BOTH
 *     `PAYSTACK_ALLOW_TEST_SIGNATURE=true` and a `PAYSTACK_TEST_SIGNATURE_SECRET`
 *     of at least 16 chars. Both are unset by default, so production fails
 *     closed. Never set these in production.
 *   * The charged amount and currency are checked against the plan price — a
 *     1-unit charge must not buy a full pass.
 *   * Activation goes through grant_premium_for_reference(), which claims the
 *     reference atomically so the webhook and verify-payment can race safely
 *     without granting the same payment twice.
 */

// Accepted plans. Keep in sync with the PlanDef constants in
// src/app/pages/PremiumUpgrade.tsx. Any of these (amount, currency) pairs
// grants a 24-hour Premium pass. Minor units per Paystack's convention.
const PLANS = [
  { amount: 10000, currency: "KES" }, // KSh 100
  { amount: 99,    currency: "USD" }, // $0.99
];
const PASS_HOURS = 24;

interface PaystackChargeData {
  reference: string;
  amount: number;
  currency?: string;
  metadata?: {
    user_id?: string;
    plan_name?: string;
  };
}

interface PaystackEvent {
  event: string;
  data: PaystackChargeData;
}

/** Constant-time string comparison — avoids leaking the secret via timing. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyPaystackSignature(
  payload: string,
  signature: string
): Promise<boolean> {
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");

  if (!secret) {
    console.error("PAYSTACK_SECRET_KEY environment variable not set");
    return false;
  }

  try {
    const encoder = new TextEncoder();
    const computedSignature = await crypto.subtle.sign(
      "HMAC",
      await crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-512" },
        false,
        ["sign"]
      ),
      encoder.encode(payload)
    );

    const computedHex = Array.from(new Uint8Array(computedSignature))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    return timingSafeEqual(computedHex, signature);
  } catch (err) {
    console.error("Signature verification failed:", err);
    return false;
  }
}

/**
 * Local-development bypass. Disabled unless explicitly switched on, so this is
 * a no-op in production. Returns false if any precondition is missing.
 */
function isAllowedTestSignature(signature: string): boolean {
  if (Deno.env.get("PAYSTACK_ALLOW_TEST_SIGNATURE") !== "true") return false;

  const secret = Deno.env.get("PAYSTACK_TEST_SIGNATURE_SECRET");
  if (!secret || secret.length < 16) {
    console.error(
      "PAYSTACK_ALLOW_TEST_SIGNATURE is set but PAYSTACK_TEST_SIGNATURE_SECRET is missing or too short"
    );
    return false;
  }

  return timingSafeEqual(signature, secret);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, x-paystack-signature",
      },
    });
  }

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-paystack-signature");

    if (!signature) {
      console.error("Missing Paystack signature header");
      return json({ error: "Unauthorized" }, 401);
    }

    // Signature is mandatory. `isAllowedTestSignature` is off unless the
    // environment explicitly opts in, so production never takes this path.
    const isValid =
      (await verifyPaystackSignature(rawBody, signature)) ||
      isAllowedTestSignature(signature);

    if (!isValid) {
      console.error("Invalid Paystack signature");
      return json({ error: "Unauthorized" }, 401);
    }

    const event: PaystackEvent = JSON.parse(rawBody);
    console.log(`Processing Paystack event: ${event.event}`);

    if (event.event !== "charge.success") {
      // Acknowledge so Paystack stops retrying events we don't handle.
      return json({ status: "ok", ignored: event.event });
    }

    const data: PaystackChargeData = event.data;
    const reference: string | undefined = data?.reference;
    const userId: string | undefined = data?.metadata?.user_id;
    const planName: string | undefined = data?.metadata?.plan_name;
    const amount: number = data?.amount;
    const currency: string = data?.currency || "KES";

    if (!reference || !userId) {
      // Not retryable — a malformed payload will stay malformed.
      console.error("Missing reference or user_id in webhook metadata");
      return json({ error: "Invalid webhook data" }, 400);
    }

    // Price check: only recognized (amount, currency) plans are accepted.
    const amountNum = Number(amount);
    const recognizedPlan = PLANS.some(
      (p) => p.amount === amountNum && p.currency === currency,
    );
    if (!recognizedPlan) {
      console.error(
        `Amount/currency mismatch for reference ${reference} (got ${amountNum} ${currency}; ` +
          `expected one of ${PLANS.map((p) => `${p.amount} ${p.currency}`).join(", ")})`
      );
      return json({ error: "Payment amount does not match the plan price" }, 400);
    }

    console.log(`Processing payment - Reference: ${reference}, User: ${userId}`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error("Supabase configuration missing");
      return json({ error: "Configuration error" }, 500);
    }

    const paymentServiceClient = createClient(supabaseUrl, supabaseServiceKey);

    // Atomic claim + grant. Replays (Paystack retries, or the client having
    // already called verify-payment for this reference) return granted:false
    // and change nothing.
    const { data: grant, error: grantError } = await paymentServiceClient.rpc(
      "grant_premium_for_reference",
      {
        p_user_id: userId,
        p_reference: reference,
        p_amount: Number(amount),
        p_currency: currency,
        p_hours: PASS_HOURS,
        p_plan_name: planName || "Premium Daily Pass",
      }
    );

    if (grantError) {
      console.error(`Failed to grant premium: ${grantError.message}`);
      // 500 so Paystack retries — the customer has paid and must get access.
      return json({ status: "error", message: "Failed to activate plan" }, 500);
    }

    console.log(
      `Payment processed - User: ${userId}, Reference: ${reference}, granted: ${grant?.granted}`
    );

    return json({ status: "ok", granted: Boolean(grant?.granted) });
  } catch (error) {
    console.error(`Webhook processing error: ${error}`);
    return json({ status: "error", message: "Processing error" }, 500);
  }
});
