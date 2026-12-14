/**
 * Product records are added through the admin panel. This file only
 * defines the shape of a record and starts empty.
 *
 * Product shape:
 * {
 *   id: string,
 *   name: string,
 *   category: 'mascara' | 'lipgloss' | 'sunscreen' | 'blush',
 *   price: number | null,
 *   description: string,
 *   images: string[],
 *   specifications: [{ label: string, value: string }],
 *   usage: string,
 *   warnings: string,
 *   stock: number | null,
 *   createdAt: string,
 *   updatedAt: string,
 * }
 */
export const INITIAL_PRODUCTS = []

export const EMPTY_CONTACT = {
  phone: '',
  email: '',
  address: '',
  instagram: '',
  telegram: '',
  notes: '',
}

export const CONTACT_FIELDS = [
  { key: 'phone', label: 'شماره تماس', type: 'tel' },
  { key: 'email', label: 'ایمیل', type: 'email' },
  { key: 'address', label: 'آدرس', type: 'text' },
  { key: 'instagram', label: 'اینستاگرام', type: 'text' },
  { key: 'telegram', label: 'تلگرام', type: 'text' },
  { key: 'notes', label: 'توضیحات تکمیلی', type: 'textarea' },
]
