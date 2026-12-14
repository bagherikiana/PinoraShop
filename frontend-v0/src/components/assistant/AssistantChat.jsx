import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, Send, Square } from 'lucide-react'
import Button from '../common/Button'
import Mascot from '../common/Mascot'
import { formatPrice } from '../../lib/format'
import { customerRequest } from '../../pages/CustomerPages'

const SERVICE_ERROR =
  'متأسفانه در حال حاضر امکان پاسخ‌گویی وجود ندارد. لطفاً کمی بعد دوباره تلاش کنید.'

const SUGGESTIONS = ['آخرین سفارش من چه وضعیتی دارد؟', 'سلام، ریمل می‌خوام']

function ReplyText({ text }) {
  const blocks = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const item = line.match(/^(?:[-*•]\s+|[\d۰-۹]+[.)]\s+)(.+)$/)
    if (item) {
      if (!blocks.length || !blocks.at(-1).items) blocks.push({ items: [] })
      blocks.at(-1).items.push(item[1].replace(/\*\*/g, ''))
    } else {
      blocks.push({ text: line.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '') })
    }
  }
  return blocks.map((block, index) => block.items
    ? <ul key={index}>{block.items.map((item, index) => <li key={index}>{item}</li>)}</ul>
    : <p key={index}>{block.text}</p>)
}

function SupportReply({ message }) {
  if (!message.product) return <ReplyText text={message.text} />
  const { name, variants } = message.product
  return <p className="assistant-catalog">
    <strong>{name}</strong>{', '}
    {variants.map(({ id, color, price, available }, index) => (
      <span key={id}>
        {index > 0 && ', '}
        {color && <><Link to={`/products/${encodeURIComponent(id)}`}>{color}</Link>{': '}</>}
        {formatPrice(price)}{available ? ' (موجود)' : ' (ناموجود)'}
      </span>
    ))}
  </p>
}

export default function AssistantChat({ compact = false }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(false)
  const [lastPrompt, setLastPrompt] = useState('')
  const requestRef = useRef(null)
  const scrollRef = useRef(null)
  const pendingTickets = messages.some((message) => message.ticketId && !message.answered)

  useEffect(() => {
    if (!pendingTickets) return
    let active = true
    const timer = window.setInterval(async () => {
      try {
        const tickets = await customerRequest('/shop/support/tickets')
        if (!active) return
        setMessages((current) => current.flatMap((message) => {
          if (!message.ticketId || message.answered) return [message]
          const match = tickets.find((ticket) => ticket.id === message.ticketId && ticket.answered_at)
          return match ? [{ ...message, answered: true }, {
            id: 'ticket-reply-' + match.id,
            role: 'assistant',
            text: `پاسخ ${match.answered_by}\n${match.reply}`,
          }] : [message]
        }))
      } catch { /* The account page remains available for checking ticket history. */ }
    }, 10000)
    return () => { active = false; clearInterval(timer) }
  }, [pendingTickets])

  useEffect(
    () => () => {
      if (requestRef.current) requestRef.current.abort()
    },
    [],
  )

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, pending])

  const pushAssistantMessage = (payload) => {
    const id = crypto.randomUUID()
    const replies = payload.products?.length
      ? payload.products.map((product, index) => ({ id: `${id}-${index}`, role: 'assistant', product }))
      : [{ id, role: 'assistant', ...payload }]
    setMessages((current) => [
      ...current,
      ...replies,
    ])
  }

  const sendMessage = async (rawText, isRetry = false) => {
    const text = String(rawText ?? '').trim()
    if (!text || requestRef.current) return

    setLastPrompt(text)
    if (!isRetry) setMessages((current) => [
      ...current,
      { id: `${Date.now()}-user`, role: 'user', text },
    ])
    setInput('')
    setPending(true)

    const controller = new AbortController()
    requestRef.current = controller
    try {
      const response = await fetch('/shop/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Store-Action': 'customer' },
        body: JSON.stringify({ message: text }),
        signal: controller.signal,
      })
      if (response.status === 429) {
        pushAssistantMessage({ text: 'لطفاً یک دقیقه صبر کنید و دوباره بپرسید.', error: true })
      } else {
        if (!response.ok) throw new Error()
        const result = await response.json()
        pushAssistantMessage({
          text: result.answer,
          products: result.products,
          links: result.links,
          ticketId: result.ticketId,
          needsAccount: result.needsAccount,
        })
      }
    } catch (error) {
      if (!controller.signal.aborted) pushAssistantMessage({ text: SERVICE_ERROR, error: true })
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null
        setPending(false)
      }
    }
  }

  const stopPending = () => {
    if (!requestRef.current) return
    requestRef.current.abort()
    requestRef.current = null
    setPending(false)
    pushAssistantMessage({ text: 'پاسخ متوقف شد. می‌توانید سؤال خود را دوباره بپرسید.' })
  }

  const retry = () => {
    setMessages((current) => current.slice(0, -1))
    if (lastPrompt) sendMessage(lastPrompt, true)
  }

  return (
    <section className={`assistant${compact ? ' assistant--compact' : ''}`} aria-label="دستیار خرید پینورا">
      <header className="assistant__header">
        <Mascot context="assistant" size="sm" className="assistant__mascot" />
        <div>
          <h2 className="assistant__title">از من بپرسید</h2>
          <p className="assistant__subtitle">کمک می‌کنم محصول مناسب را پیدا کنید.</p>
        </div>
      </header>


      <div className="assistant__messages" ref={scrollRef} aria-live="polite">
        {messages.length === 0 ? (
          <div className="assistant__intro">
            <p>
              سؤال خود را دربارهٔ محصولات پینورا بپرسید. من فقط از اطلاعات ثبت‌شدهٔ
              فروشگاه استفاده می‌کنم.
            </p>
            <div className="assistant__suggestions">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="chip"
                  onClick={() => sendMessage(suggestion)}
                  disabled={pending}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => (
            <div
              key={message.id}
              className={`assistant-message assistant-message--${message.role}${
                message.error ? ' assistant-message--error' : ''
              }${message.product ? ' assistant-message--product' : ''}`}
            >
              {message.role === 'assistant' ? <SupportReply message={message} /> : <p>{message.text}</p>}
              {message.links?.length > 0 && (
                <ul>
                  {message.links.map(({ path, label }) => (
                    <li key={path}><Link to={path}>{label}</Link></li>
                  ))}
                </ul>
              )}
              {message.ticketId && <Link to="/account/support">پیگیری پاسخ مدیر</Link>}
              {message.needsAccount && <Link to="/account">برای دریافت پاسخ وارد حساب شوید و سؤال را دوباره بفرستید.</Link>}
              {message.error && (
                <Button variant="secondary" size="sm" icon={RefreshCw} onClick={retry}>
                  تلاش دوباره
                </Button>
              )}
            </div>
          ))
        )}

        {pending && (
          <div className="assistant-message assistant-message--assistant" role="status">
            <span className="assistant__typing" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="sr-only">در حال تهیهٔ پاسخ…</span>
          </div>
        )}
      </div>

      <form
        className="assistant__composer"
        onSubmit={(event) => {
          event.preventDefault()
          sendMessage(input)
        }}
      >
        <label className="sr-only" htmlFor="assistant-input">
          نوشتن سؤال برای دستیار
        </label>
        <input
          id="assistant-input"
            maxLength={1000}
          className="input"
          type="text"
          value={input}
          placeholder="سؤال خود را بنویسید…"
          onChange={(event) => setInput(event.target.value)}
          disabled={pending}
          autoComplete="off"
        />
        {pending ? (
          <Button type="button" variant="secondary" size="icon" icon={Square} onClick={stopPending} aria-label="توقف پاسخ" />
        ) : (
          <Button type="submit" variant="primary" size="icon" icon={Send} aria-label="ارسال سؤال" disabled={!input.trim()} />
        )}
      </form>
    </section>
  )
}
