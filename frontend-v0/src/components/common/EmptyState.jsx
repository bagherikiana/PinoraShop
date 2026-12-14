import Mascot from './Mascot'

export default function EmptyState({
  title,
  description,
  mascot = null,
  action = null,
  compact = false,
}) {
  return (
    <div className={`empty-state${compact ? ' empty-state--compact' : ''}`}>
      {mascot && (
        <Mascot context={mascot} size={compact ? 'sm' : 'md'} className="empty-state__mascot" />
      )}
      <h3 className="empty-state__title">{title}</h3>
      {description && <p className="empty-state__description">{description}</p>}
      {action && <div className="empty-state__action">{action}</div>}
    </div>
  )
}
