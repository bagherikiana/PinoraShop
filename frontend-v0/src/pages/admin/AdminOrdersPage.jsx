import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, Truck } from 'lucide-react'
import Button from '../../components/common/Button'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import EmptyState from '../../components/common/EmptyState'
import { useStore } from '../../context/StoreContext'
import { formatDate, formatPrice, toPersianDigits } from '../../lib/format'

export default function AdminOrdersPage() {
  const { orders, updateOrderStatus, markOrderShipped, orderPage, loadOrders } = useStore()
  const [expanded, setExpanded] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shipmentTarget, setShipmentTarget] = useState(null)
  const shipping = orderPage.shipping ?? 'all'

  const run = async (operation) => {
    if (busy) return
    setBusy(true)
    setError('')
    try { await operation() }
    catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <div>
          <p className="page__eyebrow">مدیریت</p>
          <h1>سفارش‌ها</h1>
        </div>
        <div className="admin-form__actions">
          <Button as={Link} to="/admin/orders/report" variant="secondary">گزارش سفارش‌ها</Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => run(() => loadOrders(orderPage.offset, shipping))}>
            به‌روزرسانی
          </Button>
        </div>
      </header>
      <div className="admin-reviews__filters" role="group" aria-label="فیلتر ارسال سفارش">
        {Object.entries(shippingLabels).map(([key, label]) => (
          <button key={key} type="button" className={`chip${key === shipping ? ' is-active' : ''}`}
            aria-pressed={key === shipping} disabled={busy} onClick={() => run(() => loadOrders(0, key))}>{label}</button>
        ))}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      {orders.length === 0 ? (
        <EmptyState
          title={shipping === 'all' ? 'سفارشی وجود ندارد' : 'سفارشی با این وضعیت ارسال وجود ندارد'}
          compact
        />
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>نام</th>
                <th>تاریخ</th>
                <th>مبلغ</th>
                <th>وضعیت</th>
                <th>جزئیات</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <FragmentOrder
                  key={order.orderCode}
                  order={order}
                  expanded={expanded === order.orderCode}
                  onToggle={() =>
                    setExpanded((current) =>
                      current === order.orderCode ? null : order.orderCode,
                    )
                  }
                  busy={busy}
                  onStatusChange={(decision) => run(() => updateOrderStatus(order.orderCode, decision))}
                  onShip={() => setShipmentTarget(order.orderCode)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="admin-form__actions">
        <Button disabled={busy || !orderPage.offset} onClick={() => run(() => loadOrders(orderPage.offset - orderPage.limit, shipping))}>صفحهٔ قبل</Button>
        <Button disabled={busy || orderPage.offset + orderPage.limit >= orderPage.total} onClick={() => run(() => loadOrders(orderPage.offset + orderPage.limit, shipping))}>صفحهٔ بعد</Button>
      </div>
      <ConfirmDialog open={Boolean(shipmentTarget)} title="ثبت ارسال سفارش"
        description={`سفارش ${shipmentTarget ?? ''} به‌عنوان ارسال‌شده ثبت شود؟`}
        confirmLabel="ثبت ارسال" onCancel={() => { if (!busy) setShipmentTarget(null) }}
        onConfirm={() => run(async () => {
          try { await markOrderShipped(shipmentTarget) }
          finally { setShipmentTarget(null) }
        })} />
    </div>
  )
}

const labels = { pending_confirmation: 'در انتظار تأیید', approved: 'تأییدشده', rejected: 'ردشده' }
const shippingLabels = { all: 'همهٔ سفارش‌ها', awaiting: 'تأییدشده و ارسال‌نشده', shipped: 'ارسال‌شده' }

function FragmentOrder({ order, expanded, onToggle, onStatusChange, onShip, busy }) {
  return (
    <>
      <tr>
        <td>{order.customer.name}</td>
        <td>{formatDate(order.createdAt)}</td>
        <td>{order.total === null ? 'قیمت ثبت نشده است' : formatPrice(order.total)}</td>
        <td>
          <span>{order.shippedAt ? 'ارسال‌شده' : labels[order.status] ?? order.status}</span>
          {order.status === 'approved' && !order.shippedAt && <div className="admin-form__actions">
            <Button size="sm" variant="secondary" icon={Truck} disabled={busy} onClick={onShip}>ثبت ارسال</Button>
          </div>}
          {order.status === 'pending_confirmation' && (
            <div className="admin-form__actions">
              <Button size="sm" disabled={busy} onClick={() => onStatusChange('approve')}>تأیید</Button>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => onStatusChange('reject')}>رد</Button>
            </div>
          )}
        </td>
        <td>
          <button
            type="button"
            className="icon-button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label="نمایش جزئیات سفارش"
          >
            <ChevronDown size={18} aria-hidden="true" />
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="admin-table__details-row">
          <td colSpan={5}>
            <div className="order-details">
              <div>
                <h3>اطلاعات مشتری</h3>
                <p>شماره تماس: {toPersianDigits(order.customer.phone)}</p>
                <p className="latin" dir="ltr">ایمیل: {order.customer.email}</p>
              </div>
              <div>
                <h3>کالاها</h3>
                <ul>
                  {order.items.map((item) => (
                    <li key={item.variantId}>
                      {item.name} — {toPersianDigits(item.quantity)} عدد
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3>وضعیت سفارش</h3>
                <p>{order.orderCode}</p>
                <p>{labels[order.status] ?? order.status}</p>
                {order.decidedByAdmin && <p>مدیر {order.decidedByAdmin}</p>}
                {order.shippedAt && <p>ارسال‌شده در {formatDate(order.shippedAt)}، ثبت توسط {order.shippedByAdmin}</p>}
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={onToggle}>
              بستن جزئیات
            </Button>
          </td>
        </tr>
      )}
    </>
  )
}
