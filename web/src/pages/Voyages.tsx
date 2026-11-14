import { useState, type FormEvent } from 'react'
import type { Trip, TripKind } from '../api'
import { Arrow } from '../Arrow'
import { countdown, KIND_LABEL, STAGES, stageIndex } from '../trips'
import { weekLabel } from '../dates'
import { useLoad } from '../hooks'
import { IconStack } from '../MemberIcon'
import { Link, navigate } from '../router'
import { useSession } from '../session-context'

/** L'onglet Voyages : ceux en cours, le lien vers les semaines, et les archives. */
export function VoyagesPage() {
  const { api, me } = useSession()
  const trips = useLoad(() => api.trips())

  const current = trips.data?.filter((t) => t.status !== 'done') ?? []
  const archived = trips.data?.filter((t) => t.status === 'done') ?? []

  return (
    <>
      <section className="hello">
        <h2 className="headline">on part où ?</h2>
        <p className="muted">Les vacances d'été et le ski, étape par étape.</p>
      </section>

      {trips.error && <p className="error">{trips.error}</p>}
      {trips.data && current.length === 0 && <p className="muted">Aucun voyage en préparation.</p>}
      {current.map((trip) => (
        <TripCard key={trip.id} trip={trip} />
      ))}

      <Link to="/voyages/semaines" className="todo">
        <span className="todo__label">Mes semaines</span>
        <Arrow />
      </Link>

      {me.isAdmin && <NewTrip />}

      {archived.length > 0 && (
        <section className="card">
          <h3>Archives</h3>
          {archived.map((trip) => (
            <Archived key={trip.id} trip={trip} />
          ))}
        </section>
      )}
    </>
  )
}

function TripCard({ trip }: { trip: Trip }) {
  const { members } = useSession()
  const going = members.filter((m) => trip.members.some((t) => t.memberId === m.id && t.going))
  const stage = STAGES[stageIndex(trip.stage)].label

  return (
    <Link to={`/voyages/${trip.id}`} className="card trip-card">
      <div className="row">
        <h3 className="row__label">{trip.title}</h3>
        <span className="badge">{KIND_LABEL[trip.kind]}</span>
      </div>
      <p className="muted">
        {trip.status === 'ready' ? 'Prêt à partir' : `Étape : ${stage}`}
        {trip.weekStart && ` · ${weekLabel(trip.weekStart)}`}
        {trip.daysLeft !== null && ` · ${countdown(trip.daysLeft)}`}
      </p>
      <IconStack members={going} />
    </Link>
  )
}

function Archived({ trip }: { trip: Trip }) {
  const year = trip.weekStart?.slice(0, 4)
  return (
    <div className="line">
      <Link to={`/voyages/${trip.id}`} className="row__label">
        <strong>{trip.title}</strong>
        <small className="muted">
          {year}
          {trip.finalCost !== null && ` · ${trip.finalCost} €`}
        </small>
      </Link>
      {trip.albumUrl && (
        <a className="button button--small" href={trip.albumUrl} target="_blank" rel="noreferrer">
          Album
        </a>
      )}
    </div>
  )
}

/** Seul l'admin lance un voyage : un titre, été ou ski. */
function NewTrip() {
  const { api } = useSession()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<TripKind>('summer')
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    try {
      const trip = await api.createTrip(title.trim(), kind)
      navigate(`/voyages/${trip.id}`)
    } catch (problem) {
      setError((problem as Error).message)
    }
  }

  if (!open) {
    return (
      <button type="button" className="button button--primary" onClick={() => setOpen(true)}>
        Nouveau voyage
      </button>
    )
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>Nouveau voyage</h3>
      <label className="field">
        <span>Son nom</span>
        <input value={title} maxLength={60} placeholder="Croatie 2027" onChange={(event) => setTitle(event.target.value)} />
      </label>
      <div className="segmented segmented--wide" role="group" aria-label="Type de voyage">
        {(['summer', 'ski'] as const).map((value) => (
          <button key={value} type="button" className={kind === value ? 'is-on' : ''} aria-pressed={kind === value} onClick={() => setKind(value)}>
            {KIND_LABEL[value]}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      <button type="submit" className="button button--primary" disabled={title.trim() === ''}>
        C'est parti
      </button>
    </form>
  )
}
