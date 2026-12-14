export const CATEGORIES = [
  { id: 'mascara', label: 'ریمل', english: 'Mascara' },
  { id: 'lipgloss', label: 'لیپ‌گلاس', english: 'Lipgloss' },
  { id: 'sunscreen', label: 'ضدآفتاب', english: 'Sunscreen' },
  { id: 'blush', label: 'رژگونه', english: 'Blush' },
]

export function getCategory(id) {
  return CATEGORIES.find((category) => category.id === id) ?? null
}

export function getCategoryLabel(id) {
  return getCategory(id)?.label ?? 'دسته‌بندی ثبت نشده است'
}
