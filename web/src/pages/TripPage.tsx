import { useEffect, useState } from 'react'
import type { Trip } from '../api'
import { weekLabel } from '../dates'
import { useLoad } from '../hooks'
import { Link } from '../router'
import { useSession } from '../session-context'
import { countdown, KIND_LABEL, STAGES, stageIndex, type TripUpdate } from '../trips'
import { TripAdminCard } from './TripAdminCard'
import { TripChecklistCard } from './TripChecklistCard'
import { TripGoersCard } from './TripGoersCard'
import { TripStageCard } from './TripStageCard'
import { TripTransportCard } from './TripTransportCard'

const REFRESH_MS = 20_000

/** Le détail d'un voyage : où on en est, ce qui est décidé, l'étape en cours, puis qui part, le transport et la checklist. */
export function TripPage({ id }: { id: number }) {
  const { api } = useSession()
  const { data: trip, setData, error: loadError, reload } = useLoad(() => api.trip(id))
  const [error, setError] = useState<string | null>(null)

  // Les votes des autres arrivent pendant qu'on regarde l'écran.
  useEffect(() => {
    const timer = setInterval(() => void reload(), REFRESH_MS)
    return () => clearInterval(timer)
  }, [reload])

  if (loadError) return <p className="muted">Ce voyage est introuvable.</p>
  if (!trip) return <p className="muted">Ça charge…</p>

  const update: TripUpdate = async (action) => {
    try {
      setData(await action)
      setError(null)
    } catch (problem) {
      setError((problem as Error).message)
    }
  }

  return (
    <>
      <section className="hello">
        <Link to="/voyages" className="muted">
          ← Les voyages
        </Link>
        <h2 className="headline">{trip.title}</h2>
        <p className="muted">
          {KIND_LABEL[trip.kind]}
          {trip.daysLeft !== null && trip.status !== 'cancelled' && ` · ${countdown(trip.daysLeft)}`}
          {trip.status === 'cancelled' && ' · annulé'}
        </p>
      </section>

      <Frise trip={trip} />
      <Recap trip={trip} />
      {trip.status === 'planning' && <TripStageCard trip={trip} update={update} />}
      {trip.status === 'ready' && (
        <section className="banner banner--ok">
          <strong>C'est prêt</strong>
          <span>Tout est décidé. Il ne reste plus qu'à partir.</span>
        </section>
      )}
      <TripGoersCard trip={trip} update={update} />
      <TripTransportCard trip={trip} update={update} />
      <TripChecklistCard trip={trip} update={update} />
      <TripAdminCard trip={trip} update={update} />
      {error && <p className="error">{error}</p>}
    </>
  )
}

/** Les six étapes : faites, en cours, à venir. */
function Frise({ trip }: { trip: Trip }) {
  const current = stageIndex(trip.stage)
  const finished = trip.status === 'ready' || trip.status === 'done'
  return (
    <ol className="stages" aria-label="Les étapes">
      {STAGES.map(({ stage, label }, index) => {
        const state = finished || index < current ? 'is-done' : index === current && trip.status === 'planning' ? 'is-current' : ''
        return (
          <li key={stage} className={state} aria-current={state === 'is-current' ? 'step' : undefined}>
            {label}
          </li>
        )
      })}
    </ol>
  )
}

/** Ce qui est déjà décidé. */
function Recap({ trip }: { trip: Trip }) {
  const lodging = trip.options.find((o) => o.id === trip.chosenLodgingId)
  const facts: { label: string; text: string; url?: string | null }[] = [
    trip.weekStart ? { label: 'Semaine', text: weekLabel(trip.weekStart) } : null,
    trip.budgetPerPerson !== null ? { label: 'Budget', text: `${trip.budgetPerPerson} € par personne` } : null,
    trip.destination ? { label: 'Destination', text: trip.destination } : null,
    lodging
      ? {
          label: 'Logement',
          text: lodging.pricePerPerson !== null ? `${lodging.label} · ${lodging.pricePerPerson} € par personne` : lodging.label,
          url: lodging.url,
        }
      : null,
  ].filter((fact) => fact !== null)

  if (facts.length === 0) return null

  return (
    <section className="card">
      <h3>Déjà décidé</h3>
      <dl className="facts">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt className="muted">{fact.label}</dt>
            <dd>
              {fact.text}
              {fact.url && (
                <>
                  {' · '}
                  <a href={fact.url} target="_blank" rel="noreferrer" className="link">
                    Voir l'annonce
                  </a>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
