// Emojis provisoires : les vraies icônes arrivent avec la V1.
const GLYPHS: Record<string, string> = {
  pc: '💻',
  mammoth: '🦣',
  helmet: '🏍️',
  grapes: '🍇',
  parachute: '🪂',
}

export function MemberIcon({ icon, name, size = 'md' }: { icon: string; name: string; size?: 'md' | 'lg' }) {
  return (
    <span className={`member-icon member-icon--${size}`} role="img" aria-label={name} title={name}>
      {GLYPHS[icon] ?? '❔'}
    </span>
  )
}
