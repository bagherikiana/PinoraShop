import { useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ClipboardList, FileText, LayoutDashboard, LogOut, Menu, Package, Phone } from 'lucide-react'
import logo from '../../../logo/logo.png'
import { useStore } from '../../context/StoreContext'
import { ADMIN_SECTIONS } from '../../pages/admin/AdminBackendSection'

const LINKS = [
  { to: '/admin/dashboard', label: 'داشبورد', icon: LayoutDashboard },
  { to: '/admin/orders', label: 'سفارش‌ها', icon: ClipboardList },
  { to: '/admin/products', label: 'مدیریت محصولات', icon: Package },
  { to: '/admin/support', label: 'پشتیبانی', icon: FileText },
  { to: '/admin/reviews', label: 'دیدگاه‌ها', icon: FileText },
  { to: '/admin/contact', label: 'اطلاعات تماس', icon: Phone },
  { to: '/admin/about', label: 'دربارهٔ ما', icon: FileText },
]
const NAV_ITEMS = [...LINKS, ...ADMIN_SECTIONS.filter(([path]) => path !== 'orders/report')
  .map(([path, , label]) => ({ to: `/admin/${path}`, label, icon: FileText }))]

export default function AdminSidebar() {
  const { logout } = useStore()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const currentLabel = NAV_ITEMS.find(({ to }) => pathname === to || pathname.startsWith(to + '/'))?.label ?? 'منو'

  const handleLogout = () => {
    logout()
    navigate('/admin', { replace: true })
  }

  return (
    <aside className="admin-sidebar">
      <div className="admin-sidebar__brand">
        <img className="admin-sidebar__mark" src={logo} alt="" width={42} height={42} />
        <strong>پینورا</strong>
      </div>
      <button type="button" className="admin-sidebar__menu" aria-controls="admin-navigation" aria-label={`منو، ${currentLabel}`}
        aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
        <Menu size={20} aria-hidden="true" />
        <strong>{currentLabel}</strong>
      </button>
      <nav id="admin-navigation" className="admin-sidebar__nav" data-open={menuOpen} aria-label="ناوبری پنل مدیریت">
        {NAV_ITEMS.map(({ to, label, icon }) => (
          <NavLinkItem key={to} to={to} label={label} icon={icon} onClick={() => setMenuOpen(false)} />
        ))}
      </nav>
      <button type="button" className="admin-sidebar__logout" onClick={handleLogout}>
        <LogOut size={18} aria-hidden="true" />
        خروج
      </button>
    </aside>
  )
}

function NavLinkItem({ to, label, icon: Icon, onClick }) {
  return (
    <NavLink
      to={to}
      onClick={onClick}
      className={({ isActive }) => `admin-sidebar__link${isActive ? ' is-active' : ''}`}
    >
      <Icon size={18} aria-hidden="true" />
      {label}
    </NavLink>
  )
}
