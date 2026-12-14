import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, MessageSquare } from 'lucide-react'
import Button from '../components/common/Button'
import { toPersianDigits } from '../lib/format'
import { customerRequest } from './CustomerPages'

export default function SupportTicketsPage({ admin = false }) {
  const [tickets, setTickets] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loginRequired, setLoginRequired] = useState(false)
  const [waitingOnly, setWaitingOnly] = useState(false)

  async function load() {
    try {
      if (admin) {
        const response = await fetch('/admin/api/support/tickets', { cache: 'no-store' })
        if (!response.ok) throw Object.assign(new Error(), { status: response.status })
        setTickets(await response.json())
      } else {
        setTickets(await customerRequest('/shop/support/tickets'))
      }
      setError('')
      setLoginRequired(false)
    } catch (failure) {
      setLoginRequired(failure.status === 401)
      setError(failure.status === 401 ? 'ابتدا وارد حساب شوید.' : 'درخواست‌های پشتیبانی دریافت نشدند.')
    }
  }

  useEffect(() => { load() }, [admin])

  async function submit(event, id) {
    event.preventDefault()
    if (busy) return
    const reply = new FormData(event.currentTarget).get('reply').trim()
    if (!reply) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/admin/api/support/tickets/' + id, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Action': 'support' },
        body: JSON.stringify({ reply }),
      })
      if (response.status === 409) {
        await load()
        setError('مدیر دیگری پیش‌تر پاسخ را ثبت کرده است.')
      } else if (response.ok) {
        await load()
      } else {
        setError('ثبت پاسخ انجام نشد.')
      }
    } catch { setError('ارتباط با سرور برقرار نشد.') }
    finally { setBusy(false) }
  }

  async function customerFollowup(event, id) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const message = new FormData(form).get('message').trim()
    if (!message) return
    setBusy(true)
    try {
      await customerRequest(`/shop/support/tickets/${id}/messages`, { method: 'POST', body: { message } })
      form.reset()
      await load()
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  async function close(id) {
    if (busy || !window.confirm('گفت‌وگو بسته شود؟')) return
    setBusy(true)
    try {
      if (admin) {
        const response = await fetch(`/admin/api/support/tickets/${id}/close`, { method: 'POST', headers: { 'X-Admin-Action': 'support' } })
        if (!response.ok) throw new Error()
      } else {
        await customerRequest(`/shop/support/tickets/${id}/close`, { method: 'POST' })
      }
      await load()
    } catch { setError('بستن گفت‌وگو انجام نشد.') }
    finally { setBusy(false) }
  }

  const conversations = new Map()
  for (const ticket of tickets ?? []) {
    const root = ticket.parent_id ?? ticket.id
    if (!conversations.has(root)) conversations.set(root, [])
    conversations.get(root).push(ticket)
  }
  const allConversations = [...conversations].map(([id, turns]) => {
      turns.sort((a, b) => a.id - b.id)
      const last = turns.at(-1)
      return { id, turns, last, waiting: !last.closed_at && turns.some((turn) => !turn.answered_at) }
  })
  const senderGroups = new Map()
  if (admin) {
    allConversations.sort((a, b) => Number(b.waiting) - Number(a.waiting) || b.last.id - a.last.id)
    for (const conversation of allConversations) {
      if (waitingOnly && !conversation.waiting) continue
      const { id, last } = conversation
      const key = last.sender_id == null ? `guest-${id}` : `customer-${last.sender_id}`
      if (!senderGroups.has(key)) senderGroups.set(key, [])
      senderGroups.get(key).push(conversation)
    }
  }

  function renderConversation({ id, turns, last, waiting }) {
    return <article key={id} className="card checkout-form support-conversation">
      <header className="support-conversation__header">
        <h2>گفت‌وگو {toPersianDigits(id)}</h2>
        {admin && <span>{last.closed_at ? 'بسته‌شده' : waiting ? 'در انتظار پاسخ' : 'پاسخ‌داده‌شده'}</span>}
      </header>
      {turns.map((ticket) => <div key={ticket.id}>
      <p style={{ whiteSpace: 'pre-wrap' }}>{ticket.question}</p>
      {ticket.answered_at ? <>
        <div className="support-conversation__header">
          <strong>پاسخ {ticket.answered_by ? <bdi>{ticket.answered_by}</bdi> : 'مدیر'}</strong>
          {admin && <span>{ticket.answered_channel === 'telegram' ? 'ربات تلگرام'
            : ticket.answered_channel === 'admin_panel' ? 'پنل مدیریت' : 'مسیر پاسخ ثبت نشده'}</span>}
        </div>
        <p style={{ whiteSpace: 'pre-wrap' }}>{ticket.reply}</p>
      </> : admin && !last.closed_at ? <form className="checkout-form" onSubmit={(event) => submit(event, ticket.id)}>
        <label>پاسخ مدیر<textarea name="reply" className="input" rows={4} maxLength={3000} required /></label>
        <Button type="submit" disabled={busy}>ارسال پاسخ</Button>
      </form> : !last.closed_at && <p>در انتظار پاسخ مدیر</p>}
      </div>)}
      {!admin && !last.closed_at && last.answered_at && <form className="checkout-form" onSubmit={(event) => customerFollowup(event, id)}>
        <label>ادامهٔ گفت‌وگو<textarea name="message" className="input" rows={3} maxLength={1000} required /></label>
        <Button type="submit" disabled={busy}>ارسال پیام</Button>
      </form>}
      {last.closed_at ? <p>گفت‌وگو بسته شده است.</p>
        : <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => close(id)}>بستن گفت‌وگو</Button>}
    </article>
  }

  return <section className={admin ? 'admin-page' : 'page container'} dir="rtl">
    <header className={admin ? 'admin-page__header' : 'page__header'}>
      <h1>پشتیبانی</h1>
      {admin && <div className="admin-form__actions">
        <label><input type="checkbox" checked={waitingOnly} onChange={(event) => setWaitingOnly(event.target.checked)} /> فقط در انتظار پاسخ</label>
        <Button size="sm" variant="secondary" disabled={busy} onClick={load}>به‌روزرسانی</Button>
      </div>}
    </header>
    {!admin && <Button size="sm" variant="secondary" disabled={busy} onClick={load}>به‌روزرسانی</Button>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {loginRequired && <Button as={Link} to={admin ? '/admin' : '/account'}>ورود به حساب</Button>}
    {tickets?.length === 0 && <p>درخواستی ثبت نشده است.</p>}
    {!tickets && !error && <p role="status">در حال دریافت گفت‌وگوها…</p>}
    {admin && Boolean(tickets?.length) && senderGroups.size === 0 && <p>گفت‌وگویی در انتظار پاسخ نیست.</p>}
    {admin ? [...senderGroups].map(([key, group]) => {
      const { id, last } = group[0]
      const waiting = group.filter((conversation) => conversation.waiting).length
      return <details key={key} className="admin-panel support-sender">
        <summary>
          <MessageSquare size={18} aria-hidden="true" />
          <strong><bdi>{last.sender_id == null ? `مهمان · گفت‌وگو ${toPersianDigits(id)}` : last.username}</bdi></strong>
          <span>{toPersianDigits(group.length)} گفت‌وگو</span>
          {waiting > 0 && <span className="support-sender__waiting">{toPersianDigits(waiting)} در انتظار پاسخ</span>}
          <ChevronDown size={18} aria-hidden="true" />
        </summary>
        {group.map(renderConversation)}
      </details>
    }) : allConversations.map(renderConversation)}
  </section>
}
