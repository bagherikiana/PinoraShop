import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useStore } from '../../context/StoreContext'
import Button from '../../components/common/Button'

export const ADMIN_SECTIONS = [
  ['accounts', '/admin/accounts', 'مدیران'],
  ['members', '/admin/members', 'اعضای سایت'],
  ['site', '/admin/site', 'محتوای سایت'],
  ['faqs', '/admin/faqs', 'پرسش‌های پرتکرار و دانش پشتیبانی'],
  ['orders/report', '/admin/reports/orders', 'گزارش سفارش‌ها'],
  ['product-copy', '/admin/product-copy', 'متن محصول'],
  ['incidents', '/admin/incidents', 'خطاهای ورک‌فلو'],
]

const columns = {
  '/admin/accounts': [['external_id', 'نام کاربری'], ['display_name', 'مدیر'], ['telegram_chat_id', 'تلگرام'], ['active', 'فعال'], ['awaiting_activation', 'در انتظار فعال‌سازی'], ['created_by_panel_admin', 'ثبت‌کننده']],
  '/admin/members': [['username', 'نام کاربری'], ['phone', 'موبایل'], ['email', 'ایمیل'], ['created_at', 'ثبت‌نام'], ['last_sign_in_at', 'آخرین ورود'], ['blocked', 'مسدود']],
  '/admin/incidents': [['id', 'شناسه'], ['workflow_name', 'ورک‌فلو'], ['source_execution_id', 'اجرا'], ['node_name', 'نود'], ['error_kind', 'خطا'], ['created_at', 'زمان']],
}
const faqCategories = { info: 'اطلاعات عمومی', manager: 'ارجاع به مدیر', catalog: 'کاتالوگ', order_status: 'پیگیری سفارش' }

function Field({ label, multiline = false, ...props }) {
  const Control = multiline ? 'textarea' : 'input'
  return <label>{label}<Control className="input" {...props} /></label>
}

function AdminForm({ onSave, children, ...props }) {
  return <form className="admin-panel admin-form admin-content-form" onSubmit={(event) => {
    event.preventDefault()
    onSave(new FormData(event.currentTarget), event.nativeEvent.submitter?.value)
  }} {...props}>{children}</form>
}

export default function AdminBackendSection({ endpoint, title }) {
  const [searchParams] = useSearchParams()
  const requestedProduct = searchParams.get('productId')
  const { logout } = useStore()
  const [offset, setOffset] = useState(0)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setLoadFailed(false)
    fetch(`${endpoint}?offset=${offset}`, { headers: { Accept: 'application/json' }, signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if ([401, 403].includes(response.status)) return logout()
        if (!response.ok) throw new Error()
        setData(await response.json())
      }).catch(() => { if (!controller.signal.aborted) setLoadFailed(true) })
    return () => controller.abort()
  }, [endpoint, offset, revision, logout])

  async function save(url, method, action, body, refresh = true) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', 'X-Admin-Action': action },
        body: JSON.stringify(body),
      })
      if ([401, 403].includes(response.status)) return await logout()
      if (!response.ok) {
        setMessage(response.status === 409 ? 'داده تغییر کرده یا تکراری است. صفحه را تازه کنید.' : 'عملیات انجام نشد. ورودی‌ها و وضعیت سرویس را بررسی کنید.')
        return
      }
      setMessage(refresh ? 'تغییرات ثبت شد.' : 'درخواست اجرا ثبت شد.')
      if (refresh) setRevision((value) => value + 1)
    } catch { setMessage('ارتباط با سرور برقرار نشد.') }
    finally { setBusy(false) }
  }

  function faq(row) {
    return <AdminForm key={row.id ?? 'new'} onSave={(fields) => save(row.id ? endpoint + '/' + row.id : endpoint,
      row.id ? 'PUT' : 'POST', 'faq', {
        ...Object.fromEntries(fields), active: fields.has('active'), ...(row.id ? { updatedAt: row.updated_at } : {}),
      })}>
      <Field label="پرسش" name="question" defaultValue={row.question} required maxLength={300} />
      <Field label="پاسخ" name="answer" defaultValue={row.answer} required maxLength={4000} multiline />
      <Field label="کلیدواژه‌ها" name="keywords" defaultValue={row.keywords} maxLength={1000} />
      <label>دسته<select className="input" name="category" defaultValue={row.category ?? 'info'}>
        {Object.entries(faqCategories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label className="admin-content-form__check"><input name="active" type="checkbox" defaultChecked={row.active ?? true} /> فعال</label>
      <div className="admin-form__actions">
        <Button type="submit" disabled={busy}>{row.id ? 'ذخیره' : 'افزودن پرسش'}</Button>
      </div>
    </AdminForm>
  }

  return <section className="admin-page">
    <header className="admin-page__header">
      <h1>{title}</h1>
      {endpoint === '/admin/reports/orders' && (
        <Button as={Link} to="/admin/orders" variant="secondary" icon={ArrowRight}>
          بازگشت به سفارش‌ها
        </Button>
      )}
    </header>
    {message && <p role="status">{message}</p>}
    {!data && (loadFailed ? (
      <div className="admin-panel">
        <p className="form-error" role="alert">اطلاعات بخش دریافت نشد.</p>
        <Button variant="secondary" onClick={() => setRevision((value) => value + 1)}>تلاش دوباره</Button>
      </div>
    ) : <p role="status">در حال دریافت اطلاعات…</p>)}
    {data && columns[endpoint] && <>
      {endpoint === '/admin/members' && <p>ثبت‌نام‌های ایمیلی در انتظار: {data.pending}</p>}
      <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr>{columns[endpoint].map(([key, label]) => <th key={key}>{label}</th>)}</tr></thead>
        <tbody>{data.rows.map((row, index) => <tr key={row.id ?? row.external_id ?? index}>
          {columns[endpoint].map(([key]) => <td key={key}>{typeof row[key] === 'boolean' ? (row[key] ? 'بله' : 'خیر') : row[key] ?? '—'}</td>)}
        </tr>)}</tbody>
      </table></div>
      {!data.rows.length && <p>موردی برای نمایش وجود ندارد.</p>}
    </>}
    {data && endpoint === '/admin/site' && <AdminForm onSave={(fields) => save(endpoint, 'PUT', 'site',
      { ...Object.fromEntries(fields), version: data.version })}>
      <Field label="عنوان" name="title" defaultValue={data.title} required maxLength={100} />
      <Field label="زیرعنوان" name="subtitle" defaultValue={data.subtitle} maxLength={300} multiline />
      <Field label="اعلان عمومی" name="announcement" defaultValue={data.announcement} maxLength={600} multiline />
      <div className="admin-form__actions"><Button type="submit" disabled={busy}>ذخیره</Button></div>
    </AdminForm>}
    {data && endpoint === '/admin/faqs' && <>
      <Button disabled={busy} onClick={() => save('/admin/workflows/faq-index/start', 'POST', 'workflow', {}, false)}>بازسازی دانش RAG</Button>
      {faq({})}{data.rows.map(faq)}
    </>}
    {data && endpoint === '/admin/reports/orders' && <div className="admin-panel">
      <p>تاریخ گزارش {data.report_day}</p><p>سفارش‌های ثبت‌شده {data.orders_received}</p>
      <p>مبلغ تأییدشده {data.approved_revenue_toman} تومان</p><p>در انتظار تصمیم {data.pending_orders}</p>
    </div>}
    {data && endpoint === '/admin/product-copy' && <>
      <AdminForm onSave={(fields) => save(endpoint, 'POST', 'product-copy', Object.fromEntries(fields))}>
        <label>محصول<select key={requestedProduct} className="input" name="productId" required
          defaultValue={data.products.find((product) => product.product_id === requestedProduct)?.product_id}>
          {data.products.map((product) => <option key={product.product_id} value={product.product_id}>{product.name}</option>)}
        </select></label>
        <div className="admin-form__actions">
          <Button type="submit" disabled={busy || !data.products.length}>صف تولید متن</Button>
        </div>
      </AdminForm>
      <Button disabled={busy} onClick={() => save('/admin/workflows/product-copy/start', 'POST', 'workflow', {}, false)}>اجرای تولید متن</Button>
      {data.rows.map((row) => <article className="admin-panel" key={row.id}>
        <h2>{row.product_name}</h2><p>{row.status} · {row.requested_by} · {row.decided_by ?? '—'}</p>
        {row.status === 'review' && <AdminForm onSave={(fields, decision) => {
          if (!['approve', 'reject'].includes(decision)) return
          const draft = Object.fromEntries(fields)
          save(endpoint + '/' + row.id, 'PUT', 'product-copy',
            decision === 'reject' ? { decision } : { ...draft, decision, hashtags: draft.hashtags.trim().split(/\s+/) })
        }}>
          <Field label="توضیح" name="description" defaultValue={row.description} maxLength={1800} multiline />
          <Field label="کپشن" name="caption" defaultValue={row.caption} maxLength={400} multiline />
          <Field label="پنج هشتگ با فاصله" name="hashtags" defaultValue={(row.hashtags ?? []).join(' ')} />
          <div className="admin-form__actions">
            <Button type="submit" value="approve" disabled={busy}>تأیید</Button>
            <Button type="submit" value="reject" disabled={busy} variant="secondary">رد</Button>
          </div>
        </AdminForm>}
      </article>)}
    </>}
    {data?.rows && <div className="admin-form__actions">
      <Button disabled={busy || offset === 0} onClick={() => setOffset((value) => Math.max(0, value - 50))}>صفحهٔ قبل</Button>
      <Button disabled={busy || !data.more} onClick={() => setOffset((value) => value + 50)}>صفحهٔ بعد</Button>
    </div>}
  </section>
}
