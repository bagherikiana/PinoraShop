import { useLayoutEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import PublicLayout from './components/layout/PublicLayout'
import HomePage from './pages/HomePage'
import ProductsPage from './pages/ProductsPage'
import ProductDetailsPage from './pages/ProductDetailsPage'
import CartPage from './pages/CartPage'
import AboutPage from './pages/AboutPage'
import ContactPage from './pages/ContactPage'
import NotFoundPage from './pages/NotFoundPage'
import AdminLayout from './components/layout/AdminLayout'
import AdminRouteGate from './components/layout/AdminRouteGate'
import AdminLoginPage from './pages/admin/AdminLoginPage'
import AdminDashboardPage from './pages/admin/AdminDashboardPage'
import AdminOrdersPage from './pages/admin/AdminOrdersPage'
import AdminProductsPage from './pages/admin/AdminProductsPage'
import AdminContactPage from './pages/admin/AdminContactPage'
import AdminAboutPage from './pages/admin/AdminAboutPage'
import AdminBackendSection, { ADMIN_SECTIONS } from './pages/admin/AdminBackendSection'
import { AccountPage, StoreCheckoutPage, StoreTrackingPage } from './pages/CustomerPages'
import AdminReviewsPage from './pages/admin/AdminReviewsPage'
import SupportTicketsPage from './pages/SupportTicketsPage'

export default function App() {
  const { pathname, hash } = useLocation()

  useLayoutEffect(() => {
    if (!hash) window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname, hash])

  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="products/:id" element={<ProductDetailsPage />} />
        <Route path="cart" element={<CartPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="account/support" element={<SupportTicketsPage />} />
        <Route path="checkout" element={<StoreCheckoutPage />} />
        <Route path="order-tracking" element={<StoreTrackingPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="contact" element={<ContactPage />} />
      </Route>

      <Route path="admin" element={<AdminLoginPage />} />
      <Route path="admin" element={<AdminRouteGate />}>
        <Route element={<AdminLayout />}>
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="orders" element={<AdminOrdersPage />} />
          <Route path="products" element={<AdminProductsPage />} />
          <Route path="contact" element={<AdminContactPage />} />
          <Route path="about" element={<AdminAboutPage />} />
          <Route path="reviews" element={<AdminReviewsPage />} />
          <Route path="support" element={<SupportTicketsPage admin />} />
          {ADMIN_SECTIONS.map(([path, endpoint, title]) => (
            <Route key={path} path={path} element={<AdminBackendSection key={path} endpoint={endpoint} title={title} />} />
          ))}
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
