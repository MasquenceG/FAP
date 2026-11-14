import { useState, type FormEvent } from 'react'
import type { Member, Place, Poll } from '../api'
import { downloadIcs, googleCalendarUrl, type CalendarEvent } from '../calendar'
import { useLoad } from '../hooks'
import { MemberIcon } from '../MemberIcon'
import { lockedSlot } from '../polls'
import { useSession } from '../session-context'

const MAX_GUESTS = 9
const MAX_LABEL = 80

/** Tout ce qui entoure une soirée dont la date est calée : lieu, invités, courses, agenda. */
export function SoireeCards({ poll, onChange }: { poll: Poll; onChange: (poll: Poll) => void }) {
  const { api, members } = useSession()
  const places = useLoad(() => api.places())
  const [error, setError] = useState<string | null>(null)
  const slot = lockedSlot(poll)
  if (!slot) return null

  const present = members.filter((m) => slot.votes.some((v) => v.memberId === m.id && v.answer !== 'no'))
  const hostPlace = places.data?.find((p) => p.memberId === poll.hostId)

  /** Passe une action de l'API : la soirée à jour revient, ou l'erreur s'affiche. */
  async function update(action: Promise<Poll>) {
    try {
      onChange(await action)
      setError(null)
    } catch (problem) {
      setError((problem as Error).message)
    }
  }

  return (
    <>
      <HostCard poll={poll} present={present} place={hostPlace} update={update} />
      <GuestsCard poll={poll} update={update} />
      <ItemsCard poll={poll} update={update} />
      <AgendaCard poll={poll} place={hostPlace} />
      {error && <p className="error">{error}</p>}
    </>
  )
}

type Update = (action: Promise<Poll>) => Promise<void>

function MemberChoice({ member, onPick }: { member: Member; onPick: () => void }) {
  return (
    <button type="button" className="button button--small" onClick={onPick}>
      <MemberIcon icon={member.icon} name={member.name} size="sm" />
      {member.name}
    </button>
  )
}

function HostCard({
  poll,
  present,
  place,
  update,
}: {
  poll: Poll
  present: Member[]
  place: Place | undefined
  update: Update
}) {
  const { api, members } = useSession()
  const [changing, setChanging] = useState(false)
  const host = members.find((m) => m.id === poll.hostId)
  const suggested = members.find((m) => m.id === poll.suggestedHostId)

  const pick = (memberId: number | null) => {
    setChanging(false)
    return update(api.setHost(poll.id, memberId))
  }

  const guests = poll.guests.reduce((sum, g) => sum + g.count, 0)
  const people = present.length + guests

  return (
    <section className="card">
      <h3>Chez qui ?</h3>

      {!host && suggested && (
        <>
          <p>Ce serait le tour de {suggested.name}.</p>
          <button type="button" className="button button--primary" onClick={() => pick(suggested.id)}>
            C'est chez {suggested.name}
          </button>
          <p className="muted">Ou alors chez :</p>
        </>
      )}
      {!host && !suggested && <p className="muted">Personne n'est présent pour l'instant.</p>}

      {host && (
        <>
          <div className="row">
            <MemberIcon icon={host.icon} name={host.name} />
            <span className="row__label">
              <strong>{place?.name ?? `Chez ${host.name}`}</strong>
            </span>
            <button type="button" className="button button--small" onClick={() => setChanging(!changing)}>
              Changer
            </button>
          </div>
          {place ? (
            <dl className="facts">
              {place.address && <Fact label="Adresse" text={place.address} />}
              {place.parking && <Fact label="Parking" text={place.parking} />}
              {place.notes && <Fact label="À savoir" text={place.notes} />}
            </dl>
          ) : (
            <p className="muted">{host.name} n'a pas encore rempli sa fiche « chez-moi ».</p>
          )}
          {place && <Beds place={place} people={people} guests={guests} present={present.length} />}
        </>
      )}

      {(!host || changing) && (
        <div className="row row--wrap">
          {members
            .filter((m) => m.id !== poll.hostId)
            .map((m) => (
              <MemberChoice key={m.id} member={m} onPick={() => pick(m.id)} />
            ))}
          {host && (
            <button type="button" className="button button--small" onClick={() => pick(null)}>
              Personne
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function Fact({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <dt className="muted">{label}</dt>
      <dd>{text}</dd>
    </div>
  )
}

/** Les présents et leurs invités dorment-ils tous chez l'hôte ? Son propre lit s'ajoute aux couchages. */
function Beds({ place, people, guests, present }: { place: Place; people: number; guests: number; present: number }) {
  const capacity = place.beds + 1
  const missing = people - capacity
  const detail = `${present} présent${present > 1 ? 's' : ''} + ${guests} invité${guests > 1 ? 's' : ''}`

  return (
    <p className={missing > 0 ? 'error' : 'muted'}>
      {missing > 0
        ? `Ça ne rentre pas : on est ${people} (${detail}) pour ${capacity} couchage${capacity > 1 ? 's' : ''}, il en manque ${missing}.`
        : `Ça rentre : on est ${people} (${detail}) pour ${capacity} couchage${capacity > 1 ? 's' : ''}.`}
    </p>
  )
}

function GuestsCard({ poll, update }: { poll: Poll; update: Update }) {
  const { api, me } = useSession()
  const mine = poll.guests.find((g) => g.memberId === me.id)?.count ?? 0
  const total = poll.guests.reduce((sum, g) => sum + g.count, 0)
  const set = (count: number) => update(api.setGuests(poll.id, count))

  return (
    <section className="card">
      <h3>Tu viens avec du monde ?</h3>
      <div className="row">
        <span className="row__label">Tes invités</span>
        <button type="button" className="button button--small" aria-label="Un invité de moins" disabled={mine <= 0} onClick={() => set(mine - 1)}>
          −
        </button>
        <span className="count" aria-live="polite">
          {mine}
        </span>
        <button type="button" className="button button--small" aria-label="Un invité de plus" disabled={mine >= MAX_GUESTS} onClick={() => set(mine + 1)}>
          +
        </button>
      </div>
      <p className="muted">
        {total === 0 ? "Pour l'instant, personne n'amène d'invité." : `${total} invité${total > 1 ? 's' : ''} au total sur la soirée.`}
      </p>
    </section>
  )
}

function ItemsCard({ poll, update }: { poll: Poll; update: Update }) {
  const { api, me, members } = useSession()
  const [label, setLabel] = useState('')

  async function add(event: FormEvent) {
    event.preventDefault()
    if (label.trim() === '') return
    await update(api.addItem(poll.id, label))
    setLabel('')
  }

  return (
    <section className="card">
      <h3>Qui amène quoi</h3>
      {poll.items.length === 0 && <p className="muted">Rien sur la liste. Chips, bières, enceinte…</p>}
      {poll.items.map((item) => {
        const owner = members.find((m) => m.id === item.memberId)
        const canDelete = me.isAdmin || item.createdById === me.id
        return (
          <div key={item.id} className="line">
            <span className="row__label">{item.label}</span>
            {!owner && (
              <button type="button" className="button button--small" onClick={() => update(api.assignItem(poll.id, item.id, me.id))}>
                Je m'en charge
              </button>
            )}
            {owner && owner.id === me.id && (
              <button
                type="button"
                className="button button--small"
                aria-label={`Ne plus s'occuper de ${item.label}`}
                onClick={() => update(api.assignItem(poll.id, item.id, null))}
              >
                <MemberIcon icon={owner.icon} name={owner.name} size="sm" />
                Je lâche
              </button>
            )}
            {owner && owner.id !== me.id && <MemberIcon icon={owner.icon} name={owner.name} size="sm" />}
            {canDelete && (
              <button type="button" className="button button--small button--danger" aria-label={`Supprimer ${item.label}`} onClick={() => update(api.deleteItem(poll.id, item.id))}>
                ×
              </button>
            )}
          </div>
        )
      })}
      <form className="row" onSubmit={add}>
        <input aria-label="Ce qu'il faut amener" placeholder="Ajouter un truc" value={label} maxLength={MAX_LABEL} onChange={(event) => setLabel(event.target.value)} />
        <button type="submit" className="button button--small" disabled={label.trim() === ''}>
          Ajouter
        </button>
      </form>
    </section>
  )
}

function AgendaCard({ poll, place }: { poll: Poll; place: Place | undefined }) {
  const { members } = useSession()
  const slot = lockedSlot(poll)
  if (!slot) return null

  const host = members.find((m) => m.id === poll.hostId)
  const event: CalendarEvent = {
    id: poll.id,
    title: poll.title,
    date: slot.date,
    part: slot.part,
    location: place?.address || undefined,
    description: host ? `Chez ${host.name}` : undefined,
  }

  return (
    <section className="card">
      <h3>Dans ton agenda</h3>
      <div className="row">
        <button type="button" className="button" onClick={() => downloadIcs(event)}>
          Fichier .ics
        </button>
        <a className="button" href={googleCalendarUrl(event)} target="_blank" rel="noreferrer">
          Google Agenda
        </a>
      </div>
    </section>
  )
}
