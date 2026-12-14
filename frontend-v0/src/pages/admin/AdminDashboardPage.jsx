import { Link } from 'react-router-dom'
import { ClipboardList, FileText, Package, Phone } from 'lucide-react'
import Button from '../../components/common/Button'
import EmptyState from '../../components/common/EmptyState'
import { useStore } from '../../context/StoreContext'
import { formatNumber, formatPrice } from '../../lib/format'

export default function AdminDashboardPage() {
  const { products, orders, orderPage } = useStore()
  const approved = orders.filter((order) => order.status === 'approved')
  const totalSales = approved.reduce((total, order) => total + order.total, 0)

  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <div>
          <p className="page__eyebrow">نمای کلی</p>
          <h1>داشبورد</h1>
        </div>
      </header>

      <div className="stat-grid">
        <Link className="stat-card" to="/admin/orders">
          <span className="stat-card__icon" aria-hidden="true"><ClipboardList size={22} /></span>
          <p>تعداد سفارش‌ها</p>
          <strong>{formatNumber(orderPage.total)}</strong>
        </Link>
        <Link className="stat-card" to="/admin/products">
          <span className="stat-card__icon" aria-hidden="true"><Package size={22} /></span>
          <p>تعداد گزینه‌های کاتالوگ</p>
          <strong>{formatNumber(products.length)}</strong>
        </Link>
        <Link className="stat-card" to="/admin/orders">
          <span className="stat-card__icon" aria-hidden="true"><ClipboardList size={22} /></span>
          <p>مبلغ سفارش‌های تأییدشدهٔ این صفحه</p>
          <strong>{formatPrice(totalSales)}</strong>
        </Link>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          title="هنوز سفارشی ثبت نشده است"
          description="پس از ثبت سفارش، سفارش در اینجا دیده می‌شود."
          compact
        />
      ) : (
        <div className="admin-panel">
          <h2>آخرین سفارش‌ها</h2>
          <ul className="recent-orders">
            {orders.slice(0, 5).map((order) => (
              <li key={order.orderCode}>
                <span>{order.customer.name}</span>
                <span>{order.total === null ? 'قیمت ثبت نشده است' : formatPrice(order.total)}</span>
              </li>
            ))}
          </ul>
          <Button as={Link} to="/admin/orders" variant="secondary" size="sm">
            مشاهدهٔ همهٔ سفارش‌ها
          </Button>
        </div>
      )}

      <div className="admin-shortcuts">
        <Button as={Link} to="/admin/products" variant="secondary" icon={Package}>
          مدیریت محصولات
        </Button>
        <Button as={Link} to="/admin/orders" variant="secondary" icon={ClipboardList}>
          سفارش‌ها
        </Button>
        <Button as={Link} to="/admin/contact" variant="secondary" icon={Phone}>
          اطلاعات تماس
        </Button>
        <Button as={Link} to="/admin/about" variant="secondary" icon={FileText}>
          دربارهٔ ما
        </Button>
      </div>
    </div>
  )
}
