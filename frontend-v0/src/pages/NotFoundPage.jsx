import { Link } from 'react-router-dom'
import Button from '../components/common/Button'
import EmptyState from '../components/common/EmptyState'

export default function NotFoundPage() {
  return (
    <div className="page container">
      <EmptyState
        mascot="empty"
        title="صفحه یافت نشد"
        description="آدرسی که دنبال کردید در این وب‌سایت وجود ندارد."
        action={
          <Button as={Link} to="/" variant="primary" size="sm">
            بازگشت به خانه
          </Button>
        }
      />
    </div>
  )
}
