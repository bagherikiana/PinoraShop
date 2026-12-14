import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import Button from '../components/common/Button'
import EmptyState from '../components/common/EmptyState'
import Field from '../components/common/Field'
import Mascot from '../components/common/Mascot'
import { useStore } from '../context/StoreContext'
import { formatPrice, toPersianDigits } from '../lib/format'

const EMPTY_FORM = { name: '', phone: '', email: '' }

function validate(form) {
  const errors = {}

  if (form.name.trim().length < 2) {
    errors.name = 'لطفاً نام خود را وارد کنید.'
  }

  const digitCount = form.phone.replace(/[^0-9۰-۹]/g, '').length
  if (digitCount < 8 || digitCount > 15) {
    errors.phone = 'لطفاً شمارهٔ تماس معتبر وارد کنید.'
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = 'لطفاً ایمیل معتبر وارد کنید.'
  }

  return errors
}

export default function CheckoutPage() {
  const { cartItems, cartSubtotal, createOrder, hydrated } = useStore()
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [completedOrder, setCompletedOrder] = useState(null)

  if (!hydrated) return <div className="page container">در حال بارگذاری…</div>

  if (completedOrder) {
    return (
      <div className="page container checkout-success">
        <Mascot context="success" size="md" />
        <span className="checkout-success__icon" aria-hidden="true">
          <CheckCircle2 size={30} />
        </span>
        <h1>سفارش ثبت شد</h1>
        <p>
          سفارش شما ثبت شد و جزئیات آن ذخیره شد.
        </p>
        <div className="checkout-success__actions">
          <Button
            as={Link}
            to="/order-tracking"
            icon={ArrowLeft}
          >
            پیگیری سفارش
          </Button>
          <Button as={Link} to="/products" variant="secondary">
            ادامهٔ خرید
          </Button>
        </div>
      </div>
    )
  }

  if (cartItems.length === 0) {
    return (
      <div className="page container">
        <EmptyState
          mascot="emptyCart"
          title="سبد خریدی برای ثبت سفارش وجود ندارد"
          description="ابتدا محصولی را به سبد خرید اضافه کنید."
          action={
            <Button as={Link} to="/products" variant="primary" size="sm">
              رفتن به محصولات
            </Button>
          }
        />
      </div>
    )
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const nextErrors = validate(form)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    const order = createOrder(form)
    if (order) setCompletedOrder(order)
  }

  return (
    <div className="page container checkout-page">
      <header className="page__header">
        <p className="page__eyebrow">مرحلهٔ پایانی</p>
        <h1>ثبت سفارش</h1>
        <p className="page__lead">اطلاعات تماس خود را وارد کنید تا سفارش ثبت شود.</p>
      </header>

      <div className="checkout-layout">
        <form className="checkout-form card" onSubmit={handleSubmit} noValidate>
          <Field label="نام" htmlFor="checkout-name" error={errors.name} required>
            <input
              id="checkout-name"
              className="input"
              type="text"
              value={form.name}
              autoComplete="name"
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </Field>

          <Field label="شماره تماس" htmlFor="checkout-phone" error={errors.phone} required>
            <input
              id="checkout-phone"
              className="input"
              type="tel"
              value={form.phone}
              autoComplete="tel"
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </Field>

          <Field label="ایمیل" htmlFor="checkout-email" error={errors.email} required>
            <input
              id="checkout-email"
              className="input latin"
              dir="ltr"
              type="email"
              value={form.email}
              autoComplete="email"
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </Field>

          <Button type="submit" size="lg" icon={ArrowLeft}>
            تأیید و ثبت سفارش
          </Button>
        </form>

        <aside className="checkout-summary card">
          <h2>خلاصهٔ سفارش</h2>
          <ul>
            {cartItems.map((item) => (
              <li key={item.productId}>
                <span>{item.product.name}</span>
                <span>× {toPersianDigits(item.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="checkout-summary__total">
            <span>جمع</span>
            <strong>
              {cartSubtotal === null ? 'قیمت ثبت نشده است' : formatPrice(cartSubtotal)}
            </strong>
          </div>
          <Button as={Link} to="/cart" variant="ghost" size="sm">
            بازگشت به سبد خرید
          </Button>
        </aside>
      </div>
    </div>
  )
}
