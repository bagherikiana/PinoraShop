import { useEffect, useState } from 'react'
import { Plus, Save, Trash2 } from 'lucide-react'
import Button from '../../components/common/Button'
import Field from '../../components/common/Field'
import { useStore } from '../../context/StoreContext'

export default function AdminAboutPage() {
  const { aboutParagraphs, updateAboutParagraphs } = useStore()
  const [paragraphs, setParagraphs] = useState(aboutParagraphs)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setParagraphs(aboutParagraphs)
  }, [aboutParagraphs])

  const handleChange = (index, value) => {
    setParagraphs((current) => current.map((item, i) => (i === index ? value : item)))
    setSaved(false)
  }

  const handleAdd = () => {
    setParagraphs((current) => [...current, ''])
    setSaved(false)
  }

  const handleRemove = (index) => {
    setParagraphs((current) => current.filter((_, i) => i !== index))
    setSaved(false)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSaved(false)
    setError('')
    setBusy(true)
    try {
      await updateAboutParagraphs(paragraphs)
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
          <p className="page__eyebrow">مدیریت محتوا</p>
          <h1>دربارهٔ ما</h1>
          <p className="admin-page__lead">
            متن‌های نمایش داده‌شده در بخش دربارهٔ ما را ویرایش، اضافه یا حذف کنید.
          </p>
        </div>
      </header>

      <form className="admin-panel admin-form" onSubmit={handleSubmit}>
        {error && <p className="form-error" role="alert">{error}</p>}
        {paragraphs.map((paragraph, index) => (
          <div className="about-paragraph" key={index}>
            <Field label={`متن ${index + 1}`} htmlFor={`about-paragraph-${index}`}>
              <textarea
                id={`about-paragraph-${index}`}
                className="input"
                rows={4}
                value={paragraph}
                onChange={(event) => handleChange(index, event.target.value)}
              />
            </Field>
            <button
              type="button"
              className="icon-button icon-button--danger"
              aria-label={`حذف متن ${index + 1}`}
              onClick={() => handleRemove(index)}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}

        <div className="admin-form__actions">
          <Button type="button" variant="secondary" icon={Plus} onClick={handleAdd}>
            افزودن متن
          </Button>
          <Button type="submit" icon={Save} disabled={busy}>
            ذخیره
          </Button>
        </div>

        {saved && (
          <p className="form-success" role="status">
            متن دربارهٔ ما ذخیره شد.
          </p>
        )}
      </form>
    </div>
  )
}
