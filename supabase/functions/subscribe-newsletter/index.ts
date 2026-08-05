// Newsletter subscription endpoint.
// Stores subscriber emails in the `newsletter_subscribers` table (upsert).
// Requires: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (provided automatically
// to Supabase edge functions) and the table:
//   create table if not exists newsletter_subscribers (
//     email text primary key,
//     created_at timestamptz default now()
//   );

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  try {
    const { email } = await request.json();
    if (!email || typeof email !== "string") {
      return Response.json({ error: "Email is required" }, { status: 400, headers: corsHeaders });
    }

    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return Response.json({ error: "Invalid email format" }, { status: 400, headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not configured");
      return Response.json({ error: "Subscription service not configured" }, { status: 500, headers: corsHeaders });
    }

    const { error } = await fetch(`${supabaseUrl}/rest/v1/newsletter_subscribers?on_conflict=email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": serviceRoleKey,
        "Authorization": `Bearer ${serviceRoleKey}`,
        "Prefer": "resolution=merge-duplicates",
      },
      body: JSON.stringify({ email: normalized }),
    }).then(async (res) => ({ error: res.ok ? null : await res.text() }));

    if (error) {
      console.error("Failed to store subscriber:", error);
      return Response.json({ error: "Failed to subscribe" }, { status: 500, headers: corsHeaders });
    }

    return Response.json({ success: true }, { status: 200, headers: corsHeaders });
  } catch (error) {
    console.error("subscribe-newsletter error:", error);
    return Response.json({ error: "Invalid request" }, { status: 400, headers: corsHeaders });
  }
});
