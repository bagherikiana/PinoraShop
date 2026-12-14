import { MASCOTS } from '../../data/mascots'
import { useEffect, useRef } from 'react'

export default function Mascot({
  context = 'brandMoment',
  size = 'md',
  className = '',
  alt,
  eager = false,
}) {
  const mascot = MASCOTS[context] ?? MASCOTS.brandMoment
  const image = useRef(null)

  useEffect(() => {
    if (import.meta.env.VITE_SCROLL_CAT_PREVIEW !== '1' || context === 'hero') return
    const cat = image.current
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    let animation
    let frame = 0
    let visible = false
    function update() {
      frame = 0
      if (!animation || !visible) return
      const bounds = cat.getBoundingClientRect()
      // The untransformed position is recovered from the current animation matrix.
      const transform = getComputedStyle(cat).transform
      const y = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42
      const progress = Math.max(0, Math.min(1, (innerHeight - bounds.top + y) / (innerHeight + cat.offsetHeight)))
      animation.currentTime = progress * 1000
    }
    function schedule() {
      if (visible && !frame) frame = requestAnimationFrame(update)
    }
    function configure() {
      animation?.cancel()
      animation = null
      if (!preference.matches && cat.animate) {
        const distance = Math.min(24, Math.max(8, cat.offsetHeight * 0.13))
        animation = cat.animate([
          { transform: 'translateY(0)' },
          { transform: `translateY(${-distance}px) rotate(-5deg)` },
          { transform: `translateY(${distance / 3}px) rotate(4deg)` },
          { transform: 'translateY(0)' },
        ], { duration: 1000, fill: 'both', easing: 'ease-in-out' })
        animation.pause()
        animation.currentTime = 0
        schedule()
      }
    }
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule() })
    observer.observe(cat)
    cat.addEventListener('load', configure)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', configure)
    preference.addEventListener('change', configure)
    configure()
    return () => {
      observer.disconnect()
      cat.removeEventListener('load', configure)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', configure)
      preference.removeEventListener('change', configure)
      cancelAnimationFrame(frame)
      animation?.cancel()
    }
  }, [context, mascot.src])

  return (
    <img
      ref={image}
      src={mascot.src}
      alt={alt ?? mascot.alt}
      className={['mascot', `mascot--${size}`, className].filter(Boolean).join(' ')}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  )
}
