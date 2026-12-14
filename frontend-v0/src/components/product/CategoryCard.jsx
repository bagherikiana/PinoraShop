import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import CategoryIcon from './CategoryIcon'

export default function CategoryCard({ category }) {
  return (
    <Link className="category-card" to={`/products?category=${category.id}`}>
      <span className="category-card__icon" aria-hidden="true">
        <CategoryIcon category={category.id} label={category.label} size={30} />
      </span>
      <h3 className="category-card__title">{category.label}</h3>
      <p className="category-card__english latin" dir="ltr">
        {category.english}
      </p>
      <span className="category-card__link">
        مشاهده محصولات
        <ArrowLeft size={16} aria-hidden="true" />
      </span>
    </Link>
  )
}
