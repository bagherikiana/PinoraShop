const application = document.querySelector("#application");
const finish = document.querySelector("#finish");
const statusMessage = document.querySelector("#status");
const refresh = document.querySelector("#refresh");
const retry = document.querySelector("#retry");
const telegram = document.querySelector("#telegram");
const telegramLink = document.querySelector("#telegram-link");
const panel = document.querySelector("#panel");

const errors = {
  ADMIN_APPLICATION_ALREADY_OPEN: "درخواست فعالی در این مرورگر دارید.",
  ADMIN_APPLICATION_CANNOT_START: "امکان ثبت درخواست برای این شماره وجود ندارد.",
  ADMIN_APPLICATION_RATE_LIMIT: "بعداً دوباره تلاش کنید.",
  ADMIN_APPLICATION_RETRY_LATER: "برای ارسال دوباره یک دقیقه صبر کنید.",
  ADMIN_APPLICATION_NOT_READY: "درخواست باید تأیید و تلگرام متصل شود.",
  ADMIN_USERNAME_EXISTS: "این نام کاربری قبلاً ثبت شده است.",
  ADMIN_TELEGRAM_CHAT_EXISTS: "این حساب تلگرام قبلاً ثبت شده است.",
};

function render(data) {
  const pending = data.state === "pending";
  const approved = data.state === "approved";
  application.hidden = data.state !== "new";
  finish.hidden = !(approved && data.telegramLinked);
  refresh.hidden = !(pending || approved);
  retry.hidden = !pending || data.notified >= 3;
  telegram.hidden = !(approved && data.telegramUrl);
  if (!telegram.hidden) telegramLink.href = data.telegramUrl;
  panel.hidden = data.state !== "active";
  statusMessage.textContent = {
    new: "",
    pending: "درخواست در انتظار تأیید مدیر است. نتیجه را در همین مرورگر بررسی کنید.",
    approved: data.telegramLinked ? "تلگرام وصل شد. نام کاربری و رمز ورود را انتخاب کنید."
      : "درخواست تأیید شد. لینک تلگرام را باز کنید، در ربات Start را بزنید و سپس وضعیت را بررسی کنید.",
    active: "حساب مدیریت فعال شد.",
  }[data.state] ?? "";
}

async function check() {
  try {
    const response = await fetch("/admin/apply/status", {cache: "no-store"});
    if (!response.ok) throw new Error();
    render(await response.json());
  } catch {
    refresh.hidden = false;
    statusMessage.textContent = "دریافت وضعیت ممکن نشد. دوباره تلاش کنید.";
  }
}

async function post(path, data, button) {
  button.disabled = true;
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: {"Content-Type": "application/json", "X-Admin-Action": "admin-application"},
      body: JSON.stringify(data),
    });
    if (response.ok) {
      await check();
      return;
    }
    const {detail} = await response.json();
    statusMessage.textContent = errors[detail?.code] ?? "مقادیر فرم را بررسی کنید.";
  } catch {
    statusMessage.textContent = "پاسخ سرور دریافت نشد. دوباره تلاش کنید.";
  } finally {
    button.disabled = false;
  }
}

application.addEventListener("submit", (event) => {
  event.preventDefault();
  post("/admin/apply", Object.fromEntries(new FormData(application)), application.querySelector("button"));
});
finish.addEventListener("submit", (event) => {
  event.preventDefault();
  const credentials = Object.fromEntries(new FormData(finish));
  finish.elements.password.value = "";
  post("/admin/apply/finish", credentials, finish.querySelector("button"));
});
refresh.addEventListener("click", check);
retry.addEventListener("click", () => post("/admin/apply/retry", {}, retry));
check();
