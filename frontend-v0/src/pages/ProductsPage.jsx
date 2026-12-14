import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import EmptyState from '../components/common/EmptyState'
import { LoadingBlock } from '../components/common/StateBlock'
import ProductCard from '../components/product/ProductCard'
import ProductFilters from '../components/product/ProductFilters'
import { useStore } from '../context/StoreContext'

function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ي|ى/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[‌\s]+/g, ' ')
    .trim()
}

export default function ProductsPage() {
  const { products, hydrated } = useStore()
  const [searchParams, setSearchParams] = useSearchParams()

  const query = searchParams.get('q') ?? ''
  const activeCategory = searchParams.get('category') ?? 'all'
  const hasFilters = Boolean(query) || activeCategory !== 'all'

  const filteredProducts = useMemo(() => {
    const terms = normalize(query).split(' ').filter(Boolean)
    return products.filter((product) => {
      const matchesCategory =
        activeCategory === 'all' || product.category === activeCategory
      const haystack = normalize(
        `${product.name} ${product.description ?? ''} ${product.categoryLabel ?? ''}`,
      ).replaceAll(' ', '')
      return matchesCategory && terms.every((term) => haystack.includes(term))
    })
  }, [products, activeCategory, query])

  const updateParams = (changes) => {
    const next = new URLSearchParams(searchParams)
    Object.entries(changes).forEach(([key, value]) => {
      if (!value || value === 'all') next.delete(key)
      else next.set(key, value)
    })
    setSearchParams(next, { replace: true })
  }

  return (
    <div className="page container">
      <header className="page__header">
        <p className="page__eyebrow">فروشگاه</p>
        <h1>محصولات پینورا</h1>
        <p className="page__lead">
          محصولات موجود را جست‌وجو کنید و بر اساس دسته‌بندی دلخواه خود فیلتر کنید.
        </p>
      </header>

      <ProductFilters
        query={query}
        activeCategory={activeCategory}
        resultCount={filteredProducts.length}
        onQueryChange={(value) => updateParams({ q: value })}
        onCategoryChange={(value) => updateParams({ category: value })}
        onClear={hasFilters ? () => updateParams({ q: '', category: 'all' }) : undefined}
        loading={!hydrated}
      />

      {!hydrated ? (
        <LoadingBlock label="در حال بارگذاری محصولات…" />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          mascot="empty"
          title={products.length === 0 ? 'هنوز محصولی ثبت نشده است' : 'نتیجه‌ای یافت نشد'}
          description={
            products.length === 0
              ? 'به محض اضافه شدن محصولات توسط مدیریت، در اینجا نمایش داده می‌شوند.'
              : 'جست‌وجو یا فیلتر خود را تغییر دهید تا نتیجهٔ دیگری ببینید.'
          }
        />
      ) : (
        <div className="product-grid">
          {filteredProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  )
}
