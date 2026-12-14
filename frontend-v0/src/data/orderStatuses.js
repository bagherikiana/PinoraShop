export const ORDER_STATUSES = [
  { id: 'submitted', label: 'ثبت شده', description: '' },
  { id: 'reviewing', label: 'در حال بررسی', description: '' },
  { id: 'preparing', label: 'آماده ارسال', description: '' },
  { id: 'delivered', label: 'تحویل داده شده', description: '' },
]

export function getStatusIndex(status) {
  const index = ORDER_STATUSES.findIndex((item) => item.id === status)
  return index === -1 ? 0 : index
}

export function getStatusLabel(status) {
  return ORDER_STATUSES[getStatusIndex(status)].label
}
