import { collectEvent } from "./events.mjs";
// BPM Finder's API: sign-in (Google OAuth), payments (Waffo), the pricing contract and the contact form.
// Every route answers JSON under /api/*; errors are JSON with an `error` key, never HTML.
// Free-first launch (build check, 2026-12-10): no sign-in or checkout control is shown anywhere while
// the Google client and payment keys are not connected, but the routes stay wired and turn on by
// themselves once the owner adds the keys to the Worker.

const SESSION_COOKIE = "bpm_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders },
  });
}

async function withCors(resPromise, origin) {
  const res = await resPromise;
  const body = await res.text();
  let parsed;
  try { parsed = JSON.parse(body); } catch { parsed = { body }; }
  return json(parsed, res.status, corsHeaders(origin));
}

function errorJson(error, status) {  return json({ error }, status);
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

async function readJsonBody(request) {
  try { return await request.json(); } catch { return null; }
}

function siteOrigin(request, env) {
  const configured = env.NEXT_PUBLIC_SITE_URL;
  if (configured) { try { return new URL(configured).origin; } catch { /* fall through */ } }
  return new URL(request.url).origin;
}

// ---- simple per-isolate rate limiting for the contact form ----
const contactHits = new Map(); // ip -> [timestamps]
function contactAllowed(ip, now) {
  const hits = (contactHits.get(ip) || []).filter((t) => now - t < 3600 * 1000);
  if (hits.length >= 5) { contactHits.set(ip, hits); return false; }
  hits.push(now);
  contactHits.set(ip, hits);
  return true;
}

// ---- sessions ----
async function sessionFor(request, db) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  if (!match || !db) return null;
  const row = await db.prepare("SELECT id AS token, user_id, email, expires_at FROM shipsite_sessions WHERE id = ?").bind(match[1]).first();
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    await db.prepare("DELETE FROM shipsite_sessions WHERE id = ?").bind(match[1]).run();
    return null;
  }
  return row;
}

function sessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

// ---- Google sign-in ----
function googleReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function redirectUri(request) {
  const url = new URL(request.url);
  return `${url.origin}/api/auth/google/callback`;
}

async function handleAuth(route, request, env) {
  if (route === "config") {
    return json({
      signInReady: googleReady(env),
      provider: "google",
      freeFirst: true,
    });
  }
  if (!googleReady(env)) return errorJson("signin_not_configured", 503);

  if (route === "google/start") {
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri(request),
      response_type: "code",
      scope: "openid email profile",
      state: crypto.randomUUID(),
    });
    return new Response(null, {
      status: 302,
      headers: { Location: `https://accounts.google.com/o/oauth2/v2/auth?${params}`, "Cache-Control": "no-store" },
    });
  }

  if (route === "google/callback") {
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    if (!code) return errorJson("missing_code", 400);
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri(request),
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return errorJson("token_exchange_failed", 502);
    const tokens = await tokenRes.json();
    const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!userRes.ok) return errorJson("userinfo_failed", 502);
    const profile = await userRes.json();
    const db = env.DB;
    const userId = `google:${profile.sub}`;
    const token = crypto.randomUUID() + crypto.randomUUID().replaceAll("-", "");
    const now = Date.now();
    await db.batch([
      db.prepare("INSERT INTO shipsite_sessions (id, user_id, email, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(token, userId, profile.email ?? "", now + SESSION_TTL_MS, now),
      db.prepare("DELETE FROM shipsite_sessions WHERE expires_at < ?").bind(now),
    ]);
    return new Response(null, {
      status: 302,
      headers: { Location: `${siteOrigin(request, env)}/`, "Set-Cookie": sessionCookie(token, SESSION_TTL_MS / 1000), "Cache-Control": "no-store" },
    });
  }

  return null;
}

async function handleMe(request, env) {
  const session = await sessionFor(request, env.DB);
  if (!session) return json({ signedIn: false, plan: "free" });
  const order = await env.DB.prepare("SELECT tier FROM shipsite_orders WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1")
    .bind(session.user_id).first();
  return json({
    signedIn: true,
    user: { email: session.email },
    plan: order?.tier ?? "free",
  });
}

async function handleLogout(request, env) {
  const session = await sessionFor(request, env.DB);
  if (session) await env.DB.prepare("DELETE FROM shipsite_sessions WHERE id = ?").bind(session.token).run();
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
}

// ---- pricing contract ----
async function handlePlan(env) {
  if (!env.DB) return errorJson("storage_unavailable", 503);
  const { results } = await env.DB.prepare("SELECT id, max_files_per_session AS filesPerSession, export, price_monthly_usd AS priceMonthlyUsd, price_annual_usd AS priceAnnualUsd FROM shipsite_plans").all();
  const order = { free: 0, pro: 1, studio: 2 };
  const plans = (results ?? []).sort((a, b) => (order[a.id] ?? 9) - (order[b.id] ?? 9));
  return json({ plans });
}

// ---- Waffo payments ----
function payReady(env, isTest) {
  const merchant = isTest ? env.PAYMENT_TEST_MERCHANT_ID : env.PAYMENT_MERCHANT_ID;
  const key = isTest ? env.PAYMENT_TEST_PRIVATE_KEY : env.PAYMENT_PRIVATE_KEY;
  return Boolean(env.PAYMENT_PROVIDER === "waffo" && merchant && key);
}

// Waffo signs its webhooks with HMAC-SHA256 over the raw request body, hex-encoded.
async function webhookValid(rawBody, signature, key) {
  if (!signature || !key) return false;
  const digest = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
    .then((k) => crypto.subtle.sign("HMAC", k, new TextEncoder().encode(rawBody)))
    .then((sig) => [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join(""));
  return digest === signature.toLowerCase();
}

async function handlePay(route, request, env) {
  const url = new URL(request.url);
  const isTest = env.SHIPSITE_ENVIRONMENT !== "production";

  if (route === "status") {
    return json({ keysBound: payReady(env, isTest), mode: isTest ? "test" : "live", provider: env.PAYMENT_PROVIDER ?? "waffo" });
  }

  if (route === "plan") return handlePlan(env);

  if (route === "checkout") {
    const tierId = url.searchParams.get("plan");
    const period = url.searchParams.get("period") === "annual" ? "annual" : "monthly";
    if (!["pro", "studio"].includes(tierId ?? "")) return errorJson("invalid_plan", 400);
    const plan = await env.DB.prepare("SELECT * FROM shipsite_plans WHERE id = ?").bind(tierId).first();
    if (!plan) return errorJson("invalid_plan", 400);
    if (!payReady(env, isTest)) return errorJson("payment_not_connected", 503);
    // TODO(owner keys): replace with the real Waffo hosted-checkout call once the live keys are on the
    // Worker (owner-accounts.md). Until then the checkout answers an explicit error rather than a fake page.
    return errorJson("checkout_unavailable", 503);
  }

  if (route === "return") {
    return new Response(null, { status: 302, headers: { Location: `${siteOrigin(request, env)}/pricing/`, "Cache-Control": "no-store" } });
  }

  if (route === "webhook") {
    const rawBody = await request.text();
    const signature = request.headers.get("X-Waffo-Signature");
    const key = isTest ? env.PAYMENT_TEST_PRIVATE_KEY : env.PAYMENT_PRIVATE_KEY;
    if (!(await webhookValid(rawBody, signature, key))) return errorJson("invalid_signature", 403);
    let event;
    try { event = JSON.parse(rawBody); } catch { return errorJson("invalid_payload", 400); }
    const orderId = String(event.order_id ?? event.id ?? crypto.randomUUID());
    const now = Date.now();
    if (event?.type === "subscription.paid" || event?.type === "purchase.succeeded") {
      await env.DB.prepare(
        "INSERT INTO shipsite_orders (id, user_id, tier, billing_period, status, provider_order_id, amount_usd, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET status = 'active', amount_usd = excluded.amount_usd, updated_at = excluded.updated_at"
      ).bind(orderId, String(event.user_id ?? event.user_email ?? ""), String(event.tier_id ?? event.tier ?? ""), event.billing_period === "annual" ? "annual" : "monthly", orderId, Number(event.amount_usd) || 0, now, now).run();
    } else if (event?.type === "purchase.refunded" || event?.type === "subscription.cancelled") {
      await env.DB.prepare("UPDATE shipsite_orders SET status = 'refunded', updated_at = ? WHERE id = ?").bind(now, orderId).run();
    }
    return json({ received: true });
  }

  if (route === "portal") {
    const session = await sessionFor(request, env.DB);
    if (!session) return errorJson("not_signed_in", 401);
    return errorJson("portal_unavailable", 503);
  }

  return null;
}

// ---- contact form ----
async function handleContact(request, env) {
  if (request.method !== "POST") return errorJson("method_not_allowed", 405);
  const body = await readJsonBody(request);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return errorJson("missing_fields", 400);
  if (!message || message.length > 5000) return errorJson("missing_fields", 400);
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!contactAllowed(ip, Date.now())) return errorJson("rate_limited", 429);
  if (!env.DB) return errorJson("storage_unavailable", 503);
  await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, name, email, message, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), typeof body?.name === "string" ? body.name.trim().slice(0, 200) : null, email, message, Date.now()).run();
  return json({ ok: true });
}

// ---- router ----
export async function handleApiRequest(request, env) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("Origin")) });
  try {
    if (url.pathname === "/api/_site/events") return await collectEvent(request, env);
    if (url.pathname === "/api/_site/contact") return await handleContact(request, env);
    if (url.pathname === "/api/pay/webhook") return await handlePay("webhook", request, env); // no CORS: provider only
    if (url.pathname === "/api/auth/me") return await withCors(handleMe(request, env), request.headers.get("Origin"));
    if (url.pathname === "/api/auth/logout") return await withCors(handleLogout(request, env), request.headers.get("Origin"));
    if (url.pathname === "/api/pay/plan") return await withCors(handlePlan(env), request.headers.get("Origin"));
    if (url.pathname === "/api/pay/status") return await withCors(handlePay("status", request, env), request.headers.get("Origin"));
    const authMatch = url.pathname.match(/^\/api\/auth\/(config|google\/start|google\/callback)$/);
    if (authMatch) return await handleAuth(authMatch[1], request, env);
    const payMatch = url.pathname.match(/^\/api\/pay\/(checkout|return|webhook|portal)$/);
    if (payMatch) return await handlePay(payMatch[1], request, env);
    return errorJson("not_found", 404);
  } catch (err) {
    console.error(`api-error ${url.pathname}: ${err?.message ?? err}`);
    return errorJson("internal_error", 500);
  }
}
