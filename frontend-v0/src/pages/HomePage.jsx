import { useEffect, useState } from 'react'
import deliveryGif from '../assets/pinora-delivery.gif'
import deliveryPoster from '../assets/pinora-delivery.webp'
import { Link } from 'react-router-dom'
import { ArrowLeft, Send, Sparkles } from 'lucide-react'
import Button from '../components/common/Button'
import Field from '../components/common/Field'
import SectionHeading from '../components/common/SectionHeading'
import Mascot from '../components/common/Mascot'
import CategoryCard from '../components/product/CategoryCard'
import AssistantChat from '../components/assistant/AssistantChat'
import { useStore } from '../context/StoreContext'
import { customerRequest } from './CustomerPages'
import { toPersianDigits } from '../lib/format'

export default function HomePage() {
  const { contact, aboutParagraphs, siteContent, categories } = useStore()
  const contactEntries = Object.entries(contact).filter(([, value]) => value?.trim())
  const [reviews, setReviews] = useState([])
  const [showAllComments, setShowAllComments] = useState(false)
  const [reviewForm, setReviewForm] = useState({ name: '', comment: '' })
  const [reviewErrors, setReviewErrors] = useState({})
  const [reviewSuccess, setReviewSuccess] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)

  useEffect(() => {
    customerRequest('/site/reviews', { authenticated: false }).then(setReviews).catch(() => {})
  }, [])

  const submitReview = async (event) => {
    event.preventDefault()
    const nextErrors = {}
    if (reviewForm.name.trim().length < 2) nextErrors.name = 'لطفاً نام خود را وارد کنید.'
    if (reviewForm.comment.trim().length < 5) nextErrors.comment = 'لطفاً دیدگاه خود را بنویسید.'
    setReviewErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    if (reviewBusy) return
    setReviewBusy(true)
    setReviewSuccess('')
    try {
      await customerRequest('/site/reviews', { method: 'POST', body: reviewForm })
      setReviewForm({ name: '', comment: '' })
      setReviewSuccess('دیدگاه برای بررسی ثبت شد.')
    } catch (error) {
      setReviewErrors({ submit: error.status === 401 ? 'برای ثبت دیدگاه وارد حساب مشتری شوید.' : error.message })
    } finally {
      setReviewBusy(false)
    }
  }

  const allComments = reviews
  const visibleComments = showAllComments ? allComments : allComments.slice(0, 2)

  return (
    <div className="home-page">
      <section className="hero">
        <div className="container hero__inner">
          <div className="hero__content">
            {import.meta.env.VITE_SCROLL_CAT_PREVIEW !== '1' && <p className="hero__eyebrow">پینورا</p>}
            {import.meta.env.VITE_SCROLL_CAT_PREVIEW === '1' ? (
              <h1 className="hero__title hero__title--bilingual" aria-label="پینورا، PINORA">
                <span aria-hidden="true" lang="en" dir="ltr">PINORA</span>
                <span aria-hidden="true" lang="fa">پینورا</span>
              </h1>
            ) : <h1 className="hero__title">{siteContent.title || 'زیبایی امضای توست'}</h1>}
            {siteContent.announcement && <p role="status">{siteContent.announcement}</p>}
            <p className="hero__english latin" dir="ltr">
              Beauty is your signature
            </p>
            <p className="hero__description">
              {siteContent.subtitle || 'محصولات آرایشی را با آرامش و سلیقه کشف کنید.'}
            </p>
            <Button as={Link} to="/products" icon={ArrowLeft} size="lg">
              محصولات را ببینید
            </Button>
          </div>
          <div className="hero__visual">
            <Mascot context="hero" size="lg" eager className="hero__mascot" />
            <span className="hero__halo" aria-hidden="true" />
          </div>
        </div>
      </section>

      <section className="home-section container">
        <SectionHeading
          eyebrow="دسته‌بندی‌ها"
          title="انتخاب‌هایی برای امضای زیبایی شما"
          description="با محصولات پینورا آشنا شوید."
        />
        <div className="category-grid">
          {categories.map((category) => (
            <CategoryCard key={category.id} category={category} />
          ))}
        </div>
      </section>

      <DeliveryVideo />

      <section className="home-section home-section--petal">
        <div className="container">
          <SectionHeading
            eyebrow="همراه خرید شما"
            title="همیشه کسی هست که راهنمایی‌تان کند"
            description="دستیار کوچک پینورا آمادهٔ پاسخ به سؤال‌های شما دربارهٔ محصولات است."
          />
          <div className="assistant-section__grid">
            <AssistantChat />
            <div className="assistant-notes">
              <span className="assistant-notes__icon" aria-hidden="true">
                <Sparkles size={26} />
              </span>
              <h3>چطور کمک می‌کند؟</h3>
              <ul>
                <li>معرفی دسته‌بندی‌های موجود</li>
                <li>پیگیری سفارش‌های ثبت‌شده</li>
                <li>راهنمایی برای پیدا کردن جزئیات هر محصول</li>
              </ul>
              <p>این گفت‌وگو فقط بر اساس اطلاعات ثبت‌شدهٔ فروشگاه است.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="home-section container" id="about">
        <div className="about-grid">
          <div className="about-grid__visual">
            <Mascot context="about" size="md" />
          </div>
          <div className="about-grid__content">
            <SectionHeading
              eyebrow="دربارهٔ پینورا"
              title="زیبایی، امضای شماست"
            />
            {aboutParagraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
            <p className="about-grid__slogan">زیبایی امضای توست</p>
          </div>
        </div>
      </section>

      <section className="home-section home-section--petal">
        <div className="container">
          <SectionHeading
            eyebrow="دیدگاه‌ها"
            title="دیدگاه مشتریان پینورا"
          />
          <div className="testimonial-grid">
            {visibleComments.map((testimonial) => (
              <article key={testimonial.id} className="testimonial-card">
                <span className="testimonial-card__quote" aria-hidden="true">
                  “
                </span>
                <p>{testimonial.comment}</p>
                <h3>{testimonial.name}</h3>
              </article>
            ))}
          </div>
          {!showAllComments && allComments.length > 2 && (
            <div className="testimonial-actions">
              <Button type="button" variant="ghost" onClick={() => setShowAllComments(true)}>
                بیشتر
              </Button>
            </div>
          )}
          <form className="review-form" onSubmit={submitReview} noValidate>
            <h3>دیدگاه خود را ثبت کنید</h3>
            <p className="review-form__hint">
              اگر از پینورا خرید کرده‌اید، تجربهٔ خود را با ما به اشتراک بگذارید.
            </p>
            <div className="review-form__grid">
              <Field label="نام" htmlFor="review-name" error={reviewErrors.name} required>
                <input
                  id="review-name"
                  className="input"
                  type="text"
                  value={reviewForm.name}
                  onChange={(event) =>
                    setReviewForm((current) => ({ ...current, name: event.target.value }))
                  }
                />
              </Field>
              <Field label="دیدگاه" htmlFor="review-comment" error={reviewErrors.comment} required>
                <textarea
                  id="review-comment"
                  className="input"
                  rows={3}
                  value={reviewForm.comment}
                  onChange={(event) =>
                    setReviewForm((current) => ({ ...current, comment: event.target.value }))
                  }
                />
              </Field>
            </div>
            {reviewErrors.submit && <p className="form-error" role="alert">{reviewErrors.submit} <Link to="/account">حساب مشتری</Link></p>}
            <Button type="submit" icon={Send} disabled={reviewBusy}>
              ثبت دیدگاه
            </Button>
          </form>
          {reviewSuccess && (
            <p className="form-success review-form__success" role="status">
              {reviewSuccess}
            </p>
          )}
        </div>
      </section>

      <section className="home-section container" id="contact">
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
      </section>
    </div>
  )
}

function DeliveryVideo() {
  return (
    <section className="home-section container">
      <SectionHeading title="ارسال به سراسر ایران" />
      <div className="delivery-video">
        <picture>
          <source media="(prefers-reduced-motion: no-preference)" srcSet={deliveryGif} />
          <img src={deliveryPoster} width="960" height="540" loading="lazy" alt="گربهٔ پینورا بسته‌ای را حمل می‌کند. ارسال به سراسر ایران." />
        </picture>
      </div>
    </section>
  )
}

export const CONTACT_LABELS = {
  phone: 'شماره تماس',
  email: 'ایمیل',
  address: 'آدرس',
  instagram: 'اینستاگرام',
  telegram: 'تلگرام',
  notes: 'توضیحات تکمیلی',
}
