import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useStore } from '../../context/StoreContext'
import { formatPrice, toPersianDigits } from '../../lib/format'
import Button from '../common/Button'
import CategoryIcon from './CategoryIcon'

export default function ProductCard({ product }) {
  const { addToCart } = useStore()
  const image = product.images?.[0]
  const soldOut = product.stock === 0

  return (
    <article className="product-card">
      <Link className="product-card__media" to={`/products/${product.id}`}>
        {product.discount && <span className="product-card__discount">{toPersianDigits(product.discount.percent)}٪ تخفیف</span>}
        {image ? (
          <img src={image} alt={`تصویر محصول ${product.name}`} loading="lazy" />
        ) : (
          <span className="product-card__fallback" aria-hidden="true">
            <CategoryIcon category={product.category} size={38} />
            <small>{product.categoryLabel ?? 'دسته‌بندی ثبت نشده است'}</small>
          </span>
        )}
      </Link>
      <div className="product-card__body">
        <p className="product-card__category">{product.categoryLabel ?? 'دسته‌بندی ثبت نشده است'}</p>
        <h3 className="product-card__name">
          <Link to={`/products/${product.id}`}>{product.name}</Link>
        </h3>
        <p className={`product-card__price${product.price === null ? ' is-muted' : ''}`}>
          {product.discount && <del style={{ marginInlineEnd: '0.5em' }}>{formatPrice(product.discount.originalPrice)}</del>}
          {formatPrice(product.price)}
        </p>
        {soldOut && <p className="product-card__stock">موجودی ثبت نشده است</p>}
        <div className="product-card__actions">
          <Button as={Link} to={`/products/${product.id}`} variant="ghost" size="sm">
            جزئیات
          </Button>
          <Button
            size="sm"
            icon={Plus}
            disabled={soldOut}
            onClick={() => addToCart(product.id)}
            aria-label={`افزودن ${product.name} به سبد خرید`}
          >
            {soldOut ? 'ناموجود' : 'افزودن به سبد'}
          </Button>
        </div>
      </div>
    </article>
  )
}
