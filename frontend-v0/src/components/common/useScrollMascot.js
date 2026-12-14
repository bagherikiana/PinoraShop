import { useEffect, useRef } from 'react'
import { createCatRig } from './catRig'

export default function useScrollMascot(enabled) {
  const section = useRef(null)

  useEffect(() => {
    if (!enabled) return
    const hero = section.current
    const cat = hero?.querySelector('.hero__mascot')
    if (!cat?.animate) return

    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    let animation
    let backdrop
    let frame = 0
    let draw
    let lastProgress
    let displayedProgress
    let lastTimestamp
    let alive = true
    const image = cat.querySelector('img')
    const canvas = cat.querySelector('canvas')
    const halo = hero.querySelector('.hero__halo')

    function targetProgress() {
      const bounds = hero.getBoundingClientRect()
      return bounds.height ? Math.min(1, Math.max(0, -bounds.top / bounds.height)) : 0
    }

    function paint(progress) {
      animation.currentTime = progress * 1000
      if (backdrop) backdrop.currentTime = animation.currentTime
      const visible = Boolean(draw && progress > 0 && progress < 1)
      if (visible && progress !== lastProgress) draw(progress)
      cat.toggleAttribute('data-rig-active', visible)
      lastProgress = progress
    }

    function update(timestamp) {
      frame = 0
      if (!animation) return
      const target = targetProgress()
      const elapsed = lastTimestamp === undefined ? 16 : Math.min(48, timestamp - lastTimestamp)
      const remainder = target - displayedProgress
      displayedProgress = Math.abs(remainder) <= 0.0007
        ? target
        : displayedProgress + remainder * (1 - Math.exp(-elapsed / 38))
      paint(displayedProgress)
      if (displayedProgress !== target) {
        lastTimestamp = timestamp
        schedule()
      } else {
        lastTimestamp = undefined
      }
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }

    function configure() {
      animation?.cancel()
      backdrop?.cancel()
      animation = null
      backdrop = null
      cat.removeAttribute('data-rig-active')
      if (preference.matches) return
      const sectionBounds = hero.getBoundingClientRect()
      const catBounds = cat.getBoundingClientRect()
      const contentBounds = hero.querySelector('.hero__content').getBoundingClientRect()
      const visualBounds = cat.parentElement.getBoundingClientRect()
      const stacked = contentBounds.top >= catBounds.bottom
      const clearance = (stacked ? contentBounds.top : Math.min(sectionBounds.bottom, visualBounds.bottom)) - catBounds.bottom
      const travel = Math.min(stacked ? 34 : 92, Math.max(0, clearance - 10))
      const stride = Math.max(0, Math.min(stacked ? 62 : 105, visualBounds.right - catBounds.right - 10))
      const keyframes = Array.from({ length: 81 }, (_, index) => {
        const progress = index / 80
        const envelope = Math.sin(progress * Math.PI)
        const step = Math.sin(progress * Math.PI * 8) * envelope
        const hop = step * step * (stacked ? 4 : 7)
        return {
          offset: progress,
          transform: `translate(${stride * progress}px, ${travel * progress - hop}px) rotate(${step * 1.15}deg)`,
        }
      })
      animation = cat.animate(
        keyframes,
        { duration: 1000, fill: 'both', easing: 'linear' },
      )
      animation.pause()
      if (halo?.animate) {
        backdrop = halo.animate([
          { transform: 'translate(0%, 0%) scale(1, 0.96)', opacity: 0.82 },
          { transform: 'translate(-8%, 2%) scale(1.22, 1.05)', opacity: 0.94, offset: 0.47 },
          { transform: 'translate(7%, 6%) scale(1.42, 1.05)', opacity: 0.78 },
        ], { duration: 1000, fill: 'both', easing: 'ease-in-out' })
        backdrop.pause()
      }
      displayedProgress = targetProgress()
      lastTimestamp = undefined
      lastProgress = undefined
      paint(displayedProgress)
    }

    const observer = new ResizeObserver(configure)
    observer.observe(hero)
    observer.observe(cat)
    window.addEventListener('scroll', schedule, { passive: true })
    preference.addEventListener('change', configure)
    configure()
    if (image && canvas) image.decode().then(() => {
      if (!alive) return
      draw = createCatRig(image, canvas)
      lastProgress = undefined
      schedule()
    }).catch(() => {})
    return () => {
      alive = false
      cat.removeAttribute('data-rig-active')
      observer.disconnect()
      window.removeEventListener('scroll', schedule)
      preference.removeEventListener('change', configure)
      cancelAnimationFrame(frame)
      animation?.cancel()
      backdrop?.cancel()
    }
  }, [enabled])

  return section
}
