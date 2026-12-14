import { useState } from 'react'
import { ChevronDown, ImagePlus, Pencil, Plus, Save, Sparkles, Tags, Trash2, X } from 'lucide-react'
import Button from '../../components/common/Button'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import EmptyState from '../../components/common/EmptyState'
import Field from '../../components/common/Field'
import { useStore } from '../../context/StoreContext'
import { formatPrice, isLikelyUrl, toPersianDigits } from '../../lib/format'

const EMPTY_FORM = {
  name: '',
  category: '',
  price: '',
  discountPercent: 0,
  stock: '',
  description: '',
  usage: '',
  warnings: '',
  images: [],
  videos: [],
  specifications: [],
}

export default function AdminProductsPage() {
  const { products, categories, addCategory, deleteCategory, saveProductForm } = useStore()
  const [managingCategories, setManagingCategories] = useState(false)
  const [categoryTarget, setCategoryTarget] = useState(null)
  const [categoryError, setCategoryError] = useState('')
  const [categoryStatus, setCategoryStatus] = useState('')
  const [categoryName, setCategoryName] = useState('')
  const [addingCategory, setAddingCategory] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState(null)
  const [generating, setGenerating] = useState(false)
  const [imageUrl, setImageUrl] = useState('')
  const [spec, setSpec] = useState({ label: '', value: '' })
  const [errors, setErrors] = useState({})
  const [success, setSuccess] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)

  const setField = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setSuccess('')
  }

  const generateDescription = async () => {
    if (generating || busy || form.name.trim().length < 2) return
    const original = form
    setGenerating(true)
    setErrors((current) => ({ ...current, description: '' }))
    try {
      const response = await fetch('/admin/api/products/description-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Action': 'product' },
        body: JSON.stringify({
          name: form.name, description: form.description, usage: form.usage,
          specifications: form.specifications,
          category: categories.find(({ id }) => id === form.category)?.label ?? '',
        }),
      })
      if (!response.ok) throw new Error()
      const { description } = await response.json()
      setForm((current) => current === original ? { ...current, description } : current)
    } catch {
      setErrors((current) => ({ ...current, description: 'تولید متن انجام نشد. دوباره تلاش کنید یا توضیحات را دستی وارد کنید.' }))
    } finally { setGenerating(false) }
  }

  const createCategory = async () => {
    if (!categoryName.trim() || addingCategory) return
    setAddingCategory(true)
    setCategoryError('')
    setCategoryStatus('')
    try {
      const category = await addCategory(categoryName.trim())
      setField('category', category.id)
      setCategoryName('')
      setCategoryStatus('دسته‌بندی اضافه شد.')
    } catch (error) {
      setCategoryError(error.message)
    } finally { setAddingCategory(false) }
  }

  const validate = () => {
    const next = {}
    const discount = Number(form.discountPercent)
    if (!Number.isInteger(discount) || discount < 0 || discount > 99) {
      next.discountPercent = 'درصد تخفیف باید عددی صحیح بین صفر و ۹۹ باشد.'
    }
    if (form.name.trim().length < 2) next.name = 'لطفاً نام محصول را وارد کنید.'
    if (form.price === '' || !Number.isInteger(Number(form.price)) || Number(form.price) < 0) {
      next.price = 'قیمت باید عددی غیرمنفی باشد.'
    }
    if (
      form.stock === '' || !Number.isInteger(Number(form.stock)) || Number(form.stock) < 0
    ) {
      next.stock = 'موجودی باید عددی صحیح و غیرمنفی باشد.'
    }
    return next
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (busy || uploading || generating) return
    const nextErrors = validate()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setBusy(true)
    setSuccess('')
    try {
      await saveProductForm(editingId, editingId ? 'PUT' : 'POST', form)
      setSuccess('محصول ذخیره شد.')
      resetForm()
    } catch (error) {
      setErrors({ submit: error.message })
    } finally {
      setBusy(false)
    }

  }

  const resetForm = () => {
    setForm(EMPTY_FORM)
    setImageUrl('')
    setSpec({ label: '', value: '' })
    setEditingId(null)
    setErrors({})
  }

  const startEdit = (product) => {
    setForm({
      name: product.productName,
      category: product.category ?? '',
      price: product.discount?.originalPrice ?? product.price ?? '',
      discountPercent: product.discount?.percent ?? 0,
      stock: product.stock ?? '',
      description: product.description ?? '',
      usage: product.usage ?? '',
      warnings: product.warnings ?? '',
      images: [...(product.images ?? [])],
      videos: [...(product.videos ?? [])],
      specifications: [...(product.specifications ?? [])],
    })
    setEditingId(product.id)
    setErrors({})
    setSuccess('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const addImage = () => {
    if (!isLikelyUrl(imageUrl)) {
      setErrors((current) => ({ ...current, imageUrl: 'آدرس تصویر معتبر نیست.' }))
      return
    }
    setForm((current) => ({
      ...current,
      images: [...current.images, imageUrl.trim()],
    }))
    setImageUrl('')
    setErrors((current) => ({ ...current, imageUrl: undefined }))
  }

  const uploadFile = async (event, field) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || uploading) return
    const video = field === 'videos'
    if (form[field].length >= (video ? 4 : 20) || file.size > (video ? 48_000_000 : 8_000_000)) {
      setErrors((current) => ({ ...current, upload: 'حجم فایل یا تعداد رسانه‌ها بیش از حد مجاز است.' }))
      return
    }
    setUploading(true)
    setErrors((current) => ({ ...current, upload: '' }))
    try {
      const response = await fetch('/admin/api/media', {
        method: 'POST',
        headers: { 'X-Admin-Action': 'media', 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      })
      if (!response.ok) {
        if (response.status === 503) throw new Error('فضای ذخیره‌سازی هنوز فعال نشده است.')
        if (response.status === 415) throw new Error('فرمت فایل پشتیبانی نمی‌شود.')
        if (response.status === 413) throw new Error('حجم فایل بیش از حد مجاز است.')
        throw new Error('آپلود انجام نشد. دسترسی و اتصال را بررسی کنید.')
      }
      const { url } = await response.json()
      setForm((current) => ({ ...current, [field]: [...current[field], url] }))
    } catch (error) {
      setErrors((current) => ({ ...current, upload: error.message }))
    } finally { setUploading(false) }
  }

  const addSpecification = () => {
    if (!spec.label.trim() || !spec.value.trim()) return
    setForm((current) => ({
      ...current,
      specifications: [...current.specifications, { ...spec }],
    }))
    setSpec({ label: '', value: '' })
  }

  return (
    <div className="admin-page" dir="rtl">
      <header className="admin-page__header">
        <div>
          <p className="page__eyebrow">مدیریت محتوا</p>
          <h1>مدیریت محصولات</h1>
          <p className="admin-page__lead">
            محصولاتی که در اینجا ثبت می‌شوند، در صفحات فروشگاه نمایش داده می‌شوند.
          </p>
        </div>
        <Button type="button" variant="secondary" icon={Tags} className="category-management-toggle" aria-expanded={managingCategories}
          aria-controls="product-category-management" onClick={() => setManagingCategories((open) => !open)}>
          مدیریت دسته‌بندی‌ها
          <ChevronDown size={16} aria-hidden="true" />
        </Button>
      </header>

        <section id="product-category-management" className="admin-panel category-management"
          aria-labelledby="product-category-title" hidden={!managingCategories}>
          <h2 id="product-category-title">مدیریت دسته‌بندی‌ها</h2>
          <form className="category-management__form" onSubmit={(event) => { event.preventDefault(); createCategory() }}>
            <label htmlFor="new-product-category">نام دسته‌بندی جدید</label>
            <div className="category-management__fields">
              <input id="new-product-category" className="input" maxLength={80} required placeholder="مثلاً مراقبت از پوست"
                value={categoryName} onChange={(event) => setCategoryName(event.target.value)} />
              <Button type="submit" icon={Plus} disabled={!categoryName.trim() || addingCategory || busy}>
                {addingCategory ? 'در حال افزودن…' : 'افزودن دسته‌بندی'}
              </Button>
            </div>
          </form>
          {categoryError && <p className="form-error" role="alert">{categoryError}</p>}
          {categoryStatus && <p className="form-success" role="status">{categoryStatus}</p>}
          <h3>دسته‌بندی‌های فعلی <span>({toPersianDigits(categories.length)})</span></h3>
          {categories.length ? (
            <ul className="category-management__list">
              {categories.map((category) => (
                <li key={category.id}>
                  <bdi>{category.label}</bdi>
                  <Button type="button" variant="ghost" size="sm" icon={Trash2} className="category-management__delete"
                    aria-label={`حذف دسته‌بندی ${category.label}`} disabled={busy || addingCategory}
                    onClick={() => setCategoryTarget(category)}>
                    حذف
                  </Button>
                </li>
              ))}
            </ul>
          ) : <p>دسته‌بندی‌ای ثبت نشده است.</p>}
        </section>

      <form className="admin-panel admin-form" onSubmit={handleSubmit} noValidate>
        {errors.submit && <p className="form-error" role="alert">{errors.submit}</p>}
        <h2>{editingId ? 'ویرایش محصول' : 'افزودن محصول'}</h2>

        <div className="admin-form__grid">
          <Field label="نام محصول" htmlFor="product-name" error={errors.name} required>
            <input
              id="product-name"
              className="input"
              type="text"
              value={form.name}
              onChange={(event) => setField('name', event.target.value)}
            />
          </Field>

          <Field label="دسته‌بندی" htmlFor="product-category">
            <select
              id="product-category"
              className="input"
              value={form.category}
              onChange={(event) => setField('category', event.target.value)}
            >
              <option value="">بدون دسته‌بندی</option>
              {form.category && !categories.some(({ id }) => id === form.category) &&
                <option value={form.category}>{form.category}</option>}
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="قیمت (تومان)" htmlFor="product-price" error={errors.price}>
            <input
              id="product-price"
              className="input"
              type="number"
              min="0"
              value={form.price}
              onChange={(event) => setField('price', event.target.value)}
            />
          </Field>

          <Field label="درصد تخفیف" htmlFor="product-discount" error={errors.discountPercent}
            hint="برای حذف تخفیف، درصد را صفر کنید و تغییرات را ذخیره کنید.">
            <input id="product-discount" className="input" type="number" min="0" max="99" step="1"
              value={form.discountPercent} onChange={(event) => setField('discountPercent', event.target.value)} />
            {Number(form.discountPercent) > 0 && form.price !== '' && (
              <span className="field__hint">قیمت با تخفیف {formatPrice(Math.round(Number(form.price) * (100 - Number(form.discountPercent)) / 100))}</span>
            )}
          </Field>

          <Field label="موجودی" htmlFor="product-stock" error={errors.stock}>
            <input
              id="product-stock"
              className="input"
              type="number"
              min="0"
              step="1"
              value={form.stock}
              onChange={(event) => setField('stock', event.target.value)}
            />
          </Field>

          <Field label="توضیحات" htmlFor="product-description" error={errors.description}>
            <textarea
              id="product-description"
              className="input"
              rows={3}
              value={form.description}
              onChange={(event) => setField('description', event.target.value)}
            />
            <Button type="button" onClick={generateDescription}
              disabled={generating || busy || form.name.trim().length < 2}
              variant="secondary" size="sm" icon={Sparkles} style={{ justifySelf: 'start' }}>
              {generating ? 'در حال تولید متن…' : 'تولید متن با هوش مصنوعی'}
            </Button>
            <span className="field__hint">نام محصول را وارد کنید. متن پیشنهادی قبل از ثبت قابل ویرایش است.</span>
          </Field>

          <Field label="نحوهٔ استفاده" htmlFor="product-usage">
            <textarea
              id="product-usage"
              className="input"
              rows={3}
              value={form.usage}
              onChange={(event) => setField('usage', event.target.value)}
            />
          </Field>

          <Field label="هشدارها" htmlFor="product-warnings">
            <textarea
              id="product-warnings"
              className="input"
              rows={3}
              value={form.warnings}
              onChange={(event) => setField('warnings', event.target.value)}
            />
          </Field>
        </div>

        <div className="admin-subform">
          <h3>تصاویر محصول</h3>
          <label>آپلود عکس (WebP، JPEG یا PNG، حداکثر ۸ مگابایت)
            <input className="input" type="file" accept="image/webp,image/jpeg,image/png" disabled={uploading || busy}
              onChange={(event) => uploadFile(event, 'images')} />
          </label>
          <p className="admin-subform__hint">آدرس تصویر را وارد کنید تا پیش‌نمایش آن دیده شود.</p>
          <div className="admin-subform__row">
            <input
              className="input latin"
              dir="ltr"
              type="url"
              value={imageUrl}
              placeholder="https://example.com/image.jpg"
              onChange={(event) => setImageUrl(event.target.value)}
              aria-label="آدرس تصویر محصول"
            />
            <Button type="button" variant="secondary" size="sm" icon={ImagePlus} onClick={addImage}>
              افزودن تصویر
            </Button>
          </div>
          {errors.imageUrl && <p className="field__error" role="alert">{errors.imageUrl}</p>}
          {form.images.length > 0 && (
            <div className="image-previews">
              {form.images.map((url, index) => (
                <div className="image-preview" key={`${url}-${index}`}>
                  <img src={url} alt={`پیش‌نمایش تصویر ${index + 1}`} />
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="حذف این تصویر"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        images: current.images.filter((_, i) => i !== index),
                      }))
                    }
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="admin-subform">
          <h3>ویدیوهای محصول</h3>
          <label>آپلود MP4 (حداکثر ۴ ویدیو، هر فایل ۴۸ مگابایت)
            <input className="input" type="file" accept="video/mp4,.mp4" disabled={uploading || busy || form.videos.length >= 4}
              onChange={(event) => uploadFile(event, 'videos')} />
          </label>
          {uploading && <p role="status">در حال آپلود…</p>}
          {errors.upload && <p className="field__error" role="alert">{errors.upload}</p>}
          {form.videos.map((url, index) => <div key={url} className="admin-form__actions">
            <a href={url} target="_blank" rel="noreferrer">پیش‌نمایش ویدیوی {toPersianDigits(index + 1)}</a>
            <Button type="button" variant="ghost" disabled={uploading || busy}
              onClick={() => setField('videos', form.videos.filter((item) => item !== url))}>حذف از محصول</Button>
          </div>)}
        </div>

        <div className="admin-subform">
          <h3>مشخصات تکمیلی</h3>
          <div className="admin-subform__row">
            <input
              className="input"
              type="text"
              value={spec.label}
              placeholder="عنوان مشخصه"
              onChange={(event) => setSpec({ ...spec, label: event.target.value })}
              aria-label="عنوان مشخصه"
            />
            <input
              className="input"
              type="text"
              value={spec.value}
              placeholder="مقدار مشخصه"
              onChange={(event) => setSpec({ ...spec, value: event.target.value })}
              aria-label="مقدار مشخصه"
            />
            <Button type="button" variant="secondary" size="sm" icon={Plus} onClick={addSpecification}>
              افزودن مشخصه
            </Button>
          </div>
          {form.specifications.length > 0 && (
            <ul className="spec-list">
              {form.specifications.map((item, index) => (
                <li key={`${item.label}-${index}`}>
                  <span><strong>{item.label}:</strong> {item.value}</span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="حذف مشخصه"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        specifications: current.specifications.filter((_, i) => i !== index),
                      }))
                    }
                  >
                    <X size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {success && <p className="form-success" role="status">{success}</p>}

        <div className="admin-form__actions">
          <Button type="submit" icon={Save} disabled={busy || uploading || generating}>
            {editingId ? 'ذخیرهٔ تغییرات' : 'ثبت محصول'}
          </Button>
          {(editingId || form.name) && (
            <Button type="button" variant="ghost" onClick={resetForm}>
              انصراف
            </Button>
          )}
        </div>
      </form>

      <section className="admin-panel">
        <h2>فهرست محصولات ({toPersianDigits(products.length)})</h2>
        {products.length === 0 ? (
          <EmptyState
            title="محصولی ثبت نشده است"
            description="اولین محصول را با فرم بالا اضافه کنید تا در فروشگاه نمایش داده شود."
            compact
          />
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>نام</th>
                  <th>دسته‌بندی</th>
                  <th>قیمت</th>
                  <th>موجودی</th>
                  <th>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <td>{product.name}</td>
                    <td>{product.categoryLabel || 'بدون دسته‌بندی'}</td>
                    <td>{formatPrice(product.price)}</td>
                    <td>{product.stock === null ? 'ثبت نشده' : toPersianDigits(product.stock)}</td>
                    <td>
                      <div className="admin-table__actions">
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`ویرایش ${product.name}`}
                          onClick={() => startEdit(product)}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-button icon-button--danger"
                          disabled={busy}
                          aria-label={`حذف ${product.name}`}
                          onClick={() => setDeleteTarget(product)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(categoryTarget)}
        title="حذف دسته‌بندی"
        description={`«${categoryTarget?.label ?? ''}» حذف شود؟ محصولات این دسته در فروشگاه باقی می‌مانند و بدون دسته‌بندی می‌شوند.`}
        confirmLabel="حذف دسته‌بندی"
        onCancel={() => { if (!busy) setCategoryTarget(null) }}
        onConfirm={async () => {
          if (busy || !categoryTarget) return
          setBusy(true)
          setCategoryError('')
          setCategoryStatus('')
          try {
            await deleteCategory(categoryTarget.id)
            setForm((current) => current.category === categoryTarget.id ? { ...current, category: '' } : current)
            setCategoryStatus('دسته‌بندی حذف شد.')
          } catch (error) {
            setCategoryError(error.message)
          } finally {
            setCategoryTarget(null)
            setBusy(false)
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف محصول"
        description={`آیا مطمئن هستید که «${deleteTarget?.name ?? ''}» حذف شود؟`}
        confirmLabel="حذف محصول"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (busy) return
          setBusy(true)
          try {
            await saveProductForm(deleteTarget.id, 'DELETE')
            if (editingId === deleteTarget.id) resetForm()
          } catch (error) {
            setErrors({ submit: error.message })
          } finally {
            setDeleteTarget(null)
            setBusy(false)
          }
        }}
      />
    </div>
  )
}
