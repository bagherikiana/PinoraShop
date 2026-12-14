import { AlertCircle, RefreshCw } from 'lucide-react'
import Button from './Button'
import Mascot from './Mascot'

export function LoadingBlock({ label = 'در حال بارگذاری اطلاعات…', mascot = 'loading' }) {
  return (
    <div className="state-block" role="status" aria-live="polite">
      {mascot && <Mascot context={mascot} size="sm" />}
      <div className="skeleton-lines" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p className="state-block__label">{label}</p>
    </div>
  )
}

export function ErrorBlock({
  title = 'مشکلی پیش آمد',
  description = 'متأسفانه در حال حاضر امکان نمایش اطلاعات وجود ندارد. لطفاً کمی بعد دوباره تلاش کنید.',
  onRetry,
}) {
  return (
    <div className="state-block state-block--error" role="alert">
      <Mascot context="error" size="sm" />
      <AlertCircle size={22} aria-hidden="true" />
      <h3 className="state-block__title">{title}</h3>
      <p className="state-block__label">{description}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" icon={RefreshCw} onClick={onRetry}>
          تلاش دوباره
        </Button>
      )}
    </div>
  )
}
