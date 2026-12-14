export default function Button({
  as: Component = 'button',
  variant = 'primary',
  size = 'md',
  icon: Icon,
  className = '',
  children,
  ...props
}) {
  return (
    <Component
      className={['btn', `btn--${variant}`, `btn--${size}`, className]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {Icon && <Icon size={18} aria-hidden="true" />}
      {children && <span>{children}</span>}
    </Component>
  )
}
