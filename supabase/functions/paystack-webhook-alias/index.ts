// paystack-webhook- (legacy alias) — forwards to the canonical function.
//
// History, because the direction matters: the dashboard created this function
// as `paystack-webhook`, but the platform stored the slug with a trailing dash,
// so `/functions/v1/paystack-webhook-` was the real implementation and the
// undashed path 404'd. The documented URL, the app's WebhookSimulator and
// possibly the Paystack dashboard all use the undashed path, so for a while an
// alias (this file) was deployed at the *undashed* slug, forwarding here.
//
// That left the legacy name load-bearing and every real Paystack delivery
// taking an extra hop. The arrangement is now inverted: the hardened handler
// lives at the canonical `paystack-webhook` slug, and this function is the
// compatibility shim for anything still pointed at the dashed URL.
//
// So there is exactly one implementation, at the documented address. This shim
// can be deleted once the Paystack dashboard is confirmed to post to
// `/functions/v1/paystack-webhook` — nothing in this repo needs the dashed path.
//
// Deploy: slug `paystack-webhook-` with verify_jwt **false** (Paystack sends no
// JWT; the HMAC check happens upstream, against the raw body forwarded here).

const TARGET_SLUG = "paystack-webhook";

/** Upstream must not be able to hold the request open until Paystack gives up. */
const FORWARD_TIMEOUT_MS = 10_000;

Deno.serve(async (req: Request): Promise<Response> => {
  const base = Deno.env.get("SUPABASE_URL");
  if (!base) {
    return new Response(JSON.stringify({ error: "Server configuration error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const target = `${base}/functions/v1/${TARGET_SLUG}`;

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, x-paystack-signature",
      },
    });
  }

  const headers = new Headers();
  const signature = req.headers.get("x-paystack-signature");
  if (signature) headers.set("x-paystack-signature", signature);
  headers.set("Content-Type", req.headers.get("content-type") ?? "application/json");

  // Forward the exact bytes: the signature is computed over the raw body.
  const body = req.method === "POST" ? await req.text() : undefined;

  try {
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body,
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    });
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("paystack-webhook- alias: upstream unreachable", err);
    // 500 so Paystack retries rather than dropping a paid customer's event.
    return new Response(JSON.stringify({ status: "error", message: "Upstream unreachable" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
