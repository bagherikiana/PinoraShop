import { Search } from 'lucide-react'
import { useStore } from '../../context/StoreContext'
import { toPersianDigits } from '../../lib/format'

export default function ProductFilters({
  query,
  onQueryChange,
  activeCategory,
  onCategoryChange,
  resultCount,
  onClear,
  loading,
}) {
  const { categories } = useStore()
  return (
    <div className="product-filters">
      <div className="product-filters__search">
        <label htmlFor="product-search" className="sr-only">
          جست‌وجوی محصولات
        </label>
        <Search size={18} aria-hidden="true" />
        <input
          id="product-search"
          className="input"
          type="search"
          value={query}
          placeholder="جست‌وجو در محصولات"
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </div>
      <div className="product-filters__chips" role="group" aria-label="فیلتر دسته‌بندی">
        <button
          type="button"
          className={`chip${activeCategory === 'all' ? ' is-active' : ''}`}
          aria-pressed={activeCategory === 'all'}
          onClick={() => onCategoryChange('all')}
        >
          همه
        </button>
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            className={`chip${activeCategory === category.id ? ' is-active' : ''}`}
            aria-pressed={activeCategory === category.id}
            onClick={() => onCategoryChange(category.id)}
          >
            {category.label}
          </button>
        ))}
      </div>
      <div className="product-filters__footer">
        <p className="product-filters__count" role="status">
          {!loading && `${toPersianDigits(resultCount)} گزینهٔ خرید`}
        </p>
        {onClear && <button type="button" className="link-button" onClick={onClear}>پاک‌کردن فیلترها</button>}
      </div>
    </div>
  )
}
