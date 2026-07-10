import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Verify webhook signature from Paystack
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
    const data = encoder.encode(payload);
    const key = encoder.encode(secret);

    const computedSignature = await crypto.subtle.sign(
      "HMAC",
      await crypto.subtle.importKey(
        "raw",
        key,
        { name: "HMAC", hash: "SHA-512" },
        false,
        ["sign"]
      ),
      data
    );

    const computedHex = Array.from(new Uint8Array(computedSignature))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    return computedHex === signature;
  } catch (err) {
    console.error("Signature verification failed:", err);
    return false;
  }
}

serve(async (req) => {
  // Handle CORS
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, x-paystack-signature",
      },
    });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    console.log("Received Paystack webhook");

    // Get raw body for signature verification
    const rawBody = await req.text();
    const signature = req.headers.get("x-paystack-signature");

    if (!signature) {
      console.error("Missing Paystack signature header");
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Verify webhook signature
    const isValid = await verifyPaystackSignature(rawBody, signature);
    if (!isValid) {
      console.error("Invalid Paystack signature");
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Parse the webhook payload
    const event = JSON.parse(rawBody);
    console.log(`Processing Paystack event: ${event.event}`);

    // Only handle charge.success events
    if (event.event !== "charge.success") {
      console.log(`Ignoring event: ${event.event}`);
      return new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const data = event.data;
    const reference = data.reference;
    const userId = data.metadata?.user_id;
    const planName = data.metadata?.plan_name;

    if (!reference || !userId) {
      console.error("Missing reference or user_id in webhook metadata");
      return new Response(JSON.stringify({ error: "Invalid webhook data" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    console.log(`Processing payment - Reference: ${reference}, User: ${userId}`);

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error("Supabase configuration missing");
      return new Response(
        JSON.stringify({ error: "Configuration error" }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Update payment_logs status to success
    console.log(`Updating payment_logs for reference: ${reference}`);

    const { error: paymentError } = await supabase
      .from("payment_logs")
      .update({
        status: "success",
        updated_at: new Date().toISOString(),
      })
      .eq("reference", reference);

    if (paymentError) {
      console.error(`Failed to update payment_logs: ${paymentError.message}`);
    } else {
      console.log(`Updated payment_logs status to success`);
    }

    // Update user_plans to premium
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 1); // 24 hours

    console.log(`Updating user_plans for user: ${userId}`);

    const { error: planError } = await supabase
      .from("user_plans")
      .update({
        plan: "premium",
        plan_name: planName || "Premium Plan",
        plan_expires_at: expiresAt.toISOString(),
        is_active: true,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId);

    if (planError) {
      console.error(`Failed to update user_plans: ${planError.message}`);
    } else {
      console.log(`Updated user_plans to premium for user: ${userId}`);
    }

    console.log(
      `Successfully processed payment - User: ${userId}, Reference: ${reference}`
    );

    return new Response(
      JSON.stringify({
        status: "ok",
        message: "Payment processed successfully",
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error(`Webhook processing error: ${error}`);
    // Return 200 to prevent Paystack from retrying indefinitely
    return new Response(
      JSON.stringify({ status: "error", message: String(error) }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
});
