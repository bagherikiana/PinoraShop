import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import Button from '../../components/common/Button'
import Field from '../../components/common/Field'
import { useStore } from '../../context/StoreContext'
import { CONTACT_FIELDS } from '../../data/products'

export default function AdminContactPage() {
  const { contact, updateContact } = useStore()
  const [form, setForm] = useState(contact)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setForm(contact)
  }, [contact])

  const handleChange = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setSaved(false)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSaved(false)
    setError('')
    setBusy(true)
    try {
      await updateContact(form)
      setSaved(true)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <div>
          <p className="page__eyebrow">تنظیمات محتوا</p>
          <h1>اطلاعات تماس</h1>
          <p className="admin-page__lead">
            اطلاعات واردشده در بخش تماس صفحهٔ اصلی و پاورقی نمایش داده می‌شوند.
          </p>
        </div>
      </header>

      <form className="admin-panel admin-form" onSubmit={handleSubmit}>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="admin-form__grid">
          {CONTACT_FIELDS.map((field) => (
            <Field key={field.key} label={field.label} htmlFor={`contact-${field.key}`}>
              {field.type === 'textarea' ? (
                <textarea
                  id={`contact-${field.key}`}
                  className="input"
                  rows={4}
                  value={form[field.key] ?? ''}
                  onChange={(event) => handleChange(field.key, event.target.value)}
                />
              ) : (
                <input
                  id={`contact-${field.key}`}
                  className={`input${field.key === 'email' ? ' latin' : ''}`}
                  dir={field.key === 'email' ? 'ltr' : undefined}
                  type={field.type}
                  value={form[field.key] ?? ''}
                  onChange={(event) => handleChange(field.key, event.target.value)}
                />
              )}
            </Field>
          ))}
        </div>

        {saved && (
          <p className="form-success" role="status">
            اطلاعات تماس ذخیره شد.
          </p>
        )}

          <Button type="submit" icon={Save} disabled={busy}>
          ذخیرهٔ اطلاعات تماس
        </Button>
      </form>
    </div>
  )
}
