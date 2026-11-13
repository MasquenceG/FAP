import type { Member } from './api'

// Emojis provisoires : les vraies icônes arrivent plus tard dans la V1.
const GLYPHS: Record<string, string> = {
  pc: '💻',
  mammoth: '🦣',
  helmet: '🏍️',
  grapes: '🍇',
  parachute: '🪂',
}

/** `on` : dispo ou oui. `maybe` : si besoin. `off` : pris ou non. `unknown` : pas de réponse. */
export type IconState = 'plain' | 'on' | 'maybe' | 'off' | 'unknown'

export function MemberIcon({
  icon,
  name,
  size = 'md',
  state = 'plain',
}: {
  icon: string
  name: string
  size?: 'sm' | 'md' | 'lg'
  state?: IconState
}) {
  return (
    <span
      className={`member-icon member-icon--${size} member-icon--${state}`}
      role="img"
      aria-label={name}
      title={name}
    >
      {GLYPHS[icon] ?? '❔'}
    </span>
  )
}

/** Une rangée d'icônes, une par membre, dans l'ordre du groupe. */
export function IconRow({ members, stateOf }: { members: Member[]; stateOf: (member: Member) => IconState }) {
  return (
    <span className="icon-row">
      {members.map((member) => (
        <MemberIcon key={member.id} icon={member.icon} name={member.name} size="sm" state={stateOf(member)} />
      ))}
    </span>
  )
}
