import type { Member } from './api'
import { withBase } from './base'

// Sprites 20×20 en pixel art, sources dans `web/assets-src/icons` (voir le README).
const SPRITES = new Set(['pc', 'mammoth', 'helmet', 'joint', 'parachute'])

// Taille affichée : toujours un multiple entier de 20, pour garder des pixels nets.
const SPRITE_PX = { sm: 20, md: 40, lg: 40 }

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
      {SPRITES.has(icon) ? (
        <img src={withBase(`/icons/${icon}.png`)} alt="" width={SPRITE_PX[size]} height={SPRITE_PX[size]} />
      ) : (
        '?'
      )}
    </span>
  )
}

/** Une pile d'icônes qui se chevauchent : ceux qui sont là, sans les absents. */
export function IconStack({ members, size = 'sm' }: { members: Member[]; size?: 'sm' | 'md' }) {
  return (
    <span className="icon-stack">
      {members.map((member) => (
        <MemberIcon key={member.id} icon={member.icon} name={member.name} size={size} />
      ))}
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
