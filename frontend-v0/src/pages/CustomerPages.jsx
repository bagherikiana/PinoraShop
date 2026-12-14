import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Headphones, LogOut, Mail, UserRound } from 'lucide-react'
import Button from '../components/common/Button'
import { useStore } from '../context/StoreContext'
import { formatPrice } from '../lib/format'

const errors = {
  CUSTOMER_ALREADY_REGISTERED: 'این شماره موبایل قبلاً ثبت شده است. از بخش ورود وارد حساب شوید.',
  CUSTOMER_EMAIL_ALREADY_REGISTERED: 'این ایمیل قبلاً برای حساب دیگری ثبت شده است.',
  INSUFFICIENT_STOCK: 'موجودی یکی از کالاها کافی نیست.',
  PASSWORD_RESET_INVALID_CODE: 'کد بازیابی نادرست، منقضی یا هنوز ارسال نشده است.',
  ORDER_NOT_FOUND: 'سفارش در حساب شما پیدا نشد.',
  CUSTOMER_LOGIN_REQUIRED: 'ابتدا وارد حساب شوید.',
}

let refreshing
export async function customerRequest(path, { method = 'GET', body, authenticated = true } = {}) {
  const send = () => fetch(path, {
    method,
    headers: {
      'X-Store-Action': 'customer',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  })
  let response = await send()
  if (response.status === 401 && authenticated) {
    refreshing ||= customerRequest('/auth/refresh', {
      method: 'POST', authenticated: false,
    }).finally(() => { refreshing = null })
    await refreshing
    response = await send()
  }
  const result = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    const code = result?.detail?.code
    const message = errors[code] ?? ({
      401: 'اطلاعات ورود صحیح نیست یا نشست پایان یافته است.',
      409: 'اطلاعات با وضعیت فعلی فروشگاه سازگار نیست.',
      422: 'مقادیر فرم را بررسی کنید.',
      429: 'تعداد تلاش‌ها زیاد است. کمی بعد دوباره امتحان کنید.',
    }[response.status] ?? 'ارتباط با فروشگاه برقرار نشد.')
    throw Object.assign(new Error(message), { status: response.status })
  }
  return result
}

function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  async function run(action) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try { await action() }
    catch (failure) { setError(failure instanceof TypeError ? 'اتصال به فروشگاه برقرار نشد.' : failure.message) }
    finally { inFlight.current = false; setBusy(false) }
  }
  return { busy, error, run }
}

function Frame({ title, children, error }) {
  return <section className="page container checkout-page">
    <header className={title === 'حساب مشتری' ? 'sr-only' : 'page__header'}><h1>{title}</h1></header>
    {error && <p className="form-error" role="alert">{error}</p>}
    {children}
  </section>
}

function Input({ label, name, ...props }) {
  return <label>{label}<input className="input" name={name} {...props} /></label>
}

function useCustomer() {
  const [customer, setCustomer] = useState(undefined)
  const [profileError, setProfileError] = useState('')
  useEffect(() => {
    let active = true
    customerRequest('/auth/me').then((value) => { if (active) setCustomer(value) })
      .catch((error) => {
        if (!active) return
        if (![401, 403].includes(error.status)) setProfileError(error.message)
        setCustomer(null)
      })
    return () => { active = false }
  }, [])
  return { customer, setCustomer, profileError }
}

export function AccountPage() {
  const [reset, setReset] = useState(null)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const next = { checkout: '/checkout', tracking: '/order-tracking' }[params.get('next')]
  const [mode, setMode] = useState(params.get('mode') === 'signup' ? 'signup' : 'login')
  const { customer, setCustomer, profileError } = useCustomer()
  const { busy, error, run } = useAction()
  const [email, setEmail] = useState('')
  const [notice, setNotice] = useState('')
  const [verification, setVerification] = useState(null)
  const [confirmationToken, setConfirmationToken] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token_hash'))

  useEffect(() => {
    if (!customer?.mobile || next) return
    let active = true
    customerRequest('/auth/email-verification').then((value) => {
      if (active) { setVerification(value); setEmail(value.pendingEmail ?? value.email ?? '') }
    }).catch(() => {})
    return () => { active = false }
  }, [customer, next])

  useEffect(() => {
    if (next && customer?.mobile) navigate(next, { replace: true })
  }, [customer, next, navigate])

  const submit = (event) => {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    run(async () => {
      let body = data
      if (mode === 'login') {
        const identifier = data.identifier.trim()
        body = { [identifier.includes('@') ? 'email' : 'mobile']: identifier, password: data.password }
      }
      const result = await customerRequest('/auth/' + (mode === 'code' ? 'verify-code' : mode),
        { method: 'POST', body, authenticated: false })
      setCustomer(result.user)
      if (result.user?.mobile && next) navigate(next, { replace: true })
      else if (next) setNotice('برای ثبت یا پیگیری سفارش، با حساب موبایلی وارد شوید.')
    })
  }

  return <Frame title="حساب مشتری" error={error || profileError}>
    {notice && <p role="status">{notice}</p>}
    {!customer && mode !== 'signup' && confirmationToken && <Button disabled={busy} onClick={() => run(async () => {
      const result = await customerRequest('/auth/confirm', {
        method: 'POST', authenticated: false, body: { tokenHash: confirmationToken },
      })
      setConfirmationToken(null)
      history.replaceState(history.state, '', location.pathname + location.search)
      setCustomer(result.user)
      setNotice('ایمیل تأیید شد.')
    })}>تأیید ایمیل</Button>}
    {customer === undefined ? <p>در حال بررسی حساب…</p> : customer ? (
      <div className="customer-profile" dir="rtl">
        <section className="card customer-profile__card">
          <div className="customer-profile__identity">
            <span className="customer-profile__avatar"><UserRound size={28} aria-hidden="true" /></span>
            <div><h2><bdi>{customer.displayName || 'حساب من'}</bdi></h2>
              <p>{customer.mobile ? 'شماره موبایل' : 'ایمیل حساب'} <bdi dir="ltr">{customer.mobile || customer.email}</bdi></p>
            </div>
          </div>
          <div className="customer-profile__actions">
        {customer.mobile && <Button as={Link} to="/account/support" icon={Headphones} variant="secondary">درخواست‌های پشتیبانی</Button>}
        <Button type="button" icon={LogOut} variant="ghost" disabled={busy} onClick={() => run(async () => {
          await customerRequest('/auth/logout', { method: 'POST' })
          setCustomer(null)
          setVerification(null)
          setNotice('')
        })}>خروج از حساب</Button>
          </div>
        </section>
        {verification && <section className="card customer-profile__card">
          <h2 className="customer-profile__heading"><Mail size={20} aria-hidden="true" /> ایمیل حساب</h2>
          {verification.verified ? <p className="customer-profile__verified">ایمیل تأیید شده است.</p> :
          <form className="checkout-form" onSubmit={(event) => {
          event.preventDefault()
          const code = new FormData(event.currentTarget).get('code')
          run(async () => {
            if (code) {
              await customerRequest('/auth/email-verification/confirm', { method: 'POST', body: { code } })
              setVerification({ verified: true })
              setNotice('ایمیل تأیید شد.')
            } else {
              const status = await customerRequest('/auth/email-verification/request', { method: 'POST', body: { email } })
              const verified = status.state === 'verified'
              setVerification({ verified, pendingEmail: verified ? null : email })
              setNotice(verified ? 'ایمیل تأیید شده است.' : 'درخواست ارسال کد ثبت شد.')
            }
          })
        }}>
          <p className="inline-notice">برای اینکه بعداً بتوانید رمز عبورتان را بازیابی کنید، ایمیلتان را تأیید کنید. تا قبل از تأیید ایمیل، بازیابی رمز در دسترس نیست.</p>
          <Input name="email" label="نشانی ایمیل" type="email" dir="ltr" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          {verification.pendingEmail && <Input label="کد ایمیل" name="code" inputMode="numeric" />}
          <Button type="submit" disabled={busy}>{verification.pendingEmail ? 'تأیید یا ارسال دوبارهٔ کد' : 'ارسال کد تأیید'}</Button>
        </form>}
        </section>}
      </div>
    ) : reset ? <form className="checkout-form customer-account-form card" onSubmit={(event) => {
      event.preventDefault()
      const fields = Object.fromEntries(new FormData(event.currentTarget))
      run(async () => {
        if (reset.identity) {
          if (fields.password !== fields.repeatPassword) throw new Error('رمز جدید و تکرار آن یکسان نیستند.')
          await customerRequest('/auth/email-verification/reset/confirm', {
            method: 'POST', authenticated: false, body: { ...reset.identity, code: fields.code, password: fields.password },
          })
          setReset(null)
          setMode('login')
          setNotice('رمز عبور تغییر کرد. با رمز جدید وارد شوید.')
        } else {
          const identity = { mobile: fields.mobile.trim(), email: fields.email.trim() }
          await customerRequest('/auth/email-verification/reset/request', {
            method: 'POST', authenticated: false, body: identity,
          })
          setReset({ identity })
          setNotice('اگر شماره و ایمیل تأییدشده با حساب مطابقت داشته باشند، کد ارسال می‌شود.')
        }
      })
    }}>
      <h2>بازیابی رمز عبور</h2>
      {reset.identity ? <>
        <Input label="کد شش‌رقمی ایمیل" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required />
        <Input label="رمز جدید" name="password" type="password" autoComplete="new-password" minLength={4} maxLength={256} required />
        <Input label="تکرار رمز جدید" name="repeatPassword" type="password" autoComplete="new-password" minLength={4} maxLength={256} required />
      </> : <>
        <Input label="شماره موبایل حساب" name="mobile" type="tel" pattern="09[0-9]{9}" required />
        <Input label="ایمیل تأییدشده" name="email" type="email" required />
      </>}
      <Button type="submit" disabled={busy}>{reset.identity ? 'ثبت رمز جدید' : 'ارسال کد بازیابی'}</Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={() => { setReset(null); setNotice(''); setMode('login') }}>بازگشت به ورود</Button>
    </form> : <form key={mode} className="checkout-form customer-account-form card" onSubmit={submit}>
      <div className="customer-account-form__modes">
        <Button type="button" disabled={busy} variant="secondary" onClick={() => setMode('login')}>ورود</Button>
        <Button type="button" disabled={busy} variant="secondary" onClick={() => setMode('signup')}>ثبت‌نام</Button>
      </div>
      {mode === 'signup' && <>
        <Input label="نام کاربری" name="username" required />
        <Input label="شماره موبایل (الزامی)" name="mobile" type="tel" autoComplete="tel-national" required />
        <Input label="ایمیل (الزامی)" name="email" type="email" dir="ltr" autoComplete="email" maxLength={254} required />
        <p className="field__hint">بعد از ساخت حساب می‌توانید ایمیل را از بخش حساب مشتری تأیید کنید.</p>
      </>}
      {mode === 'login' && <Input label="شماره موبایل یا ایمیل" name="identifier" autoComplete="username" required />}
      {mode === 'code' ? <>
        <Input label="ایمیل" name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <Input label="کد ایمیل" name="code" inputMode="numeric" required />
      </> : <Input label="رمز عبور" name="password" type="password" minLength={mode === 'signup' ? 4 : 1} required />}
      <div className="customer-account-form__submit">
        <Button type="submit" size="lg" disabled={busy}>{mode === 'signup' ? 'ساخت حساب' : 'ورود'}</Button>
      </div>
      {mode === 'login' && <Button type="button" variant="ghost" disabled={busy} onClick={() => { setNotice(''); setReset({}) }}>
        رمز عبورم را فراموش کرده‌ام
      </Button>}
      {mode === 'login' && <Button type="button" variant="ghost" disabled={busy} onClick={(event) => {
        const identifier = new FormData(event.currentTarget.form).get('identifier').trim()
        run(async () => {
          if (!identifier.includes('@')) throw new Error('ایمیل حساب را وارد کنید.')
          await customerRequest('/auth/email-login', { method: 'POST', body: { email: identifier }, authenticated: false })
          setEmail(identifier)
          setMode('code')
          setNotice('در صورت فعال بودن ورود ایمیلی، کد ارسال می‌شود.')
        })
      }}>دریافت کد ورود ایمیلی</Button>}
    </form>}
  </Frame>
}

const orderLabels = { pending_confirmation: 'در انتظار تأیید مدیر', approved: 'تأیید شد', rejected: 'رد شد' }

function Receipt({ order }) {
  return <div className="checkout-summary card">
    <p>کد سفارش <bdi>{order.orderCode}</bdi></p>
    <p>{orderLabels[order.status] ?? order.status} · {formatPrice(order.totalAmountToman)}</p>
    {order.status === 'approved' && !order.paymentAvailable && <p>پرداخت آنلاین هنوز فعال نیست.</p>}
  </div>
}

export function StoreCheckoutPage() {
  const { hydrated, cartItems, clearCart } = useStore()
  const { customer, profileError } = useCustomer()
  const { busy, error, run } = useAction()
  const [order, setOrder] = useState(null)
  const attempt = useRef(null)
  const submit = (event) => {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    run(async () => {
      const items = cartItems.map(({ productId, quantity }) => ({ variantId: productId, quantity }))
      const fingerprint = JSON.stringify({ customer: customer.id, ...fields, items })
      const previous = attempt.current
      const requestId = previous?.fingerprint === fingerprint ? previous.requestId : crypto.randomUUID()
      attempt.current = { fingerprint, requestId }
      const result = await customerRequest('/checkout/orders', { method: 'POST', body: { ...fields, items, requestId } })
      setOrder(result)
      await clearCart()
      attempt.current = null
    })
  }
  return <Frame title="ثبت سفارش" error={error || profileError}>
    {order ? <><Receipt order={order} /><Button as={Link} to="/order-tracking">پیگیری سفارش</Button></>
      : !hydrated || customer === undefined ? <p>در حال بارگذاری…</p>
      : cartItems.length === 0 ? <Button as={Link} to="/products">رفتن به محصولات</Button>
      : !customer?.mobile ? <Button as={Link} to="/account?next=checkout&mode=signup">ورود یا ساخت حساب</Button>
      : <form className="checkout-form card" onSubmit={submit}>
        <Input label="نام گیرنده" name="customerName" defaultValue={customer.displayName} maxLength={160} required />
        <label>نشانی<textarea className="input" name="address" maxLength={1000} required /></label>
        <Button type="submit" disabled={busy}>تأیید و ثبت سفارش</Button>
      </form>}
  </Frame>
}

export function StoreTrackingPage() {
  const { customer, profileError } = useCustomer()
  const { busy, error, run } = useAction()
  const [order, setOrder] = useState(null)
  useEffect(() => {
    if (!customer?.mobile) return
    let active = true
    customerRequest('/checkout/orders/latest').then((value) => { if (active) setOrder(value) }).catch(() => {})
    return () => { active = false }
  }, [customer])
  return <Frame title="پیگیری سفارش" error={error || profileError}>
    {customer === undefined ? <p>در حال بررسی حساب…</p> : !customer?.mobile
      ? <Button as={Link} to="/account?next=tracking">ورود به حساب</Button>
      : <form className="checkout-form card" onSubmit={(event) => {
        event.preventDefault()
        const code = new FormData(event.currentTarget).get('orderCode').trim()
        setOrder(null)
        run(async () => setOrder(await customerRequest('/checkout/orders/' + encodeURIComponent(code))))
      }}>
        <Input label="کد سفارش" name="orderCode" required />
        <Button type="submit" disabled={busy}>بررسی وضعیت</Button>
      </form>}
    {order && <Receipt order={order} />}
  </Frame>
}
