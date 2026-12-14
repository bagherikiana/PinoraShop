import { Brush, Droplet, Eye, Package, SprayCan, Sun } from 'lucide-react'

const ICONS = {
  mascara: Eye,
  lipgloss: Droplet,
  sunscreen: Sun,
  blush: Brush,
}

export default function CategoryIcon({ category, label, size = 26 }) {
  const name = label?.replace(/[\s\u200c-]/g, '').toLowerCase() ?? ''
  const Icon = ICONS[category] ?? (/بادیمیست|اسپری|bodymist|spray/.test(name) ? SprayCan : Package)
  return <Icon size={size} strokeWidth={1.7} aria-hidden="true" />
}
