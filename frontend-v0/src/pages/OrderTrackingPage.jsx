import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import Button from '../components/common/Button'
import Mascot from '../components/common/Mascot'
import { ORDER_STATUSES } from '../data/orderStatuses'

function Timeline({ currentIndex }) {
  return (
    <ol className="timeline">
      {ORDER_STATUSES.map((status, index) => (
        <li
          key={status.id}
          className={`timeline__item${index <= currentIndex ? ' is-done' : ''}`}
        >
          <span className="timeline__marker" aria-hidden="true" />
          <div>
            <strong>{status.label}</strong>
            {status.description && <p>{status.description}</p>}
          </div>
        </li>
      ))}
    </ol>
  )
}

export default function OrderTrackingPage() {
  const [input, setInput] = useState('')
  const [checked, setChecked] = useState(false)

  const handleSubmit = (event) => {
    event.preventDefault()
    if (input.trim()) setChecked(true)
  }

  return (
    <div className="page container tracking-page">
      <header className="page__header">
        <h1>پیگیری سفارش</h1>
      </header>

      <form className="tracking-form" onSubmit={handleSubmit}>
        <label className="sr-only" htmlFor="tracking-code">
          کد پیگیری
        </label>
        <input
          id="tracking-code"
          className="input"
          dir="rtl"
          type="text"
          value={input}
          placeholder="کد پیگیری"
          onChange={(event) => setInput(event.target.value)}
        />
        <Button type="submit" icon={Search} disabled={!input.trim()}>
          بررسی کد
        </Button>
      </form>

      {checked ? (
        <section className="tracking-missing">
          <Mascot context="empty" size="md" />
          <h2>کدی با این مشخصات یافت نشد</h2>
          <p>کد صادرشده توسط سامانهٔ ارسال را وارد کنید.</p>
          <div className="tracking-status-box">
            <h3>وضعیت</h3>
            <Timeline currentIndex={-1} />
          </div>
          <Button as={Link} to="/products" variant="secondary" size="sm">
            بازگشت به محصولات
          </Button>
        </section>
      ) : (
        <section className="tracking-intro">
          <Mascot context="tracking" size="md" />
          <h2>کد پیگیری خود را وارد کنید</h2>
          <p>
            کد پیگیری توسط سامانهٔ ارسال صادر می‌شود و پس از تکمیل سفارش در دسترس
            خواهد بود.
          </p>
        </section>
      )}
    </div>
  )
}
