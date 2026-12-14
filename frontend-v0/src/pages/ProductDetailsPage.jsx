import { Link, useParams } from 'react-router-dom'
import { useState } from 'react'
import { ArrowRight, Plus } from 'lucide-react'
import Button from '../components/common/Button'
import EmptyState from '../components/common/EmptyState'
import { LoadingBlock } from '../components/common/StateBlock'
import ProductGallery from '../components/product/ProductGallery'
import { useStore } from '../context/StoreContext'
import { formatPrice, toPersianDigits } from '../lib/format'

export default function ProductDetailsPage() {
  const { id } = useParams()
  const { products, hydrated, addToCart } = useStore()
  const product = products.find((item) => item.id === id)

  if (!hydrated) return <LoadingBlock label="در حال بارگذاری جزئیات محصول…" />

  if (!product) {
    return (
      <div className="page container">
        <EmptyState
          mascot="empty"
          title="محصول یافت نشد"
          description="این محصول در اطلاعات ثبت‌شدهٔ فروشگاه وجود ندارد."
          action={
            <Button as={Link} to="/products" variant="secondary" size="sm" icon={ArrowRight}>
              بازگشت به محصولات
            </Button>
          }
        />
      </div>
    )
  }

  const soldOut = product.stock === 0

  return (
    <div className="page container product-detail">
      <nav className="breadcrumbs" aria-label="مسیر دسترسی">
        <Link to="/products">محصولات</Link>
        <span aria-hidden="true">/</span>
        <span>{product.categoryLabel ?? 'دسته‌بندی ثبت نشده است'}</span>
      </nav>

      <div className="product-detail__grid">
        <ProductGallery product={product} />
        <div className="product-detail__info">
          <p className="product-detail__category">{product.categoryLabel ?? 'دسته‌بندی ثبت نشده است'}</p>
          <h1>{product.name}</h1>
          <p className={`product-detail__price${product.price === null ? ' is-muted' : ''}`}>
            {product.discount && <del style={{ marginInlineEnd: '0.5em' }}>{formatPrice(product.discount.originalPrice)}</del>}
            {formatPrice(product.price)}
          </p>
          <p className="product-detail__description">
            {product.description || 'توضیحاتی برای این محصول ثبت نشده است.'}
          </p>

          {product.stock !== null && (
            <p className={`product-detail__stock${soldOut ? ' is-sold-out' : ''}`}>
              {soldOut
                ? 'موجودی ثبت شده: ۰'
                : `موجودی ثبت شده: ${toPersianDigits(product.stock)} عدد`}
            </p>
          )}

          <Button
            icon={Plus}
            size="lg"
            disabled={soldOut}
            onClick={() => addToCart(product.id)}
          >
            {soldOut ? 'ناموجود' : 'افزودن به سبد خرید'}
          </Button>

          {product.specifications.length > 0 && (
            <section className="product-detail__section">
              <h2>مشخصات</h2>
              <dl>
                {product.specifications.map((spec, index) => (
                  <div key={`${spec.label}-${index}`}>
                    <dt>{spec.label}</dt>
                    <dd>{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {product.videos?.length > 0 && (
            <section className="product-detail__section">
              <h2>ویدیوهای محصول</h2>
              {product.videos.map((url, index) => (
                <ProductVideo key={url} url={url} poster={product.images[0]} index={index} />
              ))}
            </section>
          )}

          {product.usage && (
            <section className="product-detail__section">
              <h2>نحوهٔ استفاده</h2>
              <p>{product.usage}</p>
            </section>
          )}

          {product.warnings && (
            <section className="product-detail__section">
              <h2>هشدارها</h2>
              <p>{product.warnings}</p>
            </section>
          )}

          {product.specifications.length === 0 && !product.usage && !product.warnings && (
            <p className="product-detail__missing">اطلاعاتی ثبت نشده است.</p>
          )}
        </div>
      </div>
    </div>
  )
}

function ProductVideo({ url, poster, index }) {
  const [playing, setPlaying] = useState(false)
  return playing ? (
    <video src={url} poster={poster} controls autoPlay playsInline preload="none" style={{ maxWidth: '100%' }} />
  ) : (
    <Button type="button" variant="secondary" onClick={() => setPlaying(true)}>
      پخش ویدیوی {toPersianDigits(index + 1)}
    </Button>
  )
}
