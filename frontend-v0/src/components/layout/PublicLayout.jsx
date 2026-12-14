import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import PublicHeader from './PublicHeader'
import PublicFooter from './PublicFooter'
import AssistantLauncher from './AssistantLauncher'
import { useStore } from '../../context/StoreContext'

export default function PublicLayout() {
  const [assistantOpen, setAssistantOpen] = useState(false)
  const location = useLocation()
  const tint = useRef(null)

  useEffect(() => {
    const layer = tint.current
    if (!layer) return
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    let progress = 0
    let frame = 0
    let previous
    function update(time) {
      frame = 0
      if (preference.matches) {
        layer.style.removeProperty('--pink-progress')
        previous = undefined
        return
      }
      const target = Math.min(1, Math.max(0, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)))
      const delta = previous === undefined ? 16 : Math.min(48, time - previous)
      const remaining = target - progress
      progress = Math.abs(remaining) < 0.001 ? target : progress + remaining * (1 - Math.exp(-delta / 105))
      layer.style.setProperty('--pink-progress', progress)
      previous = progress === target ? undefined : time
      if (previous !== undefined) schedule()
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    preference.addEventListener('change', schedule)
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      preference.removeEventListener('change', schedule)
    }
  }, [location.pathname])
  const { storageIssue } = useStore()
  const closeAssistant = useCallback(() => setAssistantOpen(false), [])

  useEffect(() => {
    closeAssistant()
  }, [location.pathname, closeAssistant])

  return (
    <div className="public-shell">
      {import.meta.env.VITE_SCROLL_CAT_PREVIEW === '1' && <div ref={tint} className="site-pink-tint" aria-hidden="true" />}
      <PublicHeader onOpenAssistant={() => setAssistantOpen(true)} />
      <main id="main-content" className="site-main">
        {import.meta.env.VITE_YALDA_PROMOTION === '1' && location.pathname !== '/' && (
          <div className="yalda-page-background" aria-hidden="true">
            <span className="yalda-promotion__fruit" />
            <span className="yalda-promotion__fruit" />
          </div>
        )}
        {storageIssue && <p className="container" role="alert">{storageIssue}</p>}
        <Outlet />
      </main>
      <PublicFooter />
      <AssistantLauncher open={assistantOpen} onOpen={() => setAssistantOpen(true)} onClose={closeAssistant} />
    </div>
  )
}
