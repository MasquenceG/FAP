import { useEffect, useState, type ReactNode } from 'react'
import type { Answer, Availability, Poll, PollSlot } from '../api'
import { slotLabel } from '../dates'
import { isMobile } from '../device'
import { useLoad } from '../hooks'
import { IconRow, MemberIcon } from '../MemberIcon'
import { attendees, bestSlot, lockedSlot, MIN_ATTENDEES, voteState } from '../polls'
import { navigate } from '../router'
import { useSession } from '../session-context'
import { shareText, shareUrl } from '../share'
import { SoireeCards } from './SoireeCards'

const ANSWERS: { answer: Answer; label: string; className: string }[] = [
  { answer: 'yes', label: 'Oui', className: 'is-on' },
  { answer: 'maybe', label: 'Si besoin', className: 'is-maybe' },
  { answer: 'no', label: 'Non', className: 'is-off' },
]

const HINT: Record<Availability, string | null> = {
  free: "D'après tes dispos, tu es libre.",
  busy: "D'après tes dispos, tu es pris.",
  unknown: null,
}

const REFRESH_MS = 20_000

export function PollPage({ id }: { id: number }) {
  const { api, me, members } = useSession()
  const { data: poll, setData, error, reload } = useLoad(() => api.poll(id))

  // Les réponses des autres arrivent pendant qu'on regarde l'écran.
  useEffect(() => {
    const timer = setInterval(() => void reload(), REFRESH_MS)
    return () => clearInterval(timer)
  }, [reload])

  if (error) return <p className="muted">Ce sondage est introuvable.</p>
  if (!poll) return <p className="muted">Ça charge…</p>

  const creator = members.find((m) => m.id === poll.createdById)
  const best = bestSlot(poll)

  async function cancel() {
    if (!window.confirm('Annuler ce sondage pour tout le monde ?')) return
    await api.cancelPoll(id)
    navigate('/')
  }

  return (
    <>
      <section className="hello">
        <p className="muted">Lancé par {creator?.name ?? '?'}</p>
        <h2 className="headline">{poll.title}</h2>
      </section>

      <Status poll={poll} />
      {poll.status === 'locked' && <SoireeCards poll={poll} onChange={setData} />}
      {poll.status !== 'cancelled' && <Share poll={poll} />}

      {poll.slots.map((slot) => {
        const mine = slot.votes.find((v) => v.memberId === me.id)?.answer
        const present = attendees(slot)
        const isLocked = slot.id === poll.lockedSlotId
        return (
          <section key={slot.id} className={isLocked ? 'card card--locked' : 'card'}>
            <div className="row">
              <h3 className="row__label">{slotLabel(slot)}</h3>
              {poll.status === 'open' && slot.id === best?.id && present > 0 && <span className="badge">En tête</span>}
            </div>
            <div className="row">
              <IconRow members={members} stateOf={(member) => voteState(slot, member)} />
              <span className={present >= MIN_ATTENDEES ? 'count count--ok' : 'count'}>
                {present} présent{present > 1 ? 's' : ''}
              </span>
            </div>

            {poll.status === 'open' && (
              <>
                <div className="segmented segmented--wide">
                  {ANSWERS.map(({ answer, label, className }) => (
                    <button
                      key={answer}
                      type="button"
                      className={mine === answer ? className : ''}
                      onClick={async () => setData(await api.vote(id, slot.id, answer))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {!mine && HINT[slot.myAvailability] && <p className="muted hint">{HINT[slot.myAvailability]}</p>}
                {poll.canManage && present >= MIN_ATTENDEES && (
                  <button
                    type="button"
                    className="button button--small"
                    onClick={async () => setData(await api.lockPoll(id, slot.id))}
                  >
                    Caler cette date
                  </button>
                )}
              </>
            )}
          </section>
        )
      })}

      {poll.canManage && poll.status !== 'cancelled' && (
        <button type="button" className="button button--danger" onClick={cancel}>
          Annuler le sondage
        </button>
      )}
    </>
  )
}

/** Le lien partagé affiche un aperçu de l'appli dans la conversation, puis ouvre le sondage. */
function Share({ poll }: { poll: Poll }) {
  const [copied, setCopied] = useState(false)
  const url = shareUrl(poll.id)

  async function shareElsewhere() {
    if (navigator.share) {
      // L'utilisateur peut refermer la feuille de partage : ce n'est pas une erreur.
      await navigator.share({ title: poll.title, text: shareText(poll), url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(`${shareText(poll)} ${url}`)
      setCopied(true)
    }
  }

  return (
    <div className="row">
      {isMobile() && (
        <a className="button button--messenger" href={`fb-messenger://share/?link=${encodeURIComponent(url)}`}>
          Partager dans Messenger
        </a>
      )}
      <button type="button" className="button" onClick={shareElsewhere}>
        {copied ? 'Lien copié' : isMobile() ? 'Autre' : 'Copier le lien de partage'}
      </button>
    </div>
  )
}

function Status({ poll }: { poll: Poll }) {
  const { members } = useSession()
  const locked = lockedSlot(poll)

  if (poll.status === 'cancelled') {
    return <Banner title="Sondage annulé" />
  }

  if (locked) {
    return (
      <Banner tone="ok" title="C'est calé" text={slotLabel(locked)}>
        <Present slot={locked} />
      </Banner>
    )
  }

  if (poll.missingMemberIds.length > 0) {
    return (
      <Banner title="On attend encore">
        <span className="icon-row">
          {members
            .filter((m) => poll.missingMemberIds.includes(m.id))
            .map((m) => (
              <MemberIcon key={m.id} icon={m.icon} name={m.name} size="sm" />
            ))}
        </span>
      </Banner>
    )
  }

  return (
    <Banner
      title="Aucune date ne tient"
      text={`Tout le monde a répondu, mais aucun créneau ne réunit ${MIN_ATTENDEES} personnes. Changez vos réponses ou relancez un sondage.`}
    />
  )
}

function Present({ slot }: { slot: PollSlot }) {
  const { members } = useSession()
  return (
    <span className="icon-row">
      {members
        .filter((m) => slot.votes.some((v) => v.memberId === m.id && v.answer !== 'no'))
        .map((m) => (
          <MemberIcon key={m.id} icon={m.icon} name={m.name} size="sm" />
        ))}
    </span>
  )
}

function Banner({
  title,
  text,
  tone,
  children,
}: {
  title: string
  text?: string
  tone?: 'ok'
  children?: ReactNode
}) {
  return (
    <section className={tone === 'ok' ? 'banner banner--ok' : 'banner'}>
      <strong>{title}</strong>
      {text && <span>{text}</span>}
      {children}
    </section>
  )
}
