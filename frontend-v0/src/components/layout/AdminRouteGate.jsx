import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useStore } from '../../context/StoreContext'

export default function AdminRouteGate() {
  const { session, hydrated } = useStore()
  const location = useLocation()

  if (!hydrated || session.checking) return null
  if (!session.authenticated) {
    return <Navigate to="/admin" replace state={{ from: location.pathname }} />
  }

  return <Outlet />
}
