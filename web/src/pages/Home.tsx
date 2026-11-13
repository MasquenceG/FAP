import { useState } from 'react'
import type { MemberLink, Poll } from '../api'
import { slotLabel } from '../dates'
import { useLoad } from '../hooks'
import { MemberIcon } from '../MemberIcon'
import { lockedSlot } from '../polls'
import { Link } from '../router'
import { useSession } from '../session-context'
import { InstallCard, NotificationsCard } from './DeviceCards'

export function HomePage() {
  const { api, me, members } = useSession()
  const polls = useLoad(() => api.polls())
  const recurring = useLoad(() => api.recurring())
  const links = useLoad(() => (me.isAdmin ? api.links() : Promise.resolve([])))

  const open = polls.data?.filter((poll) => poll.status === 'open') ?? []
  const toAnswer = open.filter((poll) => poll.missingMemberIds.includes(me.id))
  const waiting = open.filter((poll) => !poll.missingMemberIds.includes(me.id))
  const next = polls.data?.find((poll) => poll.status === 'locked')
  const nextSlot = next && lockedSlot(next)
  const noHabits = recurring.data !== null && Object.values(recurring.data).every((value) => value === null)
  const upToDate = polls.data !== null && toAnswer.length === 0 && !noHabits

  return (
    <>
      <section className="hello">
        <MemberIcon icon={me.icon} name={me.name} size="lg" />
        <div>
          <p className="muted">Salut</p>
          <h2>{me.name}</h2>
        </div>
      </section>

      {next && nextSlot && (
        <Link to={`/sondages/${next.id}`} className="banner banner--ok">
          <strong>Prochaine date : {next.title}</strong>
          <span>{slotLabel(nextSlot)}</span>
          <span className="icon-row">
            {members
              .filter((m) => nextSlot.votes.some((v) => v.memberId === m.id && v.answer !== 'no'))
              .map((m) => (
                <MemberIcon key={m.id} icon={m.icon} name={m.name} size="sm" />
              ))}
          </span>
        </Link>
      )}

      <section className="card">
        <h3>À toi de jouer</h3>
        {noHabits && (
          <Link to="/dispos" className="todo">
            <span>Dis quand tu es libre en général</span>
            <span aria-hidden="true">›</span>
          </Link>
        )}
        {toAnswer.map((poll) => (
          <Link key={poll.id} to={`/sondages/${poll.id}`} className="todo">
            <span>Réponds au sondage « {poll.title} »</span>
            <span aria-hidden="true">›</span>
          </Link>
        ))}
        {upToDate && <p className="muted">Rien à faire, t'es à jour.</p>}
      </section>

      {waiting.length > 0 && (
        <section className="card">
          <h3>Sondages en cours</h3>
          {waiting.map((poll) => (
            <Waiting key={poll.id} poll={poll} />
          ))}
        </section>
      )}

      <Link to="/sondages/nouveau" className="button button--primary">
        Lancer un sondage
      </Link>

      <WallOfShame polls={open} />
      <NotificationsCard />
      <InstallCard />

      {links.data && links.data.length > 0 && <Links links={links.data} />}
    </>
  )
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Ceux qui laissent un sondage sans réponse depuis au moins un jour, les pires en premier. */
function WallOfShame({ polls }: { polls: Poll[] }) {
  const { members } = useSession()
  const now = Date.now()
  const culprits = polls
    .flatMap((poll) => {
      const days = Math.floor((now - new Date(poll.createdAtUtc).getTime()) / DAY_MS)
      return poll.missingMemberIds.map((id) => ({ poll, days, member: members.find((m) => m.id === id) }))
    })
    .filter((entry) => entry.days >= 1 && entry.member)
    .sort((a, b) => b.days - a.days)

  if (culprits.length === 0) return null

  return (
    <section className="card">
      <h3>Mur de la honte</h3>
      {culprits.map(({ poll, days, member }) => (
        <Link key={`${poll.id}/${member!.id}`} to={`/sondages/${poll.id}`} className="row">
          <MemberIcon icon={member!.icon} name={member!.name} size="sm" />
          <span className="row__label">
            {member!.name}
            <small className="muted">
              {' '}
              ignore « {poll.title} » depuis {days} jour{days > 1 ? 's' : ''}
            </small>
          </span>
        </Link>
      ))}
    </section>
  )
}

function Waiting({ poll }: { poll: Poll }) {
  const { members } = useSession()
  const missing = members.filter((m) => poll.missingMemberIds.includes(m.id))
  return (
    <Link to={`/sondages/${poll.id}`} className="todo">
      <span>
        {poll.title}
        <small className="muted">{missing.length > 0 ? 'On attend encore' : 'Tout le monde a répondu'}</small>
      </span>
      <span className="icon-row">
        {missing.map((m) => (
          <MemberIcon key={m.id} icon={m.icon} name={m.name} size="sm" />
        ))}
      </span>
    </Link>
  )
}

function Links({ links }: { links: MemberLink[] }) {
  const [copied, setCopied] = useState<string | null>(null)

  async function copy(link: MemberLink) {
    await navigator.clipboard.writeText(link.link)
    setCopied(link.name)
  }

  return (
    <section className="card">
      <h3>Liens persos</h3>
      <p className="muted">Visible par toi seul. Envoie à chacun le sien, en privé.</p>
      {links.map((link) => (
        <div key={link.name} className="row">
          <MemberIcon icon={link.icon} name={link.name} size="sm" />
          <span className="row__label">{link.name}</span>
          <button type="button" className="button button--small" onClick={() => copy(link)}>
            {copied === link.name ? 'Copié' : 'Copier'}
          </button>
        </div>
      ))}
    </section>
  )
}
