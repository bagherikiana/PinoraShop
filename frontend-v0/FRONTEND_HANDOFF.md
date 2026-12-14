# PINORA Frontend — Technical Handoff

This document explains how the frontend is built, how it is organized, what happens at runtime, and where backend integration should be introduced later. It is written for developers who will continue the project with Cursor.

---

## 1. Scope and current reality

This repository is a **frontend-only React application**.

- There is no server, database, API layer, payment gateway, shipping provider, or AI service.
- All mutable state is kept in the browser via `localStorage`.
- The admin "login" is a fixed credential check in the browser. It is not authentication or access control.
- The site does **not** generate order numbers, tracking codes, or any other customer-facing reference values. Tracking codes are expected to come from the shipping/backend system later.
- No network requests are made by application code. All images, fonts, and the logo are bundled locally.

Because of this, every "order", "product", "review", and "contact detail" in the current app is local to the browser that created it.

---

## 2. Stack and tooling

| Concern | Choice |
|---|---|
| Build tool | Vite 8 |
| UI library | React 19 (JavaScript/JSX only) |
| Routing | React Router DOM 7 |
| Icons | Lucide React |
| Styling | Plain CSS with custom properties in `src/styles/index.css` |
| Fonts | Local Estedad (Persian) and Poppins (English/Latin) files in `fonts/` |
| Package manager | npm |
| Entry HTML | `index.html` with `lang="fa"` and `dir="rtl"` |

Scripts in `package.json`:

- `npm run dev` — Vite dev server at `127.0.0.1:5173`
- `npm run build` — production output in `dist/`
- `npm run preview` — serves the built `dist/`

No TypeScript, Tailwind, UI framework, test runner, or linter is configured.

---

## 3. Bootstrap chain

Execution starts in this order:

1. `index.html`
   - Loads `/src/main.jsx` as a module.
   - Sets RTL direction, Persian language, viewport, theme color, description and title.
2. `src/main.jsx`
   - Creates the React root on `#root`.
   - Wraps the app in `React.StrictMode`, `BrowserRouter`, and `StoreProvider`.
   - Imports the global stylesheet.
3. `src/App.jsx`
   - Declares all routes.
   - Splits public and admin trees.
4. `src/context/StoreContext.jsx`
   - Hydrates localStorage state on mount.
   - Provides all shared state and actions via `useStore()`.

`React.StrictMode` causes effects to run twice in development; this is expected and does not affect production behavior.

---

## 4. Directory map

```text
D:\frontend
├─ index.html                 App shell and document metadata
├─ package.json               Dependencies and npm scripts
├─ vite.config.js             React plugin, dev host/port
├─ README.md                  Short setup guide
├─ FRONTEND_HANDOFF.md        This document
├─ PINORA_Frontend_Project_Instructions.md
├─ fonts/                     Estedad + Poppins TTF files and licenses
├─ logo/logo.png              Supplied PINORA logo
├─ mascot/                    Nine supplied PNG mascot images
├─ public/robots.txt          Static public file copied to dist
├─ dist/                      Production build output (generated)
└─ src/
   ├─ main.jsx                React entry point
   ├─ App.jsx                 Route definitions
   ├─ styles/index.css        All styling, design tokens, media queries
   ├─ context/
   │  └─ StoreContext.jsx     Global state, persistence, all domain actions
   ├─ lib/
   │  ├─ format.js            Persian digits, prices, dates, URL validation
   │  └─ storage.js           localStorage keys and safe read/write helpers
   ├─ data/
   │  ├─ about.js             Default About paragraphs
   │  ├─ categories.js        Four fixed product categories + label helpers
   │  ├─ mascots.js           Image imports and context-to-image mapping
   │  ├─ orderStatuses.js     Four status ids/labels + index helper
   │  ├─ products.js          Empty product list, contact schema/fields
   │  └─ testimonials.js      Two short customer comments
   ├─ components/
   │  ├─ common/              Button, Field, Mascot, EmptyState, StateBlock,
   │  │                       SectionHeading, ConfirmDialog
   │  ├─ layout/              Public and admin shells, header, footer,
   │  │                       sidebar, route guard, assistant launcher
   │  ├─ product/             Category cards, product cards, filters, gallery
   │  ├─ cart/                Cart item row and summary panel
   │  └─ assistant/           AssistantChat UI and local reply engine
   └─ pages/
      ├─ HomePage.jsx
      ├─ ProductsPage.jsx
      ├─ ProductDetailsPage.jsx
      ├─ CartPage.jsx
      ├─ CheckoutPage.jsx
      ├─ OrderTrackingPage.jsx
      ├─ AboutPage.jsx
      ├─ ContactPage.jsx
      ├─ NotFoundPage.jsx
      └─ admin/
         ├─ AdminLoginPage.jsx
         ├─ AdminDashboardPage.jsx
         ├─ AdminProductsPage.jsx
         ├─ AdminOrdersPage.jsx
         ├─ AdminContactPage.jsx
         └─ AdminAboutPage.jsx
```

---

## 5. Routing

Defined in `src/App.jsx`.

### Public routes

Rendered inside `PublicLayout` (header + main + footer + assistant launcher).

| Path | Page | Notes |
|---|---|---|
| `/` | `HomePage` | Homepage sections |
| `/products` | `ProductsPage` | Search and category filtering |
| `/products/:id` | `ProductDetailsPage` | Looks up a product by id from store |
| `/cart` | `CartPage` | Cart state from store |
| `/checkout` | `CheckoutPage` | Order form and success screen |
| `/order-tracking` | `OrderTrackingPage` | Standalone tracking UI |
| `/about` | `AboutPage` | About content from store |
| `/contact` | `ContactPage` | Contact info from store |
| `*` | `NotFoundPage` | Catch-all |

### Admin routes

`/admin` renders `AdminLoginPage` directly. Protected routes are wrapped by `AdminRouteGate`, which waits for hydration and redirects unauthenticated users back to `/admin`, preserving the attempted path in router location state.

| Path | Page |
|---|---|
| `/admin` | Login |
| `/admin/dashboard` | Overview cards and latest orders |
| `/admin/products` | Product CRUD |
| `/admin/orders` | Order list and status controls |
| `/admin/contact` | Contact information editor |
| `/admin/about` | About paragraph editor |

The admin panel is not linked from public navigation. Its only entry point is the `/admin` URL.

---

## 6. Layout components

### PublicLayout

`src/components/layout/PublicLayout.jsx`

- Renders `PublicHeader`, `<main id="main-content">` with `<Outlet />`, `PublicFooter`, and `AssistantLauncher`.
- Owns the `assistantOpen` boolean.
- Closes the assistant drawer on route changes.

### PublicHeader

`src/components/layout/PublicHeader.jsx`

- Big RTL header with logo link, large Persian wordmark «پینورا» on the left, nav links, cart icon with Persian count badge, and mobile menu toggle.
- All five nav links use `NavLink` and the same `is-active` class. Underline and color come from `.site-nav__link.is-active` in CSS.
- Home and the two content pages use `end: true`; products stays active on nested product detail routes.

### PublicFooter

- Brand wordmark: logo centered above «PINORA», slogan and English slogan.
- Quick links, contact information from `useStore().contact` (only non-empty fields), and footer mascot.
- Footer mascot position is CSS-controlled: top-left on laptop/tablet, bottom-left under the 780px breakpoint.

### AdminLayout / AdminSidebar

- Two-column RTL admin shell: sidebar + main area.
- Sidebar links: dashboard, products, orders, contact, about, logout.
- `logout()` clears the session from state and localStorage, then navigates to `/admin`.

### AssistantLauncher

- Floating launcher button when the drawer is closed.
- Drawer is a `role="dialog"` with `aria-modal`, closes on backdrop click or Escape.
- Renders `AssistantChat` in `compact` mode.

---

## 7. State management — StoreContext

`src/context/StoreContext.jsx` is the single source of truth. Every page and most components read it through `useStore()`.

### State fields

| Field | Initial value | Meaning |
|---|---|---|
| `hydrated` | `false` | Whether localStorage hydration has completed |
| `storageReady` | `true` | Whether localStorage is usable |
| `storageIssue` | `''` | Persian message when storage fails or data was malformed |
| `products` | `INITIAL_PRODUCTS` (`[]`) | Product catalog |
| `cart` | `[]` | Cart rows: `{ productId, quantity }` |
| `orders` | `[]` | Orders created in checkout |
| `contact` | `EMPTY_CONTACT` | Six contact string fields |
| `aboutParagraphs` | `DEFAULT_ABOUT_PARAGRAPHS` | Editable About text blocks |
| `session` | `{ authenticated: false }` | Browser-only admin session |

### Hydration

On mount, `hydrate()`:

1. Probes localStorage with `storageIsAvailable()`.
2. If unavailable: sets `storageReady = false`, sets a Persian issue message, marks hydrated, and returns. State stays at defaults.
3. If available: reads every key with `readStored()`, which JSON-parses and returns `{ value, error }`. Malformed JSON is removed and reported.
4. Runs each sanitizer before setting state:
   - `sanitizeProducts`: keeps objects with string `id` and `name`.
   - `sanitizeCart`: keeps valid `productId` and finite quantity, clamps to at least 1.
   - `sanitizeOrders`: keeps objects with string `createdAt` and array `items`.
   - `sanitizeContact`: copies only known keys that are strings.
   - `sanitizeAboutParagraphs`: keeps trimmed non-empty strings, falls back to defaults.
5. Session is restored only when the stored object has `authenticated === true`.
6. Sets `hydrated = true`.

### Actions

| Action | Behavior |
|---|---|
| `addProduct(input)` | Normalizes input, prepends product, persists product list |
| `updateProduct(id, input)` | Normalizes with existing id/timestamps, replaces product, persists |
| `deleteProduct(id)` | Removes product, also removes it from cart, persists both |
| `addToCart(productId, qty)` | Checks product and stock; merges quantities up to stock; persists cart |
| `updateCartQuantity(productId, qty)` | Clamps to stock or infinity, persists cart |
| `removeFromCart(productId)` | Removes row, persists cart |
| `clearCart()` | Empties cart, persists |
| `createOrder(customer)` | Builds order from `cartItems`, persists order, clears cart |
| `updateOrderStatus(createdAt, status)` | Validates status id, updates matching order by `createdAt`, persists |
| `updateContact(input)` | Sanitizes and persists contact |
| `updateAboutParagraphs(paragraphs)` | Sanitizes and persists About paragraphs |
| `login(username, password)` | Compares against `ADMIN_CREDENTIALS`, persists session |
| `logout()` | Clears session in state and storage |
| `reload` | Alias for `hydrate()`; used by assistant retry |

### Derived values

- `cartItems`: cart rows joined to current products; drops rows whose product no longer exists; adds `lineTotal: null` when price is null.
- `cartSubtotal`: `null` if cart is empty or any line has no price; otherwise sum of line totals.
- `cartCount`: sum of quantities, used for the header badge.

All actions use `persist(key, value)`, which calls `writeStored()`. If the write fails, `storageReady` becomes false and a Persian issue message is set.

### Product normalization

`normalizeProduct()` (in StoreContext) enforces the product shape:

- `id`: existing id, input id, or generated `product-...` id
- `name`: trimmed string
- `category`: one of the four category ids, defaulting to the first
- `price`: non-negative finite number or `null`
- `stock`: non-negative integer or `null`
- `images`: only valid `http:`/`https:` URLs
- `specifications`: array of non-empty `{ label, value }`
- `description`, `usage`, `warnings`: trimmed strings
- `createdAt` / `updatedAt`: ISO timestamps

---

## 8. localStorage contract

Keys are centralized in `src/lib/storage.js` under `STORAGE_KEYS`.

| Key | Value shape | Writer(s) |
|---|---|---|
| `pinora.customer.cart.v1` | `[{ productId: string, quantity: number }]` | Cart actions |
| `pinora.admin.products.v1` | `Product[]` (shape above) | Admin products page |
| `pinora.admin.orders.v1` | `Order[]` (shape below) | Checkout, admin order status |
| `pinora.admin.contact.v1` | `{ phone, email, address, instagram, telegram, notes }` | Admin contact page |
| `pinora.admin.about.v1` | `string[]` of paragraphs | Admin about page |
| `pinora.admin.session.v1` | `{ authenticated: boolean }` | Login/logout |
| `pinora.customer.reviews.v1` | `[{ id, name, comment }]` | HomePage review form (local constant `REVIEWS_KEY`) |

Order object shape:

```js
{
  customer: { name: string, phone: string, email: string },
  items: [{ productId, name, quantity, price }],
  total: number | null,
  status: 'submitted' | 'reviewing' | 'preparing' | 'delivered',
  createdAt: string // ISO; also used as the local identity for status updates
}
```

Note: orders intentionally have **no reference/tracking code**. Backend integration will introduce one and should replace the `createdAt`-based identity with a real order id.

`storage.js` also exports:

- `storageIsAvailable()` — probe write/remove
- `readStored(key, fallback)` — parse with fallback and malformed detection
- `writeStored(key, value)` — JSON stringify
- `removeStored(key)`
- `createId(prefix)` — random local id generator used for products and reviews

---

## 9. Data modules

### `data/categories.js`

Four fixed categories:

| id | Persian | English |
|---|---|---|
| `mascara` | ریمل | Mascara |
| `lipgloss` | لیپگلاس | Lipgloss |
| `sunscreen` | ضدآفتاب | Sunscreen |
| `blush` | رژگونه | Blush |

Helpers: `getCategory(id)`, `getCategoryLabel(id)`.

### `data/products.js`

- `INITIAL_PRODUCTS = []` — catalog starts empty.
- `EMPTY_CONTACT` — six empty string fields.
- `CONTACT_FIELDS` — field definitions used by the admin contact form.

### `data/about.js`

- `DEFAULT_ABOUT_PARAGRAPHS` — two default Persian paragraphs used when no `about` value is stored.

### `data/testimonials.js`

- Two customer comments with ids and first names. Displayed on the homepage before any locally submitted reviews.

### `data/orderStatuses.js`

- Four statuses with ids and Persian labels. Descriptions are intentionally empty strings.
- `getStatusIndex(status)` maps an id to timeline position.
- `getStatusLabel(status)` returns its label.

### `data/mascots.js`

Imports all nine PNG files from `mascot/` and maps contexts to images:

| Context | File | Used in |
|---|---|---|
| `hero` | `mascot_happy.png` | Homepage hero |
| `assistant` | `mascot_curious.png` | Assistant chat header |
| `emptyCart` | `mascot_sleeping.png` | Empty cart states |
| `empty` | `mascot_annoyed.png` | No products, missing product, 404, tracking not-found |
| `contact` | `mascot_daydream.png` | Homepage and `/contact` contact sections |
| `loading` | `mascot_cosmetics.png` | `LoadingBlock` |
| `about` | `mascot_cosmetics.png` | About sections |
| `error` | `mascot_annoyed.png` | `ErrorBlock` component |
| `success` | `mascot_excited.png` | Checkout success |
| `tracking` | `mascot_winking.png` | Tracking intro and found-result states |
| `footer` | `mascot_cool.png` | Footer |

`components/common/Mascot.jsx` resolves a context to the image, applies size classes, alt text, lazy loading (except `eager`), and async decoding.

---

## 10. Public flows in detail

### Homepage (`HomePage.jsx`)

Sections in order:

1. Hero — slogan, CTA to products, happy mascot.
2. Categories — four icon/text cards from `CATEGORIES`.
3. Assistant — `AssistantChat` plus notes list.
4. About — mascot, heading, editable paragraphs from `aboutParagraphs`, fixed slogan.
5. Testimonials — locally stored reviews first, then the two constants.
   - Shows only two comments initially.
   - «بیشتر» appears only when there are more than two and expands the list.
   - The add-review form is always visible; it stores a review in `pinora.customer.reviews.v1`.
6. Contact — heading and contact entries from `useStore().contact`, plus daydream mascot.
7. Footer — rendered by `PublicLayout`.

### Product listing (`ProductsPage.jsx`)

- Reads `products` from store.
- Local state: `query` and `activeCategory`.
- Filters by name substring (normalized) and category id.
- Uses `ProductFilters` for search input, category chips and result count.
- Renders `ProductCard` grid or `EmptyState` with annoyed mascot.
- Uses `LoadingBlock` while `hydrated` is false.

### Product details (`ProductDetailsPage.jsx`)

- Finds product by `:id` route param.
- Shows gallery (`ProductGallery`), name, category, price, description, stock, specifications, usage, warnings.
- Missing fields render a clear «اطلاعاتی ثبت نشده است» style message.
- Add-to-cart button is disabled when `stock === 0`.
- Unknown id renders an empty state with annoyed mascot.

### Cart (`CartPage.jsx` and cart components)

- `CartItem` shows product image/fallback, name, price, quantity controls and remove button.
- `CartSummary` shows item count and subtotal; subtotal is hidden when any line has no price.
- All mutations go through store actions and are persisted.

### Checkout (`CheckoutPage.jsx`)

- Fields: name, phone, email.
- Validation:
  - name: at least 2 characters
  - phone: 8–15 digits after stripping non-digits
  - email: simple regex
- On submit: `createOrder(form)` stores the order and clears the cart.
- Success screen:
  - excited mascot, confirmation icon, «سفارش ثبت شد»
  - no code/reference is displayed
  - links to `/order-tracking` and `/products`
- No payment step and no delivery promise exist.

### Order tracking (`OrderTrackingPage.jsx`)

- Standalone UI; it does not read orders from the store.
- Input «کد پیگیری» with a submit button «بررسی کد».
- Before submit: intro with winking mascot and text explaining the code is issued by the shipping system.
- After submit: always shows not-found state with annoyed mascot, a status timeline with no active stage, and a link back to products.
- This is intentional: code issuance and lookup belong to the backend work planned later.

### About and Contact pages

- `AboutPage.jsx`: mascot, heading, `aboutParagraphs` from store, slogan.
- `ContactPage.jsx`: mascot and contact list from store; renders nothing in the list when no contact fields are filled.

### Assistant (`AssistantChat.jsx`)

No AI, no network, no backend. It is a deterministic local reply engine:

1. User submits text (input or suggestion chip).
2. Message is added to local React state, input cleared, `pending = true`.
3. A 650 ms `setTimeout` simulates response latency and renders typing dots.
4. If `storageReady` is false, it pushes the service-error message and a retry button.
5. Otherwise `buildReply(text, products)` runs:
   - text is lowercased and stripped of spaces, ZWNJ and diacritics
   - greeting pattern → greeting
   - «ویژگی»/«مشخصات» → up to four products with their specifications
   - category match (Persian or English label) → up to four products in that category
   - general shopping keywords → up to four products
   - anything else → scope reminder
6. Stop button clears the timer and appends «پاسخ متوقف شد…».
7. Retry removes the last message and re-sends `lastPrompt`, or calls `reload()` if storage is unavailable.
8. Messages are component state only; a route change or refresh clears them.
9. Product suggestion links point to `/products/:id`.

---

## 11. Admin flows in detail

### Login

- `AdminLoginPage.jsx` uses `login(username, password)` from the store.
- Credentials are defined as `ADMIN_CREDENTIALS` inside `StoreContext.jsx` and are not rendered in the UI.
- On success, navigates to the attempted route (from router location state) or `/admin/dashboard`.
- Failure shows a generic Persian error. A 450 ms timer gives a loading state.
- `AdminRouteGate` protects all `/admin/*` routes except `/admin` itself.

### Dashboard

- Cards: order count, product count, total sales.
- `totalSales` sums non-null order totals; if none are priced, shows «فروشی ثبت نشده است».
- Empty state when no orders; otherwise last five orders with name and total.
- Shortcut buttons to products, orders, contact and about.

### Product management

- Form fields: name, category, price, stock, description, usage, warnings, images, specifications.
- Validation: name ≥ 2 chars, price non-negative number, stock non-negative integer.
- Image URLs are validated with `isLikelyUrl()` and previewed inline.
- Specifications are `{ label, value }` pairs added from a sub-form.
- Table lists products with category, price, stock, edit and delete buttons.
- Delete uses `ConfirmDialog`.
- Edit pre-fills the form and preserves the original id/timestamps via `normalizeProduct`.

### Order management

- Table columns: name, date, amount, status, details.
- Status `<select>` calls `updateOrderStatus(order.createdAt, status)`.
- Expanded row shows customer phone/email, items and the four-stage status list.
- Empty state when no orders.

### Contact editor

- Six fields from `CONTACT_FIELDS`.
- Save calls `updateContact(form)`.
- Public homepage and footer read the same store value.

### About editor

- `/admin/about` manages `aboutParagraphs`.
- Each paragraph is a textarea with a remove button.
- «افزودن متن» appends an empty paragraph.
- Save calls `updateAboutParagraphs(paragraphs)`, which trims and drops empty entries.
- The heading, mascot and slogan are fixed in code; only paragraph text is editable.

---

## 12. Formatting and RTL

`src/lib/format.js`:

- `toPersianDigits(value)` maps `0-9` to `۰-۹`.
- `formatNumber` uses `Intl.NumberFormat('fa-IR')` then Persian digits.
- `formatPrice` appends «تومان» or returns «قیمت ثبت نشده است».
- `formatDate` uses `Intl.DateTimeFormat('fa-IR')` with year/month/day.
- `isLikelyUrl` accepts only http/https URLs.

Document direction is RTL (`index.html` and CSS `html { direction: rtl }`). Technical LTR tokens (email, codes, URLs, English brand text) use `.latin` and `dir="ltr"` where needed.

---

## 13. Styling system

`src/styles/index.css` is a single global stylesheet.

Design tokens in `:root`:

- `--ivory #fff7f2`, `--petal #fbdee3`, `--blush #eea2b5`, `--rose #d96f8e`
- `--rose-text #9c4663` — accessible text variant of rose
- `--plum #6b4652`, `--plum-soft #7a5763`, `--muted #785460`
- `--border`, `--white`, `--danger`, `--success`
- shadows, radii, and font stacks

Conventions:

- Reusable primitives: `.btn`, `.field`, `.input`, `.card`, `.chip`, `.icon-button`, `.section-heading`, `.empty-state`, `.notice`.
- BEM-like page classes: `.hero__inner`, `.product-card__media`, `.admin-page__header`, etc.
- RTL-aware properties: `inset-inline`, `margin-inline-start`, `padding-inline-start`.
- Breakpoints: 1024px, 780px, 520px.
- `prefers-reduced-motion` reduces animations and transitions.
- Focus states use `:focus-visible` with a rose outline.

Fonts are loaded with `@font-face` from `../../fonts/...` relative to the stylesheet. Estedad is a variable font (100–900); Poppins is loaded in 400/500/600/700.

---

## 14. Assets

- `logo/logo.png` — imported in `PublicHeader.jsx` and `PublicFooter.jsx`.
- `mascot/*.png` — imported only in `src/data/mascots.js`.
- `fonts/` — loaded by CSS only.
- No runtime fetching of assets from external URLs. Product images entered in admin are remote URLs supplied by the admin user and rendered by the browser.

If an asset filename changes, update the corresponding import. Vite hashes and bundles these files during build.

---

## 15. Backend integration seams

When the backend is introduced, replace these frontend-owned behaviors:

| Current seam | Replacement point |
|---|---|
| `products` from localStorage | Fetch product catalog from API; keep `Product` shape in `data/products.js` as the contract |
| Cart in localStorage | Keep local cart or sync to authenticated user cart |
| `createOrder()` local order object | POST to order endpoint; receive real order id/reference |
| No generated tracking code | Store backend tracking code on order and let tracking page query API |
| `OrderTrackingPage` always-not-found | Replace with real lookup using the backend code |
| `updateOrderStatus()` by `createdAt` | Use backend order id and PATCH status |
| Fixed `ADMIN_CREDENTIALS` / `session` | Real auth, token storage, route guards |
| Contact and About from localStorage | CMS/content endpoints; keep the same store-facing API |
| Reviews in `pinora.customer.reviews.v1` | Review API; keep the `{ id, name, comment }` shape |
| Assistant local `buildReply()` | Optional AI/service layer; keep the UI contract (`{ text, products }`) |

A good migration strategy is to keep `useStore()` as the facade: replace internals with API calls while leaving components unchanged.

---

## 16. Known constraints and gotchas

- `localStorage` is per browser and per origin; no data is shared between users.
- Nothing is backed up. Clearing site data resets the app to defaults.
- Admin credentials are hard-coded in the bundle; never treat them as secure.
- Orders have no public identifier. Admin status updates match on `createdAt`, so two orders created in the same millisecond would collide. Use a real id when the backend arrives.
- The assistant never invents products; with an empty catalog it returns "no product data" messages.
- The tracking page intentionally does no local lookup.
- `storageReady === false` affects assistant error states and persistence warnings; the rest of the UI still renders defaults.
- Product images are remote URLs only; there is no upload/storage service.

---

## 17. Verification performed

- `npm run build` passes with no errors.
- Browser checks covered all public and admin routes: no console errors, no broken images, no horizontal overflow.
- Verified flows: product creation → cart → checkout → admin order status → tracking UI; assistant reply/stop/retry; review submit; contact and About editing.
- Lighthouse on the homepage: 100 accessibility, 100 best practices, 100 SEO.
- Test browser data was cleared after verification.

Run a fresh check with:

```bash
npm install
npm run build
npm run preview
```
