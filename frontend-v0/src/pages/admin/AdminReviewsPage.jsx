import { useEffect, useState } from 'react'
import { Check, MessageSquare, Trash2, X } from 'lucide-react'
import Button from '../../components/common/Button'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import EmptyState from '../../components/common/EmptyState'
import { useStore } from '../../context/StoreContext'
import { toPersianDigits } from '../../lib/format'

const statuses = { pending: 'در انتظار بررسی', approved: 'منتشرشده', rejected: 'ردشده' }
const pageSize = 50

export default function AdminReviewsPage() {
  const { logout } = useStore()
  const [reviews, setReviews] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('pending')
  const [offset, setOffset] = useState(0)
  const [revision, setRevision] = useState(0)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    setReviews(null)
    setError('')
    fetch(`/admin/api/reviews?status=${status}&offset=${offset}`, { cache: 'no-store' }).then(async (response) => {
      if (!active) return
      if ([401, 403].includes(response.status)) return logout()
      if (!response.ok) throw new Error()
      const rows = await response.json()
      if (active) setReviews(rows)
    }).catch(() => { if (active) setError('دیدگاه‌ها دریافت نشدند.') })
    return () => { active = false }
  }, [logout, status, offset, revision])

  async function moderate(id, decision) {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const response = await fetch('/admin/api/reviews/' + id, {
        method: decision ? 'PUT' : 'DELETE',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Action': 'review' },
        body: decision ? JSON.stringify({ status: decision }) : undefined,
      })
      if ([401, 403].includes(response.status)) return await logout()
      if (!response.ok && response.status !== 409) throw new Error()
      if (response.status === 409) setMessage('این دیدگاه قبلاً بررسی شده است.')
      else setMessage(decision ? `دیدگاه ${statuses[decision]} است.` : 'دیدگاه حذف شد.')
      if (reviews.length === 1 && offset) setOffset(offset - pageSize)
      else setRevision((value) => value + 1)
    } catch { setError(decision ? 'ثبت تصمیم انجام نشد.' : 'حذف دیدگاه انجام نشد.') }
    finally { setBusy(false); setDeleteTarget(null) }
  }

  return <section className="admin-page" dir="rtl">
    <header className="admin-page__header"><h1>دیدگاه‌ها</h1></header>
    <div className="admin-reviews__filters" role="group" aria-label="فیلتر وضعیت دیدگاه">
      {Object.entries(statuses).map(([value, label]) => (
        <button key={value} type="button" className={`chip${status === value ? ' is-active' : ''}`}
          disabled={busy} aria-pressed={status === value} onClick={() => {
            setStatus(value)
            setOffset(0)
            setMessage('')
          }}>
          {label}
        </button>
      ))}
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p className="form-success" role="status">{message}</p>}
    {!reviews && !error && <p role="status">در حال دریافت دیدگاه‌ها…</p>}
    {!reviews && error && <Button variant="secondary" onClick={() => setRevision((value) => value + 1)}>تلاش دوباره</Button>}
    {reviews?.length === 0 && <EmptyState compact title={offset ? 'دیدگاه دیگری وجود ندارد' : 'دیدگاهی با این وضعیت وجود ندارد'} />}
    {reviews?.map(({ id, name, comment }) => (
      <article className="admin-panel admin-review" key={id}>
        <header className="admin-review__header">
          <h2><MessageSquare size={18} aria-hidden="true" /><bdi>{name}</bdi></h2>
          <span className="admin-review__status" data-status={status}>{statuses[status]}</span>
        </header>
        <p className="admin-review__comment" dir="auto">{comment}</p>
        <div className="admin-review__actions">
          {status === 'pending' && <div>
            <Button disabled={busy} icon={Check} onClick={() => moderate(id, 'approved')}>انتشار</Button>
            <Button disabled={busy} icon={X} variant="secondary" onClick={() => moderate(id, 'rejected')}>رد دیدگاه</Button>
          </div>}
          <Button disabled={busy} icon={Trash2} variant="ghost" className="admin-review__delete"
            onClick={() => setDeleteTarget({ id, name })}>حذف دیدگاه</Button>
        </div>
      </article>
    ))}
    {(offset > 0 || reviews?.length === pageSize) && <div className="admin-form__actions">
      <Button variant="secondary" disabled={busy || !reviews || offset === 0} onClick={() => setOffset(offset - pageSize)}>صفحهٔ قبل</Button>
      <span>صفحهٔ {toPersianDigits(offset / pageSize + 1)}</span>
      <Button variant="secondary" disabled={busy || reviews?.length !== pageSize} onClick={() => setOffset(offset + pageSize)}>صفحهٔ بعد</Button>
    </div>}
    <ConfirmDialog open={Boolean(deleteTarget)} title="حذف دیدگاه"
      description={`دیدگاه «${deleteTarget?.name ?? ''}» برای همیشه حذف شود؟`}
      confirmLabel="حذف دیدگاه"
      onCancel={() => { if (!busy) setDeleteTarget(null) }}
      onConfirm={() => { if (deleteTarget) moderate(deleteTarget.id) }} />
  </section>
}
