import { useState } from 'react'
import CategoryIcon from './CategoryIcon'

export default function ProductGallery({ product }) {
  const images = product.images ?? []
  const [activeIndex, setActiveIndex] = useState(0)
  const activeImage = images[activeIndex]

  return (
    <div className="product-gallery">
      <div className="product-gallery__main">
        {activeImage ? (
          <img src={activeImage} alt={`تصویر ${activeIndex + 1} از ${product.name}`} />
        ) : (
          <div className="product-gallery__fallback" aria-label="تصویری برای این محصول ثبت نشده است">
            <CategoryIcon category={product.category} size={54} />
            <p>تصویری برای این محصول ثبت نشده است</p>
          </div>
        )}
      </div>
      {images.length > 1 && (
        <div className="product-gallery__thumbs" role="group" aria-label="تصاویر محصول">
          {images.map((image, index) => (
            <button
              key={`${image}-${index}`}
              type="button"
              className={`product-gallery__thumb${index === activeIndex ? ' is-active' : ''}`}
              onClick={() => setActiveIndex(index)}
              aria-label={`نمایش تصویر ${index + 1}`}
              aria-pressed={index === activeIndex}
            >
              <img src={image} alt="" />
            </button>
          ))}
        </div>
      )}
      <p className="product-gallery__category">دسته‌بندی: {product.categoryLabel ?? 'دسته‌بندی ثبت نشده است'}</p>
    </div>
  )
}
