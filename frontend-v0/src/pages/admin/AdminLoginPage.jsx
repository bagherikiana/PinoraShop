import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react'
import Button from '../../components/common/Button'
import Field from '../../components/common/Field'
import ThemeToggle from '../../components/common/ThemeToggle'
import { useStore } from '../../context/StoreContext'

export default function AdminLoginPage() {
  const { login, session } = useStore()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ username: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (session.authenticated) {
    return <Navigate to="/admin/dashboard" replace />
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (loading) return

    if (!form.username.trim() || !form.password) {
      setError('لطفاً نام کاربری و رمز عبور را وارد کنید.')
      return
    }

    setError('')
    setLoading(true)
    try {
      if (await login(form.username, form.password)) {
        navigate(location.state?.from ?? '/admin/dashboard', { replace: true })
      } else {
        setError('نام کاربری یا رمز عبور صحیح نیست.')
      }
    } catch (error) {
      setError(error.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="admin-login">
      <div className="admin-login__card">
        <div className="admin-login__theme"><ThemeToggle /></div>
        <div className="admin-login__head">
          <span className="admin-login__mark" aria-hidden="true">
            <LockKeyhole size={24} />
          </span>
          <h1>ورود به پنل مدیریت</h1>
        </div>


        <form onSubmit={handleSubmit} noValidate>
          <Field label="نام کاربری" htmlFor="admin-username" required>
            <div className="input-with-icon">
              <UserRound size={17} aria-hidden="true" />
              <input
                id="admin-username"
                className="input"
                type="text"
                dir="ltr"
                value={form.username}
                autoComplete="username"
                onChange={(event) => setForm({ ...form, username: event.target.value })}
              />
            </div>
          </Field>

          <Field label="رمز عبور" htmlFor="admin-password" required>
            <div className="input-with-icon">
              <LockKeyhole size={17} aria-hidden="true" />
              <input
                id="admin-password"
                className="input"
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                value={form.password}
                autoComplete="current-password"
                onChange={(event) => setForm({ ...form, password: event.target.value })}
              />
              <button
                type="button"
                className="input-with-icon__toggle"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </Field>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <Button type="submit" size="lg" disabled={loading} className="admin-login__submit">
            {loading ? 'در حال بررسی…' : 'ورود'}
          </Button>
        </form>
      </div>
    </div>
  )
}
