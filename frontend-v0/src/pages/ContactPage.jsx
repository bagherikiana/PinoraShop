import Mascot from '../components/common/Mascot'
import SectionHeading from '../components/common/SectionHeading'
import { useStore } from '../context/StoreContext'
import { toPersianDigits } from '../lib/format'
import { CONTACT_LABELS } from './HomePage'

export default function ContactPage() {
  const { contact } = useStore()
  const contactEntries = Object.entries(contact).filter(([, value]) => value?.trim())

  return (
    <div className="page container">
      <div className="contact-section">
        <SectionHeading eyebrow="تماس با ما" title="دوست داریم بشنویم" />
        <div className="contact-body">
          <Mascot context="contact" size="sm" className="contact-mascot" />
          {contactEntries.length > 0 && (
            <ul className="contact-list">
              {contactEntries.map(([key, value]) => (
                <li key={key}>
                  <strong>{CONTACT_LABELS[key] ?? key}</strong>
                  <span className={key === 'email' ? 'latin' : ''} dir={key === 'email' ? 'ltr' : undefined}>
                    {key === 'phone' ? toPersianDigits(value) : value}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
