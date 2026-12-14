import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { DEFAULT_ABOUT_PARAGRAPHS } from '../data/about'
import { CATEGORIES } from '../data/categories'
import { EMPTY_CONTACT } from '../data/products'

const StoreContext = createContext(null)

async function adminRequest(path, authorization, options = {}) {
  const response = await fetch(path, {
    ...options,
    cache: 'no-store',
    headers: { ...(authorization ? { Authorization: authorization } : {}), ...options.headers },
  })
  if ([401, 403].includes(response.status)) return null
  if (response.status === 409) {
    const data = await response.json().catch(() => null)
    if (data?.detail?.code === 'CATEGORY_ALREADY_EXISTS') throw new Error('این دسته‌بندی قبلاً ثبت شده است.')
    if (data?.detail?.code === 'CATEGORY_NOT_FOUND') throw new Error('این دسته‌بندی حذف شده است. فهرست را به‌روز کنید و دوباره انتخاب کنید.')
    throw new Error('وضعیت تغییر کرده است. فهرست را به‌روز کنید.')
  }
  if (!response.ok) throw new Error('ارتباط با پنل مدیریت برقرار نشد.')
  return response.json()
}

function catalogEntries(products, categories) {
  return products.flatMap((product) => (product.variants ?? [])
    .filter((variant) => variant.active)
    .map((variant) => ({
      id: variant.variantId,
      productName: product.name,
      name: variant.color ? `${product.name} · ${variant.color}` : product.name,
      category: categories.find(({ id, label }) => id === product.category || label === product.category)?.id ?? product.category,
      categoryLabel: categories.find(({ id, label }) => id === product.category || label === product.category)?.label ?? product.category,
      price: variant.unitPriceToman,
      discount: [variant.attributes?.discount, variant.attributes?.yaldaOffer]
        .find((offer) => offer?.salePrice === variant.unitPriceToman) ?? null,
      stock: variant.stock,
      description: product.description,
      images: variant.attributes?.storefront?.images ?? [],
      videos: variant.attributes?.storefront?.videos ?? [],
      specifications: variant.attributes?.storefront?.specifications ?? [],
      usage: variant.attributes?.storefront?.usage ?? '',
      warnings: variant.attributes?.storefront?.warnings ?? '',
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    })))
}

function sanitizeCart(value) {
  if (!Array.isArray(value)) return []
  return value
    .filter(
      (item) =>
        item &&
        typeof item.productId === 'string' &&
        Number.isFinite(Number(item.quantity)),
    )
    .map((item) => ({
      productId: item.productId,
      quantity: Math.max(1, Math.floor(Number(item.quantity))),
    }))
}

export function StoreProvider({ children }) {
  const [hydrated, setHydrated] = useState(false)
  const [storageReady, setStorageReady] = useState(false)
  const cartRequests = useRef(Promise.resolve())
  const [storageIssue, setStorageIssue] = useState('')
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState(CATEGORIES)
  const [cart, setCart] = useState([])
  const [contact, setContact] = useState({ ...EMPTY_CONTACT })
  const [aboutParagraphs, setAboutParagraphs] = useState([...DEFAULT_ABOUT_PARAGRAPHS])
  const [siteContent, setSiteContent] = useState({})
  const [authenticated, setAuthenticated] = useState(false)
  const [checkingAdmin, setCheckingAdmin] = useState(window.location.pathname.startsWith('/store/admin'))
  const [orderPage, setOrderPage] = useState({ items: [], total: 0, offset: 0, limit: 30 })

  const logout = useCallback(async () => {
    setAuthenticated(false)
    setOrderPage({ items: [], total: 0, offset: 0, limit: 30 })
    await fetch('/admin/api/session', {
      method: 'DELETE', headers: { 'X-Admin-Action': 'session' },
    }).catch(() => {})
  }, [])

  useEffect(() => {
    if (!window.location.pathname.startsWith('/store/admin')) return
    let active = true
    adminRequest('/admin/api/orders', null).then((page) => {
      if (active && page) {
        setOrderPage(page)
        setAuthenticated(true)
      }
    }).catch(() => {}).finally(() => { if (active) setCheckingAdmin(false) })
    return () => { active = false }
  }, [])

  const login = useCallback(async (username, password) => {
    const bytes = new TextEncoder().encode(`${username.trim()}:${password}`)
    const credential = 'Basic ' + btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    const page = await adminRequest('/admin/api/session', credential, {
      method: 'POST', headers: { 'X-Admin-Action': 'session' },
    })
    if (!page) return false
    setOrderPage(page)
    setAuthenticated(true)
    return true
  }, [])

  const loadOrders = useCallback(async (offset = 0, shipping = 'all') => {
    const page = await adminRequest(`/admin/api/orders?offset=${offset}&shipping=${shipping}`, null)
    if (page) setOrderPage(page)
    else logout()
  }, [logout])

  const updateOrderStatus = useCallback(async (orderCode, decision) => {
    const result = await adminRequest('/admin/orders/decision', null, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Action': 'decision' },
      body: JSON.stringify({ orderCode, decision }),
    })
    if (result) await loadOrders(orderPage.offset, orderPage.shipping)
    else logout()
  }, [loadOrders, logout, orderPage.offset, orderPage.shipping])

  const markOrderShipped = useCallback(async (orderCode) => {
    const result = await adminRequest(`/admin/api/orders/${encodeURIComponent(orderCode)}/shipment`, null, {
      method: 'POST',
      headers: { 'X-Admin-Action': 'shipment' },
    })
    if (result) await loadOrders(0, orderPage.shipping)
    else await logout()
  }, [loadOrders, logout, orderPage.shipping])

  const orders = useMemo(() => orderPage.items.map((order) => ({
    ...order,
    total: order.totalAmountToman,
    items: order.items.map((item) => ({ ...item, name: item.productName })),
  })), [orderPage])

  const hydrate = useCallback(async () => {
    fetch('/site/content').then((response) => response.ok ? response.json() : {})
      .then(setSiteContent).catch(() => {})
    fetch('/site/storefront').then((response) => {
      if (!response.ok) throw new Error()
      return response.json()
    }).then((content) => {
      setContact({ ...EMPTY_CONTACT, ...content.contact })
      if (Array.isArray(content.about_paragraphs)) setAboutParagraphs(content.about_paragraphs)
    }).catch(() => setStorageIssue('اطلاعات تماس و دربارهٔ ما دریافت نشد.'))
    try {
      const [response, categoryResponse] = await Promise.all([fetch('/products'), fetch('/product-categories')])
      if (!response.ok) throw new Error('Catalog unavailable')
      const options = categoryResponse.ok ? await categoryResponse.json() : CATEGORIES
      setCategories(options)
      setProducts(catalogEntries(await response.json(), options))
    } catch {
      setStorageIssue('ارتباط با فروشگاه برقرار نشد.')
    }
    try {
      await cartRequests.current.catch(() => {})
      const result = await fetch('/shop/cart', { cache: 'no-store' })
      if (!result.ok) throw new Error()
      const saved = await result.json()
      setStorageReady(true)
      setCart(sanitizeCart(saved?.items?.map(({ variantId, quantity }) => ({ productId: variantId, quantity }))))
    } catch {
      setStorageIssue('سبد خرید قابل خواندن نیست.')
    }
    setHydrated(true)
  }, [])

  const saveAdminForm = useCallback(async (path, method, action, payload) => {
    const result = await adminRequest(path, null, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Admin-Action': action },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    })
    if (!result) {
      logout()
      throw new Error('دوباره وارد پنل شوید.')
    }
    return result
  }, [logout])

  const updateContact = useCallback(async (form) => {
    const result = await saveAdminForm('/admin/api/storefront/contact', 'PUT', 'site', form)
    setContact(result.value)
  }, [saveAdminForm])

  const updateAboutParagraphs = useCallback(async (paragraphs) => {
    const result = await saveAdminForm('/admin/api/storefront/about', 'PUT', 'site', { paragraphs })
    setAboutParagraphs(result.value)
  }, [saveAdminForm])

  const addCategory = useCallback(async (label) => {
    const category = await saveAdminForm('/admin/api/product-categories', 'POST', 'product', { label })
    setCategories((current) => [...current, category])
    return category
  }, [saveAdminForm])

  const deleteCategory = useCallback(async (id) => {
    await saveAdminForm(`/admin/api/product-categories/${encodeURIComponent(id)}`, 'DELETE', 'product')
    await hydrate()
  }, [saveAdminForm, hydrate])

  const saveProductForm = useCallback(async (id, method, form) => {
    await saveAdminForm(id ? `/admin/api/products/${encodeURIComponent(id)}` : '/admin/api/products',
      method, 'product', form && { ...form, price: Number(form.price), stock: Number(form.stock),
        discountPercent: Number(form.discountPercent) })
    await hydrate()
  }, [saveAdminForm, hydrate])

  useEffect(() => {
    hydrate()
  }, [hydrate])

  const persist = useCallback((value) => {
    const items = value.map(({ productId, quantity }) => ({ variantId: productId, quantity }))
    const task = cartRequests.current.catch(() => {}).then(async () => {
      const response = await fetch('/shop/cart', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Store-Action': 'cart' },
        body: JSON.stringify({ items }),
      })
      if (!response.ok) throw new Error('سبد خرید ذخیره نشد.')
    })
    cartRequests.current = task
    task.catch(() => setStorageIssue('ذخیرهٔ سبد خرید در سرور انجام نشد.'))
    return task
  }, [])

  const addToCart = useCallback(
    (productId, quantity = 1) => {
      const product = products.find((item) => item.id === productId)
      if (!product || !storageReady) return false

      const max = product.stock ?? Number.POSITIVE_INFINITY
      if (max <= 0) return false

      const requested = Math.max(1, Math.floor(Number(quantity) || 1))
      const existing = cart.find((item) => item.productId === productId)
      let next

      if (existing) {
        const combined = Math.min(existing.quantity + requested, max)
        next = cart.map((item) =>
          item.productId === productId ? { ...item, quantity: combined } : item,
        )
      } else {
        next = [...cart, { productId, quantity: Math.min(requested, max) }]
      }

      setCart(next)
      persist(next)
      return true
    },
    [products, cart, persist, storageReady],
  )

  const updateCartQuantity = useCallback(
    (productId, quantity) => {
      const product = products.find((item) => item.id === productId)
      const max = product?.stock ?? Number.POSITIVE_INFINITY
      const nextQuantity = Math.floor(Number(quantity))

      if (!Number.isFinite(nextQuantity) || nextQuantity < 1) return
      const finalQuantity = Math.min(nextQuantity, max)
      const next = cart.map((item) =>
        item.productId === productId ? { ...item, quantity: finalQuantity } : item,
      )
      setCart(next)
      persist(next)
    },
    [products, cart, persist],
  )

  const removeFromCart = useCallback(
    (productId) => {
      const next = cart.filter((item) => item.productId !== productId)
      setCart(next)
      persist(next)
    },
    [cart, persist],
  )

  const clearCart = useCallback(() => {
    setCart([])
    return persist([])
  }, [persist])

  const cartItems = useMemo(
    () =>
      cart
        .map((item) => {
          const product = products.find((entry) => entry.id === item.productId)
          if (!product) return null
          return {
            ...item,
            product,
            lineTotal: product.price === null ? null : product.price * item.quantity,
          }
        })
        .filter(Boolean),
    [cart, products],
  )

  const cartSubtotal = useMemo(() => {
    if (cartItems.length === 0) return null
    if (cartItems.some((item) => item.lineTotal === null)) return null
    return cartItems.reduce((total, item) => total + item.lineTotal, 0)
  }, [cartItems])

  const cartCount = cartItems.reduce((total, item) => total + item.quantity, 0)

  const value = useMemo(
    () => ({
      hydrated,
      storageReady,
      storageIssue,
      products,
      categories,
      addCategory,
      deleteCategory,
      cart,
      cartItems,
      cartCount,
      cartSubtotal,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      contact,
      aboutParagraphs,
      siteContent,
      session: { authenticated, checking: checkingAdmin },
      login,
      logout,
      orders,
      orderPage,
      loadOrders,
      updateOrderStatus,
      markOrderShipped,
      updateContact,
      updateAboutParagraphs,
      saveProductForm,
      reload: hydrate,
    }),
    [
      hydrated,
      storageReady,
      storageIssue,
      products,
      categories,
      addCategory,
      deleteCategory,
      cart,
      cartItems,
      cartCount,
      cartSubtotal,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      contact,
      aboutParagraphs,
      siteContent,
      authenticated,
      checkingAdmin,
      login,
      logout,
      orders,
      orderPage,
      loadOrders,
      updateOrderStatus,
      markOrderShipped,
      updateContact,
      updateAboutParagraphs,
      saveProductForm,
      hydrate,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const context = useContext(StoreContext)
  if (!context) throw new Error('useStore must be used inside StoreProvider')
  return context
}
