import { useEffect, useRef, useState, type FormEvent } from 'react'
import { withBase } from '../base'
import { GroupHeader } from '../GroupHeader'
import { MemberIcon } from '../MemberIcon'
import { useSession } from '../session-context'
import { drawIndex, drawUnit, finalRotation, labelPoint, MAX_CHOICES, MAX_LABEL, MIN_CHOICES, slicePath, sliceTone } from '../wheel'

// 288 px : la roue s'affiche à sa taille réelle, les icônes de 20 px restent donc nettes.
const SIZE = 288
const CENTER = SIZE / 2
const RADIUS = 134
const SPIN_MS = 5000
const TURNS = 5

interface Choice {
  key: string
  label: string
  /** Pour un membre : son icône. */
  icon?: string
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** La roue de décision : qui paie, qui conduit, quelle pizza. Tout se passe dans le navigateur. */
export function RouePage() {
  const { members } = useSession()
  const [excluded, setExcluded] = useState<number[]>([])
  const [custom, setCustom] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [rotation, setRotation] = useState(0)
  const [spinning, setSpinning] = useState(false)
  const [winner, setWinner] = useState<Choice | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const choices: Choice[] = [
    ...members.filter((m) => !excluded.includes(m.id)).map((m) => ({ key: `m${m.id}`, label: m.name, icon: m.icon })),
    ...custom.map((label, i) => ({ key: `c${i}`, label })),
  ]
  const full = choices.length >= MAX_CHOICES
  const ready = choices.length >= MIN_CHOICES

  // Changer la liste change la roue : l'ancien résultat n'a plus de sens.
  function edit(change: () => void) {
    if (spinning) return
    change()
    setWinner(null)
  }

  function spin() {
    const index = drawIndex(choices.length)
    const next = finalRotation(rotation, index, choices.length, TURNS, drawUnit() * 2 - 1)
    setWinner(null)
    setRotation(next)

    if (prefersReducedMotion()) {
      setWinner(choices[index])
      return
    }

    setSpinning(true)
    timer.current = window.setTimeout(() => {
      setSpinning(false)
      setWinner(choices[index])
    }, SPIN_MS)
  }

  function addCustom(event: FormEvent) {
    event.preventDefault()
    const label = draft.trim()
    if (label === '' || full) return
    edit(() => setCustom([...custom, label]))
    setDraft('')
  }

  return (
    <>
      <GroupHeader title="la roue." />

      <section className="card wheel">
        <div className="wheel__stage">
          <svg className="wheel__svg" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`Roue de ${choices.length} choix`}>
            <g
              className="wheel__disc"
              style={{
                transform: `rotate(${rotation}deg)`,
                transformOrigin: `${CENTER}px ${CENTER}px`,
                transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.65, 0.12, 1)` : 'none',
              }}
            >
              {choices.map((choice, i) => (
                <Slice key={choice.key} choice={choice} index={i} count={choices.length} />
              ))}
            </g>
            <circle className="wheel__hub" cx={CENTER} cy={CENTER} r={14} />
            <path className="wheel__arrow" d={`M${CENTER - 14} 2 L${CENTER + 14} 2 L${CENTER} 30 Z`} />
          </svg>
        </div>

        <button type="button" className="button button--primary" disabled={!ready || spinning} onClick={spin}>
          {spinning ? 'Ça tourne…' : 'Lancer la roue'}
        </button>
        {!ready && <p className="muted">Il faut au moins {MIN_CHOICES} choix pour lancer la roue.</p>}

        <div className="wheel__result" role="status" aria-live="polite">
          {winner && (
            <>
              <span className="muted">Le sort a parlé :</span>
              <strong className="headline">
                {winner.icon && <MemberIcon icon={winner.icon} name={winner.label} size="lg" />} {winner.label}
              </strong>
            </>
          )}
        </div>
      </section>

      <section className="card">
        <h3>Les choix</h3>
        {members.map((member) => (
          <label key={member.id} className="check-row">
            <input
              type="checkbox"
              checked={!excluded.includes(member.id)}
              disabled={spinning || (excluded.includes(member.id) && full)}
              onChange={(event) => edit(() => setExcluded(event.target.checked ? excluded.filter((id) => id !== member.id) : [...excluded, member.id]))}
            />
            <MemberIcon icon={member.icon} name={member.name} size="sm" />
            <span>{member.name}</span>
          </label>
        ))}
        {custom.map((label, i) => (
          <div key={`${label}-${i}`} className="row">
            <span className="row__label">{label}</span>
            <button type="button" className="button button--small button--danger" aria-label={`Retirer ${label}`} disabled={spinning} onClick={() => edit(() => setCustom(custom.filter((_, j) => j !== i)))}>
              ×
            </button>
          </div>
        ))}

        <form className="row" onSubmit={addCustom}>
          <input aria-label="Ajouter un choix" placeholder="Margherita, la 4 fromages…" value={draft} maxLength={MAX_LABEL} disabled={full || spinning} onChange={(event) => setDraft(event.target.value)} />
          <button type="submit" className="button button--small" disabled={draft.trim() === '' || full || spinning}>
            Ajouter
          </button>
        </form>
        <small className="muted">
          {choices.length} choix sur {MAX_CHOICES} au plus.
        </small>
      </section>
    </>
  )
}

function Slice({ choice, index, count }: { choice: Choice; index: number; count: number }) {
  const tone = sliceTone(index, count)
  // Le texte se rapproche du centre quand une icône occupe le bout de la part.
  const text = labelPoint(CENTER, CENTER, RADIUS * (choice.icon ? 0.5 : 0.6), index, count)
  const angle = ((index + 0.5) * 360) / count
  const icon = labelPoint(CENTER, CENTER, RADIUS * 0.88, index, count)
  // Plus il y a de parts, moins il y a de place : on réduit le texte, et on coupe ce qui dépasse.
  const fontSize = count > 8 ? 11 : count > 5 ? 13 : 15
  const label = choice.label.length > 14 ? `${choice.label.slice(0, 13)}…` : choice.label

  return (
    <g className={`wheel__slice wheel__slice--${tone}`}>
      <path d={slicePath(CENTER, CENTER, RADIUS, index, count)} />
      <text x={text.x} y={text.y} fontSize={fontSize} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${angle - 90} ${text.x} ${text.y})`}>
        {label}
      </text>
      {choice.icon && (
        <image
          href={withBase(`/icons/${choice.icon}.png`)}
          x={icon.x - 10}
          y={icon.y - 10}
          width={20}
          height={20}
          style={{ imageRendering: 'pixelated' }}
          transform={`rotate(${angle - 90} ${icon.x} ${icon.y})`}
        />
      )}
    </g>
  )
}
