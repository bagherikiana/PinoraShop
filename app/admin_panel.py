from html import escape
from urllib.parse import urlencode


LABELS = {
    "pending_confirmation": "در انتظار تصمیم",
    "approved": "تأییدشده",
    "rejected": "ردشده",
}

ADMIN_LINKS = {
    "/admin/orders": "سفارش‌ها",
    "/admin/faqs": "پرسش‌های پرتکرار",
    "/admin/accounts": "مدیران",
    "/admin/members": "اعضای سایت",
    "/admin/site": "محتوای سایت",
    "/admin/reports/orders": "گزارش سفارش‌ها",
    "/admin/product-copy": "متن محصول",
    "/admin/incidents": "خطاهای ورک‌فلو",
}


def admin_nav(current: str) -> str:
    links = "".join(
        f'<a href="{"/store/admin/orders" if path == "/admin/orders" else path}"'
        + (' aria-current="page"' if current == path else "") + f">{label}</a>"
        for path, label in ADMIN_LINKS.items()
    )
    return f'<nav aria-label="بخش‌های پنل"><a href="/store/admin/dashboard">داشبورد پینورا</a>{links}</nav>'


def orders_url(status: str, offset: int = 0) -> str:
    return "/admin/orders?" + escape(urlencode({"status": status, "offset": offset}), quote=True)


def render_order(order: dict) -> str:
    code = escape(order["orderCode"])
    customer = order["customer"]
    fields = " · ".join(escape(str(customer.get(key) or "—")) for key in ("name", "phone", "address"))
    items = "".join(
        f'<li>{escape(item["productName"])} · {escape(item["color"] or item["sku"])} × {item["quantity"]}</li>'
        for item in order["items"]
    )
    actions = ""
    if order["status"] == "pending_confirmation":
        actions = f"""
          <form data-order-code="{code}">
            <button name="decision" value="approve">تأیید سفارش</button>
            <button name="decision" value="reject">رد سفارش</button>
          </form>
          <p role="status"></p>
        """
    manager = order.get("decidedByAdmin")
    audit = f"<p>تصمیم مدیر: {escape(manager)}</p>" if manager else ""
    return f"""
      <article>
        <h2><bdi>{code}</bdi></h2>
        <p>{LABELS[order["status"]]} · {order["totalAmountToman"]:,} تومان</p>
        <details><summary>جزئیات سفارش</summary><p>{fields}</p><ul>{items}</ul></details>
        {audit}
        {actions}
      </article>
    """


def render_orders(page: dict, status: str, admin_name: str) -> str:
    tabs = "".join(
        f'<a href="{orders_url(key)}"' + (' aria-current="page"' if status == key else "")
        + f">{label}</a>"
        for key, label in LABELS.items()
    )
    offset, limit = page["offset"], page["limit"]
    previous = f'<a href="{orders_url(status, max(0, offset - limit))}">صفحهٔ قبل</a>' if offset else ""
    following = f'<a href="{orders_url(status, offset + limit)}">صفحهٔ بعد</a>' if offset + limit < page["total"] else ""
    orders = "".join(render_order(order) for order in page["items"]) or "<p>سفارشی در این صفحه نیست.</p>"
    return f"""<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>مدیریت سفارش‌ها</title>
  <style>
    body {{ font: 1rem/1.7 system-ui, sans-serif; max-width: 58rem; margin: 2rem auto; padding: 0 1rem; }}
    nav {{ display: flex; flex-wrap: wrap; gap: 1rem; margin: 1rem 0; }}
    [aria-current] {{ font-weight: bold; }}
    article {{ border: 1px solid #bbb; border-radius: .5rem; padding: 1rem; margin: 1rem 0; }}
    h2 {{ margin: 0; font-size: 1.15rem; overflow-wrap: anywhere; }}
    form {{ display: flex; flex-wrap: wrap; gap: .75rem; margin-top: .8rem; }}
    button {{ font: inherit; padding: .25rem .75rem; cursor: pointer; }}
  </style>
</head>
<body>
  <main>
    <h1>مدیریت سفارش‌ها</h1>
    <p>{escape(admin_name)} · {page["total"]:,} سفارش در این وضعیت</p>
    {admin_nav("/admin/orders")}
    <nav aria-label="وضعیت سفارش">{tabs}</nav>
    {orders}
    <nav aria-label="صفحه‌بندی">{previous}{following}</nav>
  </main>
  <script>
    document.addEventListener("submit", async (event) => {{
      const form = event.target;
      if (!form.dataset.orderCode || !event.submitter) return;
      event.preventDefault();
      const decision = event.submitter.value;
      if (!confirm(decision === "approve" ? "سفارش تأیید شود؟" : "سفارش رد شود؟")) return;
      const buttons = [...form.querySelectorAll("button")];
      const feedback = form.parentElement.querySelector("[role=status]");
      buttons.forEach(button => button.disabled = true);
      try {{
        const response = await fetch("/admin/orders/decision", {{
          method: "POST",
          headers: {{ "Content-Type": "application/json", "X-Admin-Action": "decision" }},
          body: JSON.stringify({{ orderCode: form.dataset.orderCode, decision }}),
        }});
        if (response.ok || response.status === 409) {{
          location.reload();
          return;
        }}
        feedback.textContent = "ثبت تصمیم ناموفق بود. دسترسی و اتصال را بررسی کنید.";
      }} catch {{
        feedback.textContent = "اتصال قطع شد. پیش از تلاش مجدد صفحه را تازه کنید.";
      }}
      buttons.forEach(button => button.disabled = false);
    }});
  </script>
</body>
</html>"""


FAQ_CATEGORIES = {
    "info": "اطلاعات عمومی",
    "manager": "ارجاع به مدیر",
    "catalog": "کاتالوگ",
    "order_status": "پیگیری سفارش",
}


def render_workflow_start(workflow: str, label: str) -> str:
    return f"""
      <div>
        <button type="button" data-workflow="{escape(workflow)}">{escape(label)}</button>
        <p role="status" aria-live="polite"></p>
      </div>
      <script src="/admin/workflows/client.js?v=1" defer></script>
    """


def render_faq_form(row: dict | None = None) -> str:
    editing = row is not None
    values = row if row is not None else {"question": "", "answer": "", "keywords": "", "category": "info", "active": True}
    options = "".join(
        f'<option value="{key}"{" selected" if key == values["category"] else ""}>{label}</option>'
        for key, label in FAQ_CATEGORIES.items()
    )
    timestamp = f'<input type="hidden" name="updatedAt" value="{escape(row["updated_at"].isoformat())}">' if editing else ""
    endpoint = f'/admin/faqs/{int(row["id"])}' if editing else "/admin/faqs"
    return f"""
      <form method="post" data-endpoint="{endpoint}" data-method="{'PUT' if editing else 'POST'}">
        {timestamp}
        <label>پرسش<input name="question" required maxlength="300" value="{escape(values['question'])}"></label>
        <label>پاسخ<textarea name="answer" required maxlength="4000" rows="4">{escape(values['answer'])}</textarea></label>
        <label>کلیدواژه‌ها<input name="keywords" maxlength="1000" value="{escape(values['keywords'])}"></label>
        <label>دسته<select name="category">{options}</select></label>
        <label><input type="checkbox" name="active"{" checked" if values["active"] else ""}> فعال</label>
        <button type="submit">ذخیره</button>
        <p role="status"></p>
      </form>
    """


def render_faqs(rows: list[dict], admin_name: str, offset: int, has_more: bool) -> str:
    entries = "".join(
        f"""<details id="faq-{int(row['id'])}">
          <summary>{escape(row['question'])} · {'فعال' if row['active'] else 'غیرفعال'}</summary>
          <p>آخرین ویرایش: {escape(row['updated_by_admin'] or '—')}</p>
          {render_faq_form(row)}
        </details>"""
        for row in rows
    ) or "<p>پرسشی در این صفحه نیست.</p>"
    previous = f'<a href="?offset={max(0, offset - 50)}">صفحهٔ قبل</a>' if offset else ""
    following = f'<a href="?offset={offset + 50}">صفحهٔ بعد</a>' if has_more else ""
    return f"""<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>مدیریت پرسش‌های پرتکرار</title>
  <style>
    body {{ font: 1rem/1.7 system-ui, sans-serif; max-width: 58rem; margin: 2rem auto; padding: 0 1rem; }}
    nav {{ display: flex; gap: 1rem; margin: 1rem 0; }}
    details {{ border: 1px solid #bbb; border-radius: .5rem; margin: .6rem 0; padding: .7rem; }}
    summary {{ cursor: pointer; overflow-wrap: anywhere; }}
    form {{ display: grid; gap: .5rem; margin-top: .7rem; }}
    label {{ display: block; }}
    input:not([type=checkbox]), textarea, select {{ display: block; width: 100%; box-sizing: border-box; }}
    input, textarea, select, button {{ font: inherit; }}
    button {{ justify-self: start; }}
  </style>
</head>
<body>
  <main>
    <h1>مدیریت پرسش‌های پرتکرار</h1>
    <p>{escape(admin_name)}</p>
    {admin_nav("/admin/faqs")}
    {render_workflow_start("faq-index", "بازسازی دانش پشتیبانی")}
    <details><summary>افزودن پرسش</summary>{render_faq_form()}</details>
    {entries}
    <nav aria-label="صفحه‌بندی">{previous}{following}</nav>
  </main>
  <script>
    for (const form of document.querySelectorAll("form[data-endpoint]")) {{
      form.addEventListener("submit", async (event) => {{
        event.preventDefault();
        const button = form.querySelector("button");
        const feedback = form.querySelector("[role=status]");
        const body = Object.fromEntries(new FormData(form));
        body.active = form.elements.active.checked;
        button.disabled = true;
        try {{
          const response = await fetch(form.dataset.endpoint, {{
            method: form.dataset.method,
            headers: {{ "Content-Type": "application/json", "X-Admin-Action": "faq" }},
            body: JSON.stringify(body),
          }});
          if (response.ok) {{ location.reload(); return; }}
          const result = await response.json();
          const code = result.detail?.code;
          feedback.textContent = code === "FAQ_CHANGED" ? "پرسش در این فاصله تغییر کرده است. صفحه را تازه کنید."
            : code === "DUPLICATE_QUESTION" ? "این پرسش قبلاً ثبت شده است."
            : "ذخیره ناموفق بود. ورودی و دسترسی را بررسی کنید.";
        }} catch {{
          feedback.textContent = "پاسخ سرور دریافت نشد. پیش از تلاش مجدد صفحه را تازه کنید.";
        }} finally {{
          button.disabled = false;
        }}
      }});
    }}
  </script>
</body>
</html>"""


def admin_management_page(path: str, admin_name: str, content: str, *, form: bool = False) -> str:
    title = ADMIN_LINKS[path]
    script = """<script>
      for (const form of document.querySelectorAll("form[data-action]")) {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const buttons = [...form.querySelectorAll("button")];
        const feedback = form.querySelector("[role=status]");
        let body = Object.fromEntries(new FormData(form));
        if (event.submitter?.name) body[event.submitter.name] = event.submitter.value;
        if (body.decision === "reject") body = {decision:"reject"};
        if ("hashtags" in body) body.hashtags = body.hashtags.trim().split(/\\s+/u).filter(Boolean);
        if (body.version) body.version = Number(body.version);
        buttons.forEach(button => button.disabled = true);
        try {
          const response = await fetch(form.dataset.endpoint ?? location.pathname, {
            method: form.dataset.method,
            headers: {"Content-Type":"application/json", "X-Admin-Action":form.dataset.action},
            body: JSON.stringify(body),
          });
          if (response.ok) {
            location.assign(location.pathname);
            return;
          }
          const code = (await response.json()).detail?.code;
          feedback.textContent = code === "SITE_CONTENT_CHANGED" ? "محتوا در این فاصله تغییر کرده است. صفحه را تازه کنید."
            : code === "PRODUCT_COPY_ALREADY_OPEN" ? "برای این محصول پیش‌نویس باز وجود دارد."
            : code === "PRODUCT_CHANGED" ? "محصول بعد از تولید پیش‌نویس تغییر کرده است. پیش‌نویس تازه بسازید."
            : "ذخیره انجام نشد. ورودی و دسترسی را بررسی کنید.";
        } catch {
          feedback.textContent = "پاسخ سرور دریافت نشد. پیش از تلاش مجدد صفحه را تازه کنید.";
        } finally {
          buttons.forEach(button => button.disabled = false);
        }
      });
      }
    </script>""" if form else ""
    return f"""<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <style>
    body {{ font: 1rem/1.7 system-ui, sans-serif; max-width: 58rem; margin: 2rem auto; padding: 0 1rem; }}
    nav {{ display: flex; flex-wrap: wrap; gap: 1rem; margin: 1rem 0; }}
    [aria-current] {{ font-weight: bold; }}
    form {{ display: grid; gap: .6rem; max-width: 40rem; margin: 1rem 0; }}
    label {{ display: grid; gap: .2rem; }}
    input, textarea, button {{ font: inherit; padding: .3rem .5rem; }}
    button {{ justify-self: start; }}
    .table-wrap {{ overflow-x: auto; }}
    table {{ border-collapse: collapse; width: 100%; }}
    th, td {{ padding: .45rem .65rem; text-align: start; border-bottom: 1px solid #bbb; }}
  </style>
</head>
<body>
  <main>
    <h1>{title}</h1>
    <p>{escape(admin_name)}</p>
    {admin_nav(path)}
    {content}
  </main>
  {script}
</body>
</html>"""


def management_pager(offset: int, has_more: bool) -> str:
    previous = f'<a href="?offset={max(0, offset - 50)}">صفحهٔ قبل</a>' if offset else ""
    following = f'<a href="?offset={offset + 50}">صفحهٔ بعد</a>' if has_more else ""
    return f'<nav aria-label="صفحه‌بندی">{previous}{following}</nav>' if previous or following else ""


def show_time(value) -> str:
    return escape(value.strftime("%Y-%m-%d %H:%M %Z")) if value else "—"


def render_accounts(rows: list[dict], admin_name: str, offset: int, has_more: bool) -> str:
    def account_status(row):
        if row["awaiting_activation"]:
            return "در انتظار فعال‌سازی"
        return "فعال" if row["active"] else "غیرفعال"

    entries = "".join(
        f"""<tr><td><bdi>{escape(row['external_id'] or '—')}</bdi></td>
        <td>{escape(row['display_name'] or '—')}</td>
        <td><bdi>{escape(row['telegram_chat_id'] or ('ورود توکنی' if row['token_login'] else '—'))}</bdi></td>
        <td>{account_status(row)}</td>
        <td><bdi>{escape(row['created_by_panel_admin'] or '—')}</bdi></td></tr>"""
        for row in rows
    )
    content = f"""
      <p><a href="/admin/apply">درخواست دسترسی مدیریت</a></p>
      <div class="table-wrap">
        <table><thead><tr><th>نام کاربری</th><th>نام</th><th>شناسهٔ چت تلگرام</th><th>وضعیت</th><th>تأییدکننده</th></tr></thead>
        <tbody>{entries or '<tr><td colspan="5">مدیری در این صفحه نیست.</td></tr>'}</tbody></table>
      </div>
      {management_pager(offset, has_more)}
    """
    return admin_management_page("/admin/accounts", admin_name, content)


def render_members(rows: list[dict], admin_name: str, offset: int, has_more: bool, pending_signups: int) -> str:
    entries = "".join(
        f"""<tr>
        <td><bdi>{escape(row['username'] or '—')}</bdi></td>
        <td><bdi>{escape(row['phone'] or '—')}</bdi></td>
        <td><bdi>{escape(row['email'] or '—')}</bdi></td>
        <td><bdi>{show_time(row['created_at'])}</bdi></td>
        <td><bdi>{show_time(row['last_sign_in_at'])}</bdi></td>
        <td>{'مسدود' if row['blocked'] else 'فعال'}</td>
        </tr>"""
        for row in rows
    )
    content = f"""
      <p>درخواست‌های قدیمی عضویت در انتظار تأیید ایمیل: {pending_signups:,}</p>
      <div class="table-wrap">
        <table><thead><tr><th>نام کاربری</th><th>موبایل</th><th>ایمیل</th><th>تاریخ عضویت</th><th>آخرین ورود</th><th>وضعیت</th></tr></thead>
        <tbody>{entries or '<tr><td colspan="6">عضوی در این صفحه نیست.</td></tr>'}</tbody></table>
      </div>
      {management_pager(offset, has_more)}
    """
    return admin_management_page("/admin/members", admin_name, content)


def render_site_content(row: dict, admin_name: str) -> str:
    editor = escape(row["updated_by_panel_admin"] or "—")
    content = f"""
      <p>آخرین ویرایش: <bdi>{editor}</bdi> · <bdi>{show_time(row['updated_at'])}</bdi></p>
      <form method="post" data-method="PUT" data-action="site">
        <input type="hidden" name="version" value="{row['version']}">
        <label>عنوان سایت<input name="title" required maxlength="100" value="{escape(row['title'])}"></label>
        <label>زیرعنوان<textarea name="subtitle" maxlength="300" rows="3">{escape(row['subtitle'])}</textarea></label>
        <label>اعلان عمومی<textarea name="announcement" maxlength="600" rows="4">{escape(row['announcement'])}</textarea></label>
        <button type="submit">ذخیرهٔ محتوا</button>
        <p role="status"></p>
      </form>
    """
    return admin_management_page("/admin/site", admin_name, content, form=True)


def render_order_report(row: dict, admin_name: str) -> str:
    content = f"""
      <p>تاریخ گزارش به وقت تهران: <bdi>{row['report_day'].isoformat()}</bdi></p>
      <p>سفارش‌های ثبت‌شده در روز گزارش: {row['orders_received']:,}</p>
      <p>مبلغ سفارش‌های تأییدشده در روز گزارش: {row['approved_revenue_toman']:,.0f} تومان</p>
      <p>سفارش‌های در انتظار تصمیم در حال حاضر: {row['pending_orders']:,}</p>
    """
    return admin_management_page("/admin/reports/orders", admin_name, content)


def render_product_copy(rows: list[dict], admin_name: str, offset: int, has_more: bool, products: list[dict]) -> str:
    labels = {
        "queued": "در صف تولید", "generating": "در حال تولید", "review": "آمادهٔ بررسی",
        "approved": "تأییدشده", "rejected": "ردشده", "failed": "تولید ناموفق",
    }
    entries = []
    for row in rows:
        actions = ""
        if row["status"] == "review":
            actions = f"""
              <form method="post" data-method="PUT" data-action="product-copy"
                    data-endpoint="/admin/product-copy/{int(row['id'])}">
                <label>توضیح (حداکثر ۸۰ کلمه)<textarea name="description" required maxlength="1800" rows="4">{escape(row['description'])}</textarea></label>
                <label>کپشن<textarea name="caption" required maxlength="400" rows="3">{escape(row['caption'])}</textarea></label>
                <label>۵ هشتگ با فاصله<input name="hashtags" required maxlength="225" value="{escape(' '.join(row['hashtags']))}"></label>
                <button name="decision" value="approve">تأیید و ذخیره روی محصول</button>
                <button name="decision" value="reject" formnovalidate>رد پیش‌نویس</button>
                <p role="status"></p>
              </form>
            """
        entries.append(f"""
          <details>
            <summary>{escape(row['product_name'])} · {labels[row['status']]}</summary>
            <p>درخواست‌کننده: <bdi>{escape(row['requested_by'])}</bdi> ·
               تصمیم مدیر: <bdi>{escape(row['decided_by'] or '—')}</bdi></p>
            {actions}
          </details>
        """)
    options = "".join(f'<option value="{escape(row["product_id"])}">{escape(row["name"])}</option>' for row in products)
    content = f"""
      <form method="post" data-method="POST" data-action="product-copy">
        <label>شناسهٔ محصول<input name="productId" list="active-products" required maxlength="100" dir="ltr"></label>
        <datalist id="active-products">{options}</datalist>
        <button type="submit">درخواست تولید متن</button>
        <p role="status"></p>
      </form>
      {render_workflow_start("product-copy", "اجرای تولید متن")}
      {''.join(entries) or '<p>درخواستی ثبت نشده است.</p>'}
      {management_pager(offset, has_more)}
    """
    return admin_management_page("/admin/product-copy", admin_name, content, form=True)


def render_incidents(rows: list[dict], admin_name: str, offset: int, has_more: bool) -> str:
    entries = "".join(
        f"""<tr><td>{row['id']}</td>
        <td>{escape(row['workflow_name'])}</td><td>{escape(row['source_execution_id'] or '—')}</td>
        <td>{escape(row['node_name'] or '—')}</td><td>{escape(row['error_kind'])}</td>
        <td><bdi>{show_time(row['created_at'])}</bdi></td></tr>"""
        for row in rows
    )
    content = f"""
      <div class="table-wrap">
        <table><thead><tr><th>پیگیری</th><th>ورک‌فلو</th><th>اجرا</th><th>مرحله</th><th>نوع خطا</th><th>زمان</th></tr></thead>
        <tbody>{entries or '<tr><td colspan="6">خطایی ثبت نشده است.</td></tr>'}</tbody></table>
      </div>
      {management_pager(offset, has_more)}
    """
    return admin_management_page("/admin/incidents", admin_name, content)
