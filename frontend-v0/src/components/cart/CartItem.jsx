import { Minus, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../context/StoreContext'
import { formatPrice, toPersianDigits } from '../../lib/format'
import CategoryIcon from '../product/CategoryIcon'

export default function CartItem({ item }) {
  const { updateCartQuantity, removeFromCart } = useStore()
  const { product, quantity } = item
  const image = product.images?.[0]

  return (
    <article className="cart-item">
      <div className="cart-item__media">
        {image ? (
          <img src={image} alt={`تصویر محصول ${product.name}`} loading="lazy" />
        ) : (
          <CategoryIcon category={product.category} size={28} />
        )}
      </div>
      <div className="cart-item__info">
        <p className="cart-item__category">{product.categoryLabel ?? 'دسته‌بندی ثبت نشده است'}</p>
        <h3>{product.name}</h3>
        <p className="cart-item__price">{formatPrice(product.price)}</p>
      </div>
      <div className="cart-item__controls">
        <div className="quantity-control" aria-label={`تعداد ${product.name}`}>
          <button
            type="button"
            onClick={() => updateCartQuantity(product.id, quantity - 1)}
            disabled={quantity <= 1}
            aria-label={`کاهش تعداد ${product.name}`}
          >
            <Minus size={15} aria-hidden="true" />
          </button>
          <output aria-live="polite">{toPersianDigits(quantity)}</output>
          <button
            type="button"
            onClick={() => updateCartQuantity(product.id, quantity + 1)}
            disabled={product.stock !== null && quantity >= product.stock}
            aria-label={`افزایش تعداد ${product.name}`}
          >
            <Plus size={15} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          className="icon-button icon-button--danger"
          aria-label={`حذف ${product.name} از سبد خرید`}
          onClick={() => removeFromCart(product.id)}
        >
          <Trash2 size={17} aria-hidden="true" />
        </button>
      </div>
    </article>
  )
}
