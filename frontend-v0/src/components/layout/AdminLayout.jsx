import { Outlet } from 'react-router-dom'
import logo from '../../../logo/logo.png'
import ThemeToggle from '../common/ThemeToggle'
import AdminSidebar from './AdminSidebar'

export default function AdminLayout() {
  return (
    <div className="admin-shell">
      <AdminSidebar />
      <div className="admin-main">
        <div className="admin-topbar">
          <h1 className="admin-topbar__brand">
            <img className="brand__logo" src={logo} alt="" />
            <span>پنل مدیریت پینورا</span>
          </h1>
          <ThemeToggle />
        </div>
        <div className="admin-content">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
