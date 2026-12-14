import { Link } from 'react-router-dom'
import Button from '../components/common/Button'
import EmptyState from '../components/common/EmptyState'
import { ErrorBlock, LoadingBlock } from '../components/common/StateBlock'
import CartItem from '../components/cart/CartItem'
import CartSummary from '../components/cart/CartSummary'
import { useStore } from '../context/StoreContext'

export default function CartPage() {
  const { hydrated, storageReady, reload, cartItems, cart } = useStore()

  if (!hydrated) return <LoadingBlock label="در حال بارگذاری سبد خرید…" />

  if (!storageReady) return (
    <div className="page container">
      <ErrorBlock title="سبد خرید بارگیری نشد" description="برای دریافت سبد خرید دوباره تلاش کنید." onRetry={reload} />
    </div>
  )

  if (cartItems.length === 0) {
    return (
      <div className="page container">
        <EmptyState
          mascot="emptyCart"
          title="سبد خرید شما خالی است"
          description="از فروشگاه محصولی انتخاب کنید و آن را به سبد خرید اضافه کنید."
          action={
            <Button as={Link} to="/products" variant="primary" size="sm">
              رفتن به محصولات
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <div className="page container">
      <header className="page__header">
        <p className="page__eyebrow">خرید شما</p>
        <h1>سبد خرید</h1>
        <p className="page__lead">
          تعداد کالاها را تغییر دهید یا در صورت تمایل آن‌ها را حذف کنید.
        </p>
      </header>

      {cart.length > cartItems.length && (
        <div className="inline-notice" role="status">
          بعضی از کالاهای قبلی دیگر در فروشگاه عرضه نمی‌شوند و در جمع خرید حساب نشده‌اند.
        </div>
      )}

      <div className="cart-layout">
        <div className="cart-list">
          {cartItems.map((item) => (
            <CartItem key={item.productId} item={item} />
          ))}
        </div>
        <CartSummary />
      </div>
    </div>
  )
}
