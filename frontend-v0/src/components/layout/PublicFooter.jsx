import { Link } from 'react-router-dom'
import { AtSign, Mail, MapPin, Phone, Send } from 'lucide-react'
import logo from '../../../logo/logo.png'
import { useStore } from '../../context/StoreContext'
import { toPersianDigits } from '../../lib/format'
import Mascot from '../common/Mascot'

const CONTACT_ICONS = {
  phone: Phone,
  email: Mail,
  address: MapPin,
  instagram: AtSign,
  telegram: Send,
  notes: null,
}

export default function PublicFooter() {
  const { contact } = useStore()
  const contactEntries = Object.entries(contact).filter(([, value]) => value?.trim())

  return (
    <footer className="site-footer">
      <div className="container site-footer__inner">
        <div className="site-footer__brand">
          <div className="site-footer__wordmark">
            <img src={logo} alt="لوگوی پینورا" className="site-footer__logo" />
            <span className="latin" dir="ltr">PINORA</span>
          </div>
          <p>زیبایی امضای توست</p>
          <p className="site-footer__english latin" dir="ltr">
            Beauty is your signature
          </p>
        </div>

        <nav className="site-footer__nav" aria-label="ناوبری پاورقی">
          <h3>دسترسی سریع</h3>
          <Link to="/">خانه</Link>
          <Link to="/products">محصولات</Link>
          <Link to="/cart">سبد خرید</Link>
          <Link to="/order-tracking">پیگیری سفارش</Link>
        </nav>

        <div className="site-footer__contact">
          <h3>تماس با ما</h3>
          {contactEntries.length > 0 && (
            <ul>
              {contactEntries.map(([key, value]) => {
                const Icon = CONTACT_ICONS[key]
                return (
                  <li key={key}>
                    {Icon && <Icon size={16} aria-hidden="true" />}
                    <span className={key === 'email' ? 'latin' : ''} dir={key === 'email' ? 'ltr' : undefined}>
                      {key === 'phone' ? toPersianDigits(value) : value}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <Mascot context="footer" size="sm" className="site-footer__mascot" />
      </div>
      <div className="container site-footer__bottom">
        <p>© پینورا — زیبایی امضای توست</p>
      </div>
    </footer>
  )
}
