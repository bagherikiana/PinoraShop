import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: '/store/',
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: Object.fromEntries(
      ['/products', '/product-categories', '/shop', '/account', '/auth', '/checkout', '/admin', '/site']
        .map((path) => [path, 'http://127.0.0.1:8000']),
    ),
  },
})
