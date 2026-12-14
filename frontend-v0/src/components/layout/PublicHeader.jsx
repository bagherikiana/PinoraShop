import { useEffect, useState } from 'react'
import yaldaGif from '../../assets/yalda-demo.gif'
import yaldaStill from '../../assets/yalda-demo.webp'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Menu, ShoppingBag, UserRound, X } from 'lucide-react'
import ThemeToggle from '../common/ThemeToggle'
import logo from '../../../logo/logo.png'
import { useStore } from '../../context/StoreContext'
import { toPersianDigits } from '../../lib/format'

const LINKS = [
  { to: '/', label: 'خانه', end: true },
  { to: '/products', label: 'محصولات' },
  { to: '/order-tracking', label: 'پیگیری سفارش' },
  { to: '/account', label: 'حساب مشتری' },
  { to: '/about', label: 'دربارهٔ ما', end: true },
  { to: '/contact', label: 'تماس با ما', end: true },
]

export default function PublicHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const yaldaEnabled = (
    import.meta.env.VITE_YALDA_PROMOTION === '1' ||
    (import.meta.env.DEV && new URLSearchParams(location.search).get('preview') === 'yalda')
  )
  const yaldaPreview = location.pathname === '/' && yaldaEnabled
  const { cartCount } = useStore()

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  return (
    <>
    <header className="site-header">
      <div className="container site-header__inner">
        <Link to="/" className="brand" aria-label="پینورا — صفحهٔ اصلی">
          <img src={logo} alt="" className="brand__logo" />
          <span className="brand-wordmark">
            {import.meta.env.VITE_SCROLL_CAT_PREVIEW === '1' ? (
              <span className="brand-wordmark__languages" aria-hidden="true">
                <span lang="fa">پینورا</span><span lang="en" dir="ltr">PINORA</span>
              </span>
            ) : 'پینورا'}
          </span>
        </Link>

        <nav className={`site-nav${menuOpen ? ' is-open' : ''}`} aria-label="ناوبری اصلی">
          {LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => `site-nav__link${isActive ? ' is-active' : ''}`}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="site-header__actions">
          <Link
            to="/cart"
            className="header-icon-button header-icon-button--cart"
            aria-label="سبد خرید"
          >
            <ShoppingBag size={20} aria-hidden="true" />
            {cartCount > 0 && (
              <span className="header-icon-button__badge">{toPersianDigits(cartCount)}</span>
            )}
          </Link>
          <NavLink to="/account" className="header-icon-button header-icon-button--account"
            aria-label="حساب مشتری" title="ورود به حساب مشتری">
            <UserRound size={20} aria-hidden="true" />
          </NavLink>
          <button
            type="button"
            className="header-icon-button site-header__menu-button"
            aria-label={menuOpen ? 'بستن منو' : 'باز کردن منو'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((value) => !value)}
          >
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
          <ThemeToggle className="header-icon-button--theme" />
        </div>
      </div>
    </header>
      {yaldaPreview && (
        <section className="container yalda-promotion" aria-label="پیشنهاد یلدای پینورا">
          <div className="yalda-promotion__decor" aria-hidden="true">
            <span className="yalda-promotion__fruit" />
            <span className="yalda-promotion__fruit" />
            <span className="yalda-promotion__fruit" />
            <img src={logo} alt="" />
          </div>
          <div className="yalda-promotion__copy">
            <p>ویژهٔ شب یلدا</p>
            <h2>یلدا با پینورا</h2>
            <p className="yalda-promotion__offer">تا <strong>۲۰٪</strong> تخفیف یلدایی</p>
            <p>روی محصولات منتخب پینورا</p>
            <p className="yalda-promotion__deadline">مهلت تخفیف تا پایان ۴ دی</p>
            <Link to="/products" className="yalda-promotion__link">مشاهدهٔ محصولات <span aria-hidden="true">←</span></Link>
            {!import.meta.env.VITE_YALDA_PROMOTION && <small>پیش‌نمایش · تخفیف نمونه</small>}
          </div>
          <picture className="yalda-promotion__media">
            <source media="(prefers-reduced-motion: reduce)" srcSet={yaldaStill} />
            <img src={yaldaGif} alt="" width="240" height="240" />
          </picture>
        </section>
      )}
    </>
  )
}
