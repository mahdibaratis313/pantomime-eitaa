const corsHeaders = (origin, allowed) => ({
  "Access-Control-Allow-Origin": origin === allowed ? origin : "null",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
});

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "";
    const cors = corsHeaders(origin, allowed);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "pantomime-eitaa-worker" }, 200, cors);
    }
    if (url.pathname !== "/api/message" || request.method !== "POST") {
      return json({ ok: false, error: "مسیر پیدا نشد." }, 404, cors);
    }
    if (!allowed || origin !== allowed) {
      return json({ ok: false, error: "مبدأ درخواست مجاز نیست." }, 403, cors);
    }
    if (!env.EITAA_APP_TOKEN) {
      return json({ ok: false, error: "توکن برنامه در تنظیمات Worker ثبت نشده است." }, 500, cors);
    }
    try {
      const body = await request.json();
      const initData = typeof body.initData === "string" ? body.initData : "";
      const user = await verifyInitData(initData, env.EITAA_APP_TOKEN);
      if (!user?.id) return json({ ok: false, error: "اطلاعات ورود ایتا معتبر نیست." }, 401, cors);
      if (user.allows_write_to_pm !== true) {
        return json({ ok: false, error: "مجوز ارسال پیام در اطلاعات معتبر ایتا وجود ندارد. در ایتا اجازه ارسال پیام بده و دوباره برنامک را باز کن." }, 403, cors);
      }
      const text = renderMessage(body.kind, body.payload || {});
      if (!text) return json({ ok: false, error: "نوع پیام مجاز نیست." }, 400, cors);
      const response = await fetch("https://eitaayar.ir/api/app/sendMessage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: env.EITAA_APP_TOKEN, chat_id: user.id, text })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) {
        return json({ ok: false, error: "سامانه ایتایار پیام را نپذیرفت.", details: result }, 502, cors);
      }
      return json({ ok: true, result: "success" }, 200, cors);
    } catch (err) {
      return json({ ok: false, error: err?.message || "خطای داخلی Worker" }, 400, cors);
    }
  }
};

function json(data, status, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
  });
}

async function verifyInitData(raw, token) {
  if (!raw || raw.length > 10000) throw new Error("initData خالی یا بیش از حد بزرگ است.");
  const params = new URLSearchParams(raw);
  const receivedHash = params.get("hash");
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) throw new Error("امضای initData موجود نیست.");
  params.delete("hash");
  const pairs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort();
  const dataCheckString = pairs.join("\n");
  const encoder = new TextEncoder();
  const key1 = await crypto.subtle.importKey("raw", encoder.encode("WebAppData"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const secret = await crypto.subtle.sign("HMAC", key1, encoder.encode(token));
  const key2 = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key2, encoder.encode(dataCheckString));
  const computed = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
  if (!timingSafeEqual(computed.toLowerCase(), receivedHash.toLowerCase())) throw new Error("اعتبارسنجی امضای ایتا ناموفق بود.");
  const authDate = Number(params.get("auth_date") || 0);
  const now = Math.floor(Date.now() / 1000);
  const maxAge = Number(envMaxAgeFallback());
  if (!authDate || authDate > now + 60 || now - authDate > maxAge) throw new Error("اطلاعات ورود ایتا منقضی شده است؛ برنامک را دوباره باز کن.");
  const userRaw = params.get("user");
  if (!userRaw) throw new Error("اطلاعات کاربر در initData وجود ندارد.");
  const user = JSON.parse(userRaw);
  return user;
}
function envMaxAgeFallback() { return 24 * 60 * 60; }
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function renderMessage(kind, payload) {
  const clean = v => String(v ?? "").replace(/[<>]/g, "").slice(0, 100);
  switch (kind) {
    case "welcome":
      return "🎭 **به پانتومیم خوش آمدی!**\n\nاینجا می‌توانی با دوستان و خانواده تیم بسازی، کلمه‌ها را بدون حرف زدن اجرا کنی و امتیاز جمع کنی.\n\nبرای شروع، وارد برنامک شو و «شروع مسابقه» را انتخاب کن. بازی خوش بگذره! 🌟";
    case "guide":
      return "📘 **راهنمای بازی پانتومیم**\n\n۱. تیم‌ها و زمان هر نوبت را مشخص کنید.\n۲. گوشی را به اجراکننده بدهید.\n۳. اجراکننده کلمه را ببیند و بدون حرف زدن آن را اجرا کند.\n۴. با حدس درست، امتیاز ثبت کنید؛ در غیر این صورت کلمه را رد کنید.\n۵. گوشی را به تیم بعدی بدهید.\n\nقوانین پیشنهادی: صحبت‌کردن، نوشتن حروف در هوا و اشاره به اشیای نوشته‌شده ممنوع است. قبل از بازی درباره قوانین توافق کنید.";
    case "result": {
      const teams = Array.isArray(payload.teams) ? payload.teams.slice(0, 6) : [];
      const board = teams.map(t => `• ${clean(t.name)}: ${Number(t.score || 0)} امتیاز`).join("\n");
      return `🏆 **گزارش مسابقه پانتومیم**\n\nقهرمان: **${clean(payload.champion || "—")}**\n\n${board}\n\nپاسخ‌های صحیح: ${Number(payload.correct || 0)}\nکلمات ردشده: ${Number(payload.skips || 0)}\n\nممنون که بازی کردی! 🎉`;
    }
    case "achievement":
      return `🏅 **دستاورد جدید!**\n\nتبریک! دستاورد «${clean(payload.title || "موفقیت تازه")}» را در پانتومیم به دست آوردی.`;
    case "update":
      return `✨ **قابلیت تازه در پانتومیم**\n\n${clean(payload.description || "امکانات تازه‌ای به برنامک اضافه شده است.")}\n\nبرنامک را باز کن و قابلیت‌های جدید را ببین.`;
    default:
      return "";
  }
}