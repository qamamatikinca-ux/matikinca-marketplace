import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";

function obj(value: unknown): Record<string, any> {
  if (value && typeof value === "object") return value as Record<string, any>;
  if (typeof value === "string") {
    try { return JSON.parse(value); } catch { return {}; }
  }
  return {};
}

function planFromCode(code: string) {
  if (code && code === process.env.PAYSTACK_DEALER_PLAN_CODE) return "dealer";
  if (code && code === process.env.PAYSTACK_PRO_PLAN_CODE) return "pro";
  return "";
}

function codeFrom(data: any) {
  return String(data?.plan?.plan_code || data?.plan_code || obj(data?.metadata)?.paystack_plan_code || "");
}

function eventKey(raw: string) {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export async function POST(request: NextRequest) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (process.env.VERCEL_ENV !== "production" || !secret?.startsWith("sk_live_") || !url || !service) {
    return Response.json({ error: "Payment service is not configured." }, { status: 503 });
  }

  const raw = await request.text();
  const expected = crypto.createHmac("sha512", secret).update(raw).digest("hex");
  const supplied = request.headers.get("x-paystack-signature") || "";
  if (!/^[a-f0-9]{128}$/.test(supplied) || supplied.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return Response.json({ error: "Invalid signature." }, { status: 401 });
  }

  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid webhook payload." }, { status: 400 });
  }

  const data = event?.data || {};
  const key = eventKey(raw);
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  try {
    if (event.event === "charge.success") {
      const reference = String(data.reference || "");
      if (!/^[A-Za-z0-9.=-]{1,200}$/.test(reference)) return Response.json({ ok: true });

      const verifyResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${secret}` },
        cache: "no-store", redirect:"error", signal:AbortSignal.timeout(15000),
      });
      const verified = await verifyResponse.json();
      if (!verifyResponse.ok || !verified?.status || verified?.data?.status !== "success" || verified?.data?.domain !== "live") {
        return Response.json({ error: "Payment could not be verified." }, { status: 400 });
      }
      if (String(verified?.data?.reference || "") !== reference) {
        return Response.json({ error: "Payment reference did not match." }, { status: 409 });
      }

      const payment = await admin
        .from("admin_payments")
        .select("id,user_id,package_type,payment_type,status,amount_cents,currency,reference,metadata")
        .eq("reference", reference)
        .eq("provider","paystack")
        .maybeSingle();
      if (payment.error) throw payment.error;

      if (!payment.data) {
        // Unmatched charges must be reconciled to an existing LoadLink order by the Control Centre.
        // A Paystack metadata field or payer email is not sufficient proof of a subscription owner.
        return Response.json({error:"Payment requires reconciliation."},{status:409});
      }

      if (["cancelled","refunded","review_rejected"].includes(String(payment.data.status))) return Response.json({ok:true});
      if (
        Number(verified.data.amount) !== Number(payment.data.amount_cents) ||
        String(verified.data.currency || "").toUpperCase() !== String(payment.data.currency || "ZAR").toUpperCase()
      ) {
        return Response.json({ error: "Payment details did not match the approved LoadLink order." }, { status: 409 });
      }

      let finalized;
      if (payment.data.payment_type === "manual_listing_credit" && payment.data.package_type === "manual") {
        finalized = await admin.rpc("loadlink_finalize_manual_credit_payment", {
          p_payment_id: payment.data.id,
          p_reference: reference,
          p_provider_transaction_id: String(verified.data.id || ""),
          p_amount_cents: Number(verified.data.amount),
          p_currency: String(verified.data.currency || "ZAR").toUpperCase(),
        });
      } else if (payment.data.payment_type === "subscription" && ["pro", "dealer"].includes(String(payment.data.package_type))) {
        finalized = await admin.rpc("loadlink_finalize_paid_plan", {
          p_payment_id: payment.data.id,
          p_reference: reference,
          p_provider_transaction_id: String(verified.data.id || ""),
          p_amount_cents: Number(verified.data.amount),
          p_currency: String(verified.data.currency || "ZAR").toUpperCase(),
        });
      } else {
        return Response.json({ error: "Verified payment did not map to a supported LoadLink entitlement." }, { status: 409 });
      }
      if (finalized.error) throw finalized.error;
      // Record independently verified, signed provider evidence for the email queue.
      // Leave entitlement and payment-state decisions to the existing finalization workflow.
      const evidence=await admin.from("admin_payment_events").upsert({
        payment_id:payment.data.id,provider:"paystack",provider_event_id:"charge.success:"+String(verified.data.id||reference),
        event_type:"charge.success",signature_verified:true,processed_at:new Date().toISOString(),
        payload:{reference,amount_cents:Number(verified.data.amount),currency:String(verified.data.currency).toUpperCase()}
      },{onConflict:"provider,provider_event_id",ignoreDuplicates:true});
      if(evidence.error) throw evidence.error;
      return Response.json({ ok: true });
    }

    if (event.event === "refund.processed") {
      // Signed webhook plus an independent provider refund lookup. No refund is initiated here.
      const refundId=String(data.id||data.refund_id||"");
      if(!/^\d{1,20}$/.test(refundId))return Response.json({ok:true});
      const response=await fetch("https://api.paystack.co/refund/"+encodeURIComponent(refundId),{
        headers:{Authorization:"Bearer "+secret},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)
      });
      const verified=await response.json();
      const refund=verified?.data;
      if(!response.ok||verified?.status!==true||refund?.domain!=="live"||refund?.status!=="processed"||String(refund.id)!==refundId)return Response.json({error:"Refund could not be verified."},{status:409});
      const transaction=String(typeof refund.transaction==="object"?refund.transaction?.id:refund.transaction);
      if(!/^\d{1,25}$/.test(transaction))return Response.json({error:"Refund transaction not matched."},{status:409});
      const payment=await admin.from("admin_payments").select("id,user_id,amount_cents,currency").eq("provider","paystack").eq("provider_transaction_id",transaction).maybeSingle();
      if(payment.error)throw payment.error;
      const amount=Number(refund.amount),currency=String(refund.currency||"").toUpperCase();
      if(!payment.data?.user_id||!Number.isSafeInteger(amount)||amount<=0||amount>Number(payment.data.amount_cents)||currency!==String(payment.data.currency||"").toUpperCase())return Response.json({error:"Refund requires reconciliation."},{status:409});
      const evidence=await admin.from("admin_payment_events").upsert({
        payment_id:payment.data.id,provider:"paystack",provider_event_id:"refund.processed:"+refundId,event_type:"refund.processed",signature_verified:true,
        processed_at:new Date().toISOString(),payload:{verified_refund_id:refundId,amount_cents:amount,currency}
      },{onConflict:"provider,provider_event_id",ignoreDuplicates:true});
      if(evidence.error)throw evidence.error;
      // Financial records and entitlements are not changed by this notification-only branch.
      return Response.json({ok:true});
    }

    if (event.event === "subscription.create") {
      const subscriptionCode = String(data.subscription_code || "");
      const planCode = codeFrom(data);
      const plan = planFromCode(planCode);
      const email = String(data?.customer?.email || "");
      if (!subscriptionCode || !plan || !email) return Response.json({ ok: true });

      const profile = await admin.from("profiles").select("id").ilike("email", email).limit(1).maybeSingle();
      if (profile.error) throw profile.error;
      const userId = String(profile.data?.id || "");
      if (!userId) throw new Error("Paystack subscription customer is not linked to a LoadLink account yet.");

      const applied = await admin.rpc("loadlink_apply_paystack_subscription_event", {
        p_event_key: key,
        p_event_type: event.event,
        p_subscription_code: subscriptionCode,
        p_plan_code: plan,
        p_user_id: userId,
        p_customer_code: String(data?.customer?.customer_code || "") || null,
        p_next_payment_date: data.next_payment_date || null,
      });
      if (applied.error) throw applied.error;
      return Response.json({ ok: true });
    }

    if (
      event.event === "invoice.payment_failed" ||
      event.event === "subscription.not_renew" ||
      event.event === "subscription.disable"
    ) {
      const subscriptionCode = String(data?.subscription?.subscription_code || data?.subscription_code || "");
      if (!subscriptionCode) return Response.json({ ok: true });

      const applied = await admin.rpc("loadlink_apply_paystack_subscription_event", {
        p_event_key: key,
        p_event_type: event.event,
        p_subscription_code: subscriptionCode,
        p_plan_code: null,
        p_user_id: null,
        p_customer_code: null,
        p_next_payment_date: null,
      });
      if (applied.error) throw applied.error;
      return Response.json({ ok: true });
    }

    return Response.json({ ok: true });
  } catch (error) {
    console.error("LoadLink Paystack webhook processing failed");
    return Response.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}

