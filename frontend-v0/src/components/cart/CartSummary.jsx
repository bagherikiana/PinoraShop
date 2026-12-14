import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useStore } from '../../context/StoreContext'
import { formatPrice, toPersianDigits } from '../../lib/format'
import Button from '../common/Button'

export default function CartSummary() {
  const { cartSubtotal, cartCount, cartItems } = useStore()
  const hasMissingPrices = cartItems.some((item) => item.lineTotal === null)
  const savings = cartItems.reduce((total, { product, quantity }) => {
    if (!product.discount || product.price === null) return total
    return total + Math.max(0, product.discount.originalPrice - product.price) * quantity
  }, 0)

  return (
    <aside className="cart-summary" aria-label="خلاصهٔ سبد خرید">
      <h2 className="cart-summary__title">خلاصهٔ سبد</h2>
      <dl className="cart-summary__rows">
        <div>
          <dt>تعداد کالاها</dt>
          <dd>{toPersianDigits(cartCount)}</dd>
        </div>
        {savings > 0 && (
          <div className="cart-summary__savings">
            <dt>صرفه‌جویی شما</dt>
            <dd>{formatPrice(savings)}</dd>
          </div>
        )}
        <div>
          <dt>جمع خرید</dt>
          <dd>{cartSubtotal === null ? 'قیمت ثبت نشده است' : formatPrice(cartSubtotal)}</dd>
        </div>
      </dl>
      {hasMissingPrices && (
        <p className="cart-summary__note">
          برخی محصولات قیمت ثبت‌شده ندارند؛ به همین دلیل جمع خرید نمایش داده نمی‌شود.
        </p>
      )}
      <Button as={Link} to="/checkout" variant="primary" icon={ArrowLeft} className="cart-summary__cta">
        ادامه به ثبت سفارش
      </Button>
      <Button as={Link} to="/products" variant="ghost" className="cart-summary__secondary">
        ادامهٔ خرید
      </Button>
    </aside>
  )
}
