"use strict";

const byId = (id) => document.getElementById(id);
const money = (amount) => amount.toLocaleString("fa-IR") + " تومان";
const feedback = byId("shop-feedback");
const form = byId("checkout-form");
const cartKey = "shop-cart";
const accessKey = "shop-access";
const variants = new Map();
const statuses = { pending_confirmation: "در انتظار تأیید مدیر", approved: "تأیید شد", rejected: "رد شد" };
const errors = {
  INVALID_ORDER: "اطلاعات سفارش یا موجودی انتخاب‌شده را بررسی کنید.",
  INSUFFICIENT_STOCK: "موجودی یکی از گزینه‌ها کافی نیست.",
  ORDER_CODE_CONFLICT: "جزئیات سفارش با درخواست قبلی تفاوت دارد.",
  ORDER_NOT_FOUND: "این سفارش پیدا نشد.",
};
let customer = null;
let cart;
let submitting = false;
let accountUnavailable = false;
try {
  const saved = JSON.parse(sessionStorage.getItem(cartKey));
  cart = saved && Array.isArray(saved.items) ? saved : { items: [] };
} catch {
  cart = { items: [] };
}

async function request(url, options = {}) {
  const access = sessionStorage.getItem(accessKey);
  const headers = {};
  if (access) headers.Authorization = "Bearer " + access;
  if (options.body) headers["Content-Type"] = "application/json";
  return fetch(url, { ...options, headers });
}

function saveCart() {
  sessionStorage.setItem(cartKey, JSON.stringify(cart));
}

function updateCart(variantId, delta) {
  if (submitting) return;
  const quantity = (cart.items.find((item) => item.variantId === variantId)?.quantity ?? 0) + delta;
  if (delta > 0 && quantity > (variants.get(variantId)?.stock ?? 0)) {
    feedback.textContent = errors.INSUFFICIENT_STOCK;
    return;
  }
  feedback.textContent = "";
  cart.items = cart.items.filter((item) => item.variantId !== variantId);
  if (quantity > 0) cart.items.push({ variantId, quantity });
  cart.requestId = null;
  saveCart();
  renderCart();
}

function renderCart() {
  const list = byId("cart");
  list.replaceChildren();
  let total = 0;
  for (const item of cart.items) {
    const variant = variants.get(item.variantId);
    const row = document.createElement("li");
    const remove = document.createElement("button");
    remove.textContent = "کم کردن";
    remove.addEventListener("click", () => updateCart(item.variantId, -1));
    row.append((variant?.label ?? "گزینهٔ ناموجود") + " × " + item.quantity.toLocaleString("fa-IR") + " ", remove);
    list.append(row);
    if (variant) total += variant.unitPriceToman * item.quantity;
  }
  byId("total").textContent = cart.items.length ? "جمع سبد " + money(total) : "سبد خرید خالی است.";
  const unavailable = cart.items.some((item) => !variants.has(item.variantId));
  byId("continue").disabled = !cart.items.length || unavailable || accountUnavailable;
  if (!cart.items.length || unavailable) form.hidden = true;
}

function renderCatalog(products) {
  for (const product of products) {
    const card = document.createElement("article");
    const title = document.createElement("h3");
    title.textContent = product.name;
    card.append(title);
    for (const variant of product.variants ?? []) {
      if (!variant.active) continue;
      const label = variant.color || variant.sku;
      const line = document.createElement("div");
      line.className = "row";
      line.append(label + " · " + money(variant.unitPriceToman));
      const add = document.createElement("button");
      add.textContent = variant.stock > 0 ? "افزودن" : "ناموجود";
      add.disabled = !(variant.stock > 0);
      add.addEventListener("click", () => updateCart(variant.variantId, 1));
      line.append(add);
      card.append(line);
      variants.set(variant.variantId, {
        label: product.name + " · " + label, unitPriceToman: variant.unitPriceToman, stock: variant.stock,
      });
    }
    byId("catalog").append(card);
  }
}

function goToAccount() {
  location.assign("/account?next=shop&mode=signup");
}

function receiptKey() {
  return "shop-receipt:" + customer.id;
}

function showOrder(order) {
  sessionStorage.setItem(receiptKey(), order.orderCode);
  byId("order-code").textContent = order.orderCode;
  byId("order-status").textContent = statuses[order.status] + " · " + money(order.totalAmountToman);
  byId("payment-status").hidden = order.status !== "approved" || order.paymentAvailable;
  byId("receipt").hidden = false;
}

async function refreshOrder() {
  if (!customer) return;
  const code = sessionStorage.getItem(receiptKey());
  if (!code) return;
  const response = await request("/checkout/orders/" + encodeURIComponent(code));
  if (response.status === 401) {
    sessionStorage.removeItem(accessKey);
    goToAccount();
  } else if (response.ok) {
    showOrder(await response.json());
  } else if (response.status === 404) {
    sessionStorage.removeItem(receiptKey());
    byId("receipt").hidden = true;
    feedback.textContent = errors.ORDER_NOT_FOUND;
  } else {
    throw new Error("Order status unavailable");
  }
}

byId("continue").addEventListener("click", () => {
  if (!customer) {
    goToAccount();
    return;
  }
  form.hidden = false;
  form.elements.customerName.focus();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!customer || !cart.items.length) return;
  const submit = form.querySelector("button");
  if (submitting) return;
  submitting = true;
  submit.disabled = true;
  feedback.textContent = "";
  try {
    cart.requestId ||= crypto.randomUUID();
    saveCart();
    const fields = Object.fromEntries(new FormData(form));
    const response = await request("/checkout/orders", {
      method: "POST", body: JSON.stringify({ ...fields, requestId: cart.requestId, items: cart.items }),
    });
    if (response.status === 401) {
      sessionStorage.removeItem(accessKey);
      goToAccount();
      return;
    }
    const result = await response.json();
    if (!response.ok) throw new Error(errors[result.detail?.code] ?? "ثبت سفارش انجام نشد. دوباره تلاش کنید.");
    cart = { items: [] };
    saveCart();
    form.reset();
    renderCart();
    showOrder(result);
  } catch (error) {
    feedback.textContent = error instanceof TypeError ? "ارتباط با فروشگاه برقرار نشد." : error.message;
  } finally {
    submitting = false;
    submit.disabled = false;
  }
});

byId("refresh-order").addEventListener("click", () => {
  refreshOrder().catch(() => { feedback.textContent = "وضعیت سفارش دریافت نشد."; });
});

byId("shop-logout").addEventListener("click", async () => {
  try {
    const response = await request("/auth/logout", { method: "POST" });
    if (!response.ok && response.status !== 401) throw new Error();
    sessionStorage.removeItem(accessKey);
    location.reload();
  } catch {
    feedback.textContent = "خروج انجام نشد. دوباره تلاش کنید.";
  }
});

async function loadShop() {
  const response = await request("/products");
  if (!response.ok) throw new Error();
  renderCatalog(await response.json());
  if (sessionStorage.getItem(accessKey)) {
    const profile = await request("/auth/me");
    if (profile.ok) {
      const account = await profile.json();
      if (account.mobile) customer = account;
    } else if (profile.status !== 401 && profile.status !== 403) {
      accountUnavailable = true;
      renderCart();
      feedback.textContent = "ارتباط با حساب مشتری موقتاً برقرار نشد.";
      return;
    }
    if (!customer) sessionStorage.removeItem(accessKey);
  }
  byId("shop-logout").hidden = !customer;
  renderCart();
  if (customer && !byId("continue").disabled && new URLSearchParams(location.search).get("checkout") === "1") {
    form.hidden = false;
    form.elements.customerName.focus();
  }
  try {
    await refreshOrder();
  } catch {
    feedback.textContent = "وضعیت سفارش دریافت نشد.";
  }
}

loadShop().catch(() => { feedback.textContent = "اطلاعات فروشگاه دریافت نشد."; });
