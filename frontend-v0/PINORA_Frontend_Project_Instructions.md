# PINORA Frontend Project — Implementation Instructions

## 1. Project Overview

Build a polished, responsive, Persian-language e-commerce frontend for
**PINORA (پینورا)**, a cosmetics brand.

**Brand slogan:** زیبایی امضای توست
**English slogan:** Beauty is your signature

**Project baseline:** Create a new React application in the current workspace; there is no existing React app to preserve.

**Technology and tooling:** Vite + React + JavaScript (JSX), no TypeScript; React Router; regular CSS with CSS variables; Lucide React icons; custom reusable components; npm package manager. Do not use Tailwind CSS or a heavy UI/component framework.

**Scope:** Build a complete, production-quality cosmetics shopping experience and a separate admin area. Do not introduce a backend, database, server-side API, payment gateway, or AI integration as part of this frontend work. Do not require the user to run commands or configure technical services to use the finished website beyond the normal development setup.

## 2. Important Project Constraints

-   Use React.js.
-   Build the entire customer-facing website in Persian with right-to-left (RTL) layout.
-   Build a separate admin panel that is not linked or exposed through the public website navigation.
-   Do not invent products, product records, prices, stock quantities, reviews, orders, sales figures, contact details, or other business information.
-   Do not insert placeholder products.
-   Use only the product information and assets actually supplied in the project.
-   The only product types currently specified by the owner are Mascara, Lipgloss, Sunscreen and Blush. These are categories, not permission to invent individual product records.
-   Prepare the product data structure and interfaces for owner-provided records.
-   If product information or assets have not yet been supplied, use honest empty states or clearly labelled content slots.
-   Until category-specific imagery is supplied, use tasteful text/icon-based cards for the four categories.
-   Do not alter the original mascot images. Use the files in the existing `mascot` folder exactly as supplied.
-   Do not add backend-dependent features disguised as real functionality.

## 3. Brand Identity

Brand personality: modern, stylish, friendly, trustworthy, playful and confident. Target audience: Iranian women aged 16–40. Prioritize clear navigation, authentic product imagery, complete product information, a simple shopping journey and a visually appealing interface.

The mascot is a fluffy white Persian cat with large eyes, long eyelashes, pink cheeks and a pink bow. Use suitable supplied images for the hero, assistant, empty cart, empty/error states, loading, success and small brand moments. Use original images without modification. The shopping assistant must display the mascot and use the exact Persian heading «از من بپرسید».

## 4. Colors and Typography

Use the brand palette consistently: Ivory `#FFF7F2`, Petal `#FBDDE3`, Blush `#EEA2B5`, Rose `#D96F8E`, Plum `#6B4652`. Neutral shades may be used for borders, disabled states and status indicators.

Fonts: Persian Estedad, English Poppins. Load the supplied font files locally with `@font-face`. Use Poppins for English brand text and Estedad for Persian content. Use the supplied logo from `logo/` as-is.

## 5. Visual Direction

Feminine and premium: elegant layouts, balanced whitespace, refined typography, soft blush and ivory surfaces with plum for contrast, subtle borders, restrained shadows and polished hover/focus states. Avoid childish styling, excessive gradients, crowded layouts and generic template looks. The mascot may be playful while the overall system stays premium.

## 6. Language, RTL and Persian Text Quality

-   The entire customer-facing website must be in Persian.
-   Use correct RTL direction at document and component levels.
-   Align navigation, forms, cards, menus, dialogs, tables and icons for RTL.
-   Use Persian digits (۰–۹) throughout the customer website and admin panel, including prices, counts, dates and messages. Keep technical LTR tokens such as email addresses, URLs and codes in their original form.
-   Use Persian punctuation and natural wording.
-   Apply zero-width non-joiner correctly where Persian orthography requires it, for example «می‌شود»، «محصولات آرایشی»، «به‌روز» and «فروشگاه‌ها».
-   Keep English brand text PINORA and the English slogan left-to-right where needed.
-   Wrap mixed Persian/English text, numbers, prices and codes appropriately.

## 6.1 Routing, Language Scope and Frontend State Decisions

Routes: `/`, `/products`, `/products/:id`, `/cart`, `/checkout`, `/order-tracking`, `/about`, `/contact`, `/admin`, `/admin/dashboard`, `/admin/products`, `/admin/orders`, `/admin/contact`.

The admin panel must be fully Persian and RTL, separate from public navigation.

Frontend persistence:

-   Persist the customer cart in `localStorage`.
-   Persist admin product add/edit/delete changes in `localStorage`.
-   Persist order-status changes in `localStorage`.
-   Keep customer cart data separate from admin data.
-   Handle unavailable storage, malformed stored JSON and empty storage without crashing the app.

Checkout and order tracking:

-   Successful checkout validation shows a confirmation screen.
-   The tracking page displays a status timeline for a matching order.
-   Never invent order or tracking information.

Admin login: use fixed credentials. Do not display them in the UI.

## 7. Public Customer Website

### 7.1 Homepage

Include only these sections: hero with brand name, slogan, supplied mascot and a call to action; four category cards; shopping assistant introduction with «از من بپرسید»; brand introduction based on personality only; exactly two short Persian testimonials; contact section; footer with useful navigation, supplied contact information, PINORA name and slogan. Do not add unrequested sections such as best sellers, new arrivals or promotions.

### 7.2 Product Listing

Browse available products, search, filter by the four categories, show clear product cards, navigate to detail pages, and provide honest empty states for no products or no matching results. Design loading and error states where appropriate.

### 7.3 Product Details

Display supplied product name, images, category, price, description, specifications, usage, warnings, stock and add-to-cart action. Hide unavailable fields or show a clear «اطلاعاتی ثبت نشده است» state. Do not invent missing details.

### 7.4 Shopping Cart

Add displayed products, change quantities, remove items, and show subtotal/total when prices are available. Provide a clear empty-cart state with a supplied mascot and paths to continue shopping and checkout. Persist the cart in `localStorage` so it survives refreshes in the same browser.

### 7.5 Checkout / Order Form

Create a Persian RTL order form with clearly labelled fields and frontend validation. Only request information necessary for the order flow. Do not invent delivery fees, payment methods or policies. After valid submission, show a polished success screen, plus clear validation and error states.

### 7.6 Order Tracking

Let customers enter a tracking code issued by the shipping system. Show a not-found message for unmatched codes. Design the timeline so it can display real order statuses when the backend is available.

## 8. Shopping Assistant UI

Create a polished chat interface featuring the supplied mascot and the exact heading «از من بپرسید». The assistant helps customers choose suitable products, recommends only supplied products, stays within the PINORA store, politely declines unrelated questions, and presents recommendations consistently with name, category, available details and a link to the detail page. Include clear loading, empty, interruption and failure states in Persian with retry actions.

Do not connect to an AI service or build an actual AI agent. Implement the chat UI with local responses based only on supplied product data. Do not fabricate product information. If no product data is available, show a helpful message explaining that product information has not yet been added.

## 9. Separate Admin Panel

Build a separate, information-dense admin interface that keeps the PINORA palette and typography. It must not be linked from public navigation.

### 9.1 Admin Login

Persian RTL login with username, password, show/hide control, required-field validation, and clear error and loading states. Do not display credentials in the UI.

### 9.2 Admin Dashboard

Overview cards for total orders, total products and total sales. Show empty/zero-data states when no data exists. Do not invent figures or charts.

### 9.3 Product Management

View, add, edit and delete products with confirmation, choose from the four categories, preview image URLs, and enter product information and specifications. Persist changes in `localStorage` and handle missing, invalid or unavailable storage gracefully. Do not prefill with invented records.

### 9.4 Order Management

Order list/table, details view, status controls and a clear empty state. Do not invent orders. Keep status changes clearly reflected in the order timeline.

### 9.5 Admin Navigation

Provide a clear RTL sidebar for داشبورد، مدیریت محصولات، سفارش‌ها، اطلاعات تماس و خروج, separate from public navigation.

## 10. Responsive Design and Accessibility

Work well on mobile, tablet and desktop. Use responsive layouts and appropriately sized typography, a mobile navigation pattern, usable cards and forms, and no horizontal overflow, especially in RTL and admin tables. Provide accessible labels, keyboard navigation, visible focus states and sufficient contrast. Do not rely on color alone for errors or statuses. Use descriptive alternative text for mascot and product images. Respect reduced-motion preferences.

## 11. UI States and Feedback

Use consistent Persian loading, empty, error, validation and success states across the website and admin panel. Show errors next to relevant fields, confirm only completed actions, and make unavailable actions visually clear. Avoid indefinite spinners and misleading messages.

## 12. Project Setup and Suggested React Structure

Initialize Vite + React + JavaScript (JSX) with npm. Use React Router, regular CSS/CSS variables and Lucide React. Organize reusable components and clear page modules:

```text
src/
  components/{common,layout,product,cart,assistant,forms,admin}/
  pages/
  data/
  hooks/
  context/
  styles/
  App.jsx
  main.jsx
```

Keep product data structures ready for owner-provided records, components reusable, layouts separate, and code readable. Do not add invented product entries to `products.js`.

## 13. Final Quality Checklist

-   [ ] Vite + React + JavaScript app initialized with npm.
-   [ ] React Router, plain CSS variables and Lucide React used; no TypeScript, Tailwind or heavy UI framework.
-   [ ] Public website and admin panel entirely Persian and RTL.
-   [ ] Persian digits used except for technical LTR tokens.
-   [ ] Persian ZWNJ usage and typography checked.
-   [ ] Estedad and Poppins used appropriately.
-   [ ] PINORA color palette applied consistently.
-   [ ] Feminine and premium design direction followed.
-   [ ] Supplied mascot images used without modification in the requested touchpoints.
-   [ ] Supplied logo used without recreation.
-   [ ] Fonts loaded locally.
-   [ ] Assistant heading is «از من بپرسید».
-   [ ] Homepage contains only the requested sections, including exactly two testimonials.
-   [ ] Four categories shown with text/icon cards until imagery is supplied.
-   [ ] No invented products, contact details, orders or sales data added.
-   [ ] Product listing, search, filtering and detail layouts implemented.
-   [ ] Cart interactions work and persist in `localStorage`.
-   [ ] Admin product and order-status changes persist in `localStorage`.
-   [ ] Admin login uses the specified credentials.
-   [ ] Checkout shows a confirmation screen.
-   [ ] Order tracking shows a status timeline for a matching order.
-   [ ] Admin panel is separate from public navigation.
-   [ ] Admin login, dashboard, product and order management layouts implemented.
-   [ ] Loading, empty, error, validation and success states designed in Persian.
-   [ ] Mobile, tablet and desktop layouts checked.
-   [ ] No backend, payment integration or AI service introduced.
-   [ ] All navigation links and interactive controls have meaningful behavior.
-   [ ] No dead buttons or misleading functionality remain.

## 14. Implementation Priority

1.  Inspect the workspace and confirm there is no existing React app to preserve.
2.  Inspect `mascot/`, `fonts/` and `logo/`; map supplied assets to suitable UI contexts.
3.  Initialize Vite + React + JavaScript with npm; install React Router and Lucide React.
4.  Establish the design system, local fonts, supplied logo, RTL foundations, Persian-digit formatting and shared layouts.
5.  Build the public homepage and responsive navigation, including exactly two testimonials.
6.  Build product listing, search/filter and product details ready for owner-provided records.
7.  Build the cart with `localStorage` persistence and a checkout confirmation screen.
8.  Build order tracking with a status timeline.
9.  Build the shopping assistant with product-data-only responses.
10. Build the separate Persian/RTL admin login and dashboard using the specified credentials.
11. Build product and order management with `localStorage` persistence.
12. Review Persian text, ZWNJ, digits, responsive behavior, accessibility and UI states.
13. Run the app and execute available checks. Fix errors and report exactly which checks passed. Do not claim browser testing unless it was actually performed.
