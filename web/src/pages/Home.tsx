import { useState } from 'react'
import type { MemberLink, Poll, PollSlot } from '../api'
import { Arrow } from '../Arrow'
import { ticketParts, whenLabel } from '../dates'
import { useLoad } from '../hooks'
import { IconStack, MemberIcon } from '../MemberIcon'
import { attendees, lockedSlot } from '../polls'
import { Link } from '../router'
import { countdown, needsMyVote } from '../trips'
import { useSession } from '../session-context'
import { InstallCard, NotificationsCard } from './DeviceCards'

export function HomePage() {
  const { api, me, members } = useSession()
  const polls = useLoad(() => api.polls())
  const trips = useLoad(() => api.trips())
  const links = useLoad(() => (me.isAdmin ? api.links() : Promise.resolve([])))
  const birthdays = useLoad(() => api.birthdays())
  const gifts = useLoad(() => api.gifts())
  // Seul l'admin tranche les propositions de règle : lui seul en a besoin ici.
  const rules = useLoad(() => (me.isAdmin ? api.rules() : Promise.resolve(null)))

  const open = polls.data?.filter((poll) => poll.status === 'open') ?? []
  const toAnswer = open.filter((poll) => poll.missingMemberIds.includes(me.id))
  const tripsToVote = trips.data?.filter((trip) => needsMyVote(trip, me.id)) ?? []
  const owed = gifts.data?.filter((g) => !g.closed && g.shares.some((s) => s.memberId === me.id && !s.paid)) ?? []
  const pendingRules = rules.data?.proposals.length ?? 0
  // Jamais au fêté pour le sien : l'API ne s'en charge pas, c'est une affaire d'affichage.
  const soon = birthdays.data?.filter((b) => b.memberId !== me.id && b.daysUntil <= 7) ?? []
  const waiting = open.filter((poll) => !poll.missingMemberIds.includes(me.id))
  const next = polls.data?.find((poll) => poll.status === 'locked')
  const nextSlot = next && lockedSlot(next)

  // La phrase d'accueil dit l'essentiel : une date calée, une réponse attendue, ou rien.
  const headline = nextSlot
    ? `on se voit ${whenLabel(nextSlot)}.`
    : toAnswer.length + tripsToVote.length > 0
      ? 'on attend ta réponse.'
      : 'rien de prévu. pour l’instant.'

  return (
    <>
      <section className="hello">
        <p className="muted">Salut {me.name},</p>
        <h2 className="headline">{polls.data ? headline : ' '}</h2>
      </section>

      {next && nextSlot && <Ticket poll={next} slot={nextSlot} />}

      {soon.length > 0 && (
        <section className="card">
          {soon.map((birthday) => {
            const member = members.find((m) => m.id === birthday.memberId)
            return (
              member && (
                <Link key={birthday.memberId} to="/groupe/anniversaires" className="line">
                  <MemberIcon icon={member.icon} name={member.name} />
                  <span className="row__label">
                    Anniversaire de <strong>{member.name}</strong> {countdown(birthday.daysUntil)}
                  </span>
                </Link>
              )
            )
          })}
        </section>
      )}

      <section className="section">
        <h3>À toi de jouer</h3>
        {toAnswer.map((poll) => (
          <Link key={poll.id} to={`/sondages/${poll.id}`} className="todo">
            <span className="todo__label">Réponds au sondage {quoted(poll.title)}</span>
            <Arrow />
          </Link>
        ))}
        {tripsToVote.map((trip) => (
          <Link key={trip.id} to={`/voyages/${trip.id}`} className="todo">
            <span className="todo__label">Vote pour le voyage {quoted(trip.title)}</span>
            <Arrow />
          </Link>
        ))}
        {owed.map((gift) => (
          <Link key={gift.id} to="/groupe/cagnottes" className="todo">
            <span className="todo__label">
              Rembourse {gift.share} € à {members.find((m) => m.id === gift.buyerId)?.name} pour {quoted(gift.title)}
            </span>
            <Arrow />
          </Link>
        ))}
        {pendingRules > 0 && (
          <Link to="/groupe/commandements" className="todo">
            <span className="todo__label">
              {pendingRules} proposition{pendingRules > 1 ? 's' : ''} de règle à trancher
            </span>
            <Arrow />
          </Link>
        )}
        {polls.data && trips.data && toAnswer.length + tripsToVote.length + owed.length + pendingRules === 0 && <p className="muted">Rien à faire, t'es à jour.</p>}
      </section>

      {waiting.length > 0 && (
        <section className="card">
          <h3>Sondages en cours</h3>
          {waiting.map((poll) => (
            <Waiting key={poll.id} poll={poll} />
          ))}
        </section>
      )}

      <WallOfShame polls={open} />

      <Link to="/sondages/nouveau" className="button button--primary">
        Lancer un sondage
      </Link>

      <NotificationsCard />
      <InstallCard />

      {links.data && links.data.length > 0 && <Links links={links.data} />}
    </>
  )
}

/** Guillemets français avec espaces insécables, pour qu'un » ne se retrouve jamais seul à la ligne. */
const quoted = (text: string) => `« ${text} »`

/** La prochaine date calée, présentée comme un billet. */
function Ticket({ poll, slot }: { poll: Poll; slot: PollSlot }) {
  const { members } = useSession()
  const { weekday, day, month } = ticketParts(slot.date)
  const present = attendees(slot)
  const coming = members.filter((m) => slot.votes.some((v) => v.memberId === m.id && v.answer !== 'no'))
  const host = members.find((m) => m.id === poll.hostId)

  return (
    <Link to={`/sondages/${poll.id}`} className="ticket">
      <span className="ticket__stub">
        <span>{weekday}</span>
        <span className="ticket__day">{day}</span>
        <span>{month}</span>
      </span>
      <span className="ticket__body">
        <span className="ticket__label">C'EST CALÉ</span>
        <span className="ticket__title">{poll.title}</span>
        <span>
          En {slot.part === 'evening' ? 'soirée' : 'journée'} · {present} présent{present > 1 ? 's' : ''}
        </span>
        {host && <span>Chez {host.name}</span>}
        <IconStack members={coming} />
      </span>
    </Link>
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
    <section className="card card--shame">
      <h3>Mur de la honte</h3>
      {culprits.map(({ poll, days, member }) => (
        <Link key={`${poll.id}/${member!.id}`} to={`/sondages/${poll.id}`} className="line">
          <MemberIcon icon={member!.icon} name={member!.name} />
          <span className="row__label">
            <strong>{member!.name}</strong> fait le mort sur {quoted(poll.title)} depuis {days} jour
            {days > 1 ? 's' : ''}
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
    <Link to={`/sondages/${poll.id}`} className="line">
      <span className="row__label">
        <strong>{poll.title}</strong>
        <small className="muted">{missing.length > 0 ? 'On attend encore' : 'Tout le monde a répondu'}</small>
      </span>
      <IconStack members={missing} />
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
