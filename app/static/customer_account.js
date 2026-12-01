"use strict";

const element = (id) => document.getElementById(id);
const feedback = element("feedback");
const checkoutReturn = new URLSearchParams(location.search).get("next") === "shop";
const errors = {
  INVALID_LOGIN: "شماره موبایل، ایمیل یا رمز ورود صحیح نیست.",
  EMAIL_NOT_CONFIRMED: "ابتدا ایمیل خود را تأیید کنید.",
  INVALID_AUTH_TOKEN: "این لینک یا نشست دیگر معتبر نیست. دوباره وارد شوید.",
  AUTH_RATE_LIMITED: "تعداد تلاش‌ها زیاد است. کمی بعد دوباره امتحان کنید.",
  AUTH_EMAIL_RATE_LIMITED: "سرویس ارسال ایمیل تأیید موقتاً به سقف ارسال رسیده است.",
  CUSTOMER_AUTH_NOT_CONFIGURED: "سرویس حساب مشتری هنوز تنظیم نشده است.",
  CUSTOMER_AUTH_UNAVAILABLE: "سرویس حساب مشتری موقتاً در دسترس نیست. کمی بعد تلاش کنید.",
  CUSTOMER_ALREADY_REGISTERED: "قبلاً با این شماره ثبت‌نام شده است. از بخش ورود ادامه دهید.",
  INVALID_SIGNUP_PASSWORD: "رمز واردشده را بررسی کنید.",
  EMAIL_VERIFICATION_NOT_READY: "کد هنوز آماده نیست یا منقضی شده است. در صورت نیاز کد تازه بخواهید.",
  EMAIL_VERIFICATION_WRONG_CODE: "کد صحیح نیست.",
};

let session = null;
const fragment = new URLSearchParams(location.hash.slice(1));
const rawToken = fragment.get("token_hash");
let confirmationToken = rawToken && /^[A-Za-z0-9_-]{6,4096}$/.test(rawToken) ? rawToken : null;

// Keep one-time tokens out of the URL after the confirmation page opens.
if (location.hash) history.replaceState(null, "", location.pathname);

function show(view) {
  for (const id of ["login", "signup", "code", "confirmation", "profile"]) {
    element(id).hidden = id !== view;
  }
  element("account-nav").hidden = view === "profile";
  for (const id of ["login", "signup", "code"]) {
    element("show-" + id).setAttribute("aria-pressed", String(view === id));
  }
}

async function send(path, body, token) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch("/auth/" + path, {
    method: "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return null;
  const payload = await response.json();
  if (!response.ok) {
    const message = errors[payload.detail?.code];
    const retryAfter = Number(response.headers.get("Retry-After"));
    if (response.status === 429 && retryAfter > 0 && Number.isFinite(retryAfter)) {
      const minutes = Math.ceil(retryAfter / 60).toLocaleString("fa-IR");
      throw new Error((message ?? "درخواست‌ها موقتاً محدود شده‌اند.") + " حدود " + minutes + " دقیقه دیگر تلاش کنید.");
    }
    throw new Error(message || (response.status === 422
      ? validationMessage(path, payload.detail)
      : "پاسخ سرویس دریافت نشد. دوباره تلاش کنید."));
  }
  return payload;
}

function validationMessage(path, detail) {
  const issues = Array.isArray(detail) ? detail : [];
  if (path === "signup" && issues.some((issue) => issue.type === "extra_forbidden")) {
    return "فرم ثبت‌نام تغییر کرده است. صفحه را تازه کنید.";
  }
  const fields = issues.map((issue) => issue.loc?.[1]);
  if (fields.includes("username")) return "نام کاربری را وارد کنید.";
  if (fields.includes("mobile")) return "شماره موبایل نامعتبر است.";
  if (fields.includes("email")) return "یک آدرس ایمیل معتبر وارد کنید.";
  if (fields.includes("code")) return "کد ایمیل را با ارقام انگلیسی وارد کنید.";
  if (fields.includes("password")) return path === "signup"
    ? "برای ثبت‌نام حداقل ۴ نویسه وارد کنید."
    : "رمز ورود را بررسی کنید.";
  return "مقادیر فرم را بررسی کنید.";
}

function enter(newSession, message = "") {
  session = newSession;
  if (session.user.mobile) {
    sessionStorage.setItem("shop-access", session.accessToken);
    if (checkoutReturn) {
      location.assign("/shop?checkout=1");
      return;
    }
  } else {
    sessionStorage.removeItem("shop-access");
    if (checkoutReturn) message = "برای ثبت سفارش، با حساب موبایلی وارد شوید.";
  }
  element("profile-name").textContent = session.user.displayName ?? "";
  element("profile-contact").textContent = session.user.mobile ?? session.user.email ?? "";
  element("email-verification").hidden = !session.user.mobile;
  element("email-verification-confirm").hidden = true;
  element("email-verification-confirm").reset();
  if (session.user.mobile) loadEmailVerification(session.accessToken);
  feedback.textContent = message;
  show("profile");
}

async function loadEmailVerification(token) {
  const box = element("email-verification-status");
  box.textContent = "";
  element("email-verification-request").elements.email.value = session.user.email ?? "";
  try {
    const response = await fetch("/auth/email-verification", {headers: {Authorization: "Bearer " + token}});
    if (!response.ok || token !== session?.accessToken) return;
    const state = await response.json();
    element("email-verification-request").elements.email.value = state.pendingEmail ?? state.email ?? "";
    element("email-verification-confirm").hidden = !state.pendingEmail;
    if (state.verified) box.textContent = "ایمیل تأیید شده است.";
    if (state.pendingEmail) box.textContent = "پس از دریافت ایمیل، کد را وارد کنید.";
  } catch {
    if (token === session?.accessToken) box.textContent = "دریافت وضعیت ایمیل ممکن نشد.";
  }
}

element("email-verification-request").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  busy(form.querySelector("button"), async () => {
    const result = await send("email-verification/request", {email: form.elements.email.value}, session.accessToken);
    element("email-verification-confirm").hidden = result.state === "verified";
    element("email-verification-confirm").reset();
    element("email-verification-status").textContent = result.state === "verified"
      ? "ایمیل تأیید شده است."
      : "درخواست ارسال ثبت شد. پس از دریافت ایمیل، کد را وارد کنید.";
  });
});

element("email-verification-confirm").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  busy(form.querySelector("button"), async () => {
    const result = await send("email-verification/confirm", {code: form.elements.code.value}, session.accessToken);
    session.user.email = result.email;
    form.reset();
    form.hidden = true;
    element("email-verification-status").textContent = "ایمیل تأیید شد.";
  });
});

async function busy(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  feedback.textContent = "";
  try {
    await action();
  } catch (error) {
    feedback.textContent = error instanceof TypeError ? "اتصال به سرویس برقرار نشد." : error.message;
  } finally {
    button.disabled = false;
  }
}

for (const view of ["login", "signup", "code"]) {
  element("show-" + view).addEventListener("click", () => {
    feedback.textContent = "";
    show(view);
  });
  element(view + "-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    let fields = Object.fromEntries(new FormData(form));
    if (view === "signup" && !fields.email.trim()) delete fields.email;
    if (view === "login") {
      const identifier = fields.identifier.trim();
      fields = { [identifier.includes("@") ? "email" : "mobile"]: identifier, password: fields.password };
    }
    busy(form.querySelector("button"), async () => {
      const result = await send(view === "code" ? "verify-code" : view, fields);
      form.reset();
      enter(result, view === "signup" ? "حساب شما ساخته شد." : "");
    });
  });
}

function waitForEmail(email) {
  element("code-form").elements.email.value = email;
  feedback.textContent = "اگر این ایمیل واجد شرایط باشد، درخواست در صف ارسال قرار می‌گیرد. پس از دریافت ایمیل، کد آن را وارد کنید.";
  show("code");
}

element("request-login-code").addEventListener("click", (event) => {
  const address = element("login-form").elements.identifier.value.trim();
  if (!address.includes("@")) {
    feedback.textContent = "برای درخواست کد ورود، ایمیل حساب را وارد کنید.";
    return;
  }
  busy(event.currentTarget, async () => {
    await send("email-login", {email: address});
    waitForEmail(address);
  });
});

element("confirm-email").addEventListener("click", (event) => {
  if (!confirmationToken) return;
  busy(event.currentTarget, async () => {
    const result = await send("confirm", {tokenHash: confirmationToken});
    confirmationToken = null;
    enter(result, "ایمیل تأیید شد.");
  });
});

element("logout").addEventListener("click", (event) => {
  busy(event.currentTarget, async () => {
    await send("logout", undefined, session.accessToken);
    sessionStorage.removeItem("shop-access");
    session = null;
    element("profile-name").textContent = "";
    element("profile-contact").textContent = "";
    show("login");
    feedback.textContent = "از حساب خارج شدید.";
  });
});

if (confirmationToken) show("confirmation");
else if (fragment.has("error")) feedback.textContent = "لینک تأیید معتبر نیست. اگر ایمیل‌تان تأیید شده، وارد حساب شوید.";
else if (checkoutReturn) {
  show(new URLSearchParams(location.search).get("mode") === "signup" ? "signup" : "login");
  feedback.textContent = "برای ادامهٔ سفارش وارد شوید یا حساب بسازید.";
}
