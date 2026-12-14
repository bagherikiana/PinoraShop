export const STORAGE_KEYS = {
  cart: 'pinora.customer.cart.v1',
  products: 'pinora.admin.products.v1',
  orders: 'pinora.admin.orders.v1',
  contact: 'pinora.admin.contact.v1',
  about: 'pinora.admin.about.v1',
  session: 'pinora.admin.session.v1',
}

export function storageIsAvailable() {
  try {
    const probeKey = '__pinora_storage_probe__'
    window.localStorage.setItem(probeKey, '1')
    window.localStorage.removeItem(probeKey)
    return true
  } catch {
    return false
  }
}

export function readStored(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key)
    if (raw === null) return { value: fallback, error: null }
    const parsed = JSON.parse(raw)
    return { value: parsed ?? fallback, error: null }
  } catch {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Storage may be completely unavailable; the fallback is still safe.
    }
    return { value: fallback, error: 'malformed' }
  }
}

export function writeStored(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function removeStored(key) {
  try {
    window.localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}

export function createId(prefix = 'pinora') {
  const random = Math.random().toString(36).slice(2, 10)
  return `${prefix}-${Date.now().toString(36)}-${random}`
}
