// paystack-webhook (undashed alias) — deployed with the slug `paystack-webhook`.
//
// The dashboard-created webhook function lives at the slug `paystack-webhook-`
// (trailing dash), so `/functions/v1/paystack-webhook` 404s. The app
// (`src/app/pages/WebhookSimulator.tsx`), the older deploy docs and possibly the
// Paystack dashboard all use the undashed path. This thin alias forwards the raw
// body and `x-paystack-signature` header to the real function so both paths
// behave identically — the HMAC check and the grant stay in exactly one place.
//
// Deploy: create/update a function with the **slug** `paystack-webhook`
// (verify_jwt: false) and paste this file. The directory name here is only a
// repo label; it does not have to match the slug.

const TARGET_SLUG = "paystack-webhook-";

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
    const upstream = await fetch(target, { method: req.method, headers, body });
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("paystack-webhook alias: upstream unreachable", err);
    // 500 so Paystack retries rather than dropping a paid customer's event.
    return new Response(JSON.stringify({ status: "error", message: "Upstream unreachable" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
