import { useEffect } from 'react'
import { MessageCircle, X } from 'lucide-react'
import AssistantChat from '../assistant/AssistantChat'

export default function AssistantLauncher({ open, onOpen, onClose }) {
  useEffect(() => {
    if (!open) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  return (
    <>
      {!open && (
        <button
          type="button"
          className="assistant-launcher"
          onClick={onOpen}
          aria-label="باز کردن دستیار خرید از من بپرسید"
        >
          <MessageCircle size={22} aria-hidden="true" />
          <span>از من بپرسید</span>
        </button>
      )}

      {open && (
        <div className="assistant-drawer-backdrop" onMouseDown={onClose}>
          <aside
            className="assistant-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="دستیار خرید پینورا"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="icon-button assistant-drawer__close"
              onClick={onClose}
              aria-label="بستن دستیار"
            >
              <X size={18} aria-hidden="true" />
            </button>
            <AssistantChat compact />
          </aside>
        </div>
      )}
    </>
  )
}
