import { useState, type FormEvent } from 'react'
import type { NewTripOption, Trip, TripOption } from '../api'
import { weekLabel } from '../dates'
import { IconStack } from '../MemberIcon'
import { useSession } from '../session-context'
import { currentOptions, hasOptions, STAGES, stageIndex, type TripUpdate } from '../trips'

const STAGE_HELP: Record<string, string> = {
  dates: 'Propose des semaines, coche toutes celles qui te vont.',
  budget: 'Propose un budget par personne, coche tous ceux qui te vont.',
  destination: 'Propose des destinations, coche toutes celles qui te font envie.',
  lodging: 'Colle des annonces, coche tous les logements qui te vont.',
  transport: "Les voitures se règlent plus bas. Quand c'est bon, l'admin clôt l'étape.",
  checklist: "Répartis les tâches plus bas. Quand tout est prêt, l'admin clôt l'étape.",
}

/** L'étape en cours : ses options et leurs votes, le formulaire pour en proposer, et la clôture par l'admin. */
export function TripStageCard({ trip, update }: { trip: Trip; update: TripUpdate }) {
  const { api, me } = useSession()
  const label = STAGES[stageIndex(trip.stage)].label
  const options = currentOptions(trip)
  const going = trip.members.some((m) => m.memberId === me.id && m.going)

  return (
    <section className="card card--locked">
      <h3>Étape en cours : {label}</h3>
      <p className="muted">{STAGE_HELP[trip.stage]}</p>

      {options.length === 0 && hasOptions(trip.stage) && <p className="muted">Aucune option pour l'instant.</p>}
      {options.map((option) => (
        <OptionRow key={option.id} trip={trip} option={option} update={update} />
      ))}

      {hasOptions(trip.stage) && going && <OptionForm trip={trip} update={update} />}
      {hasOptions(trip.stage) && !going && <p className="muted">Tu ne pars pas : tu peux regarder, pas voter.</p>}

      {!hasOptions(trip.stage) && me.isAdmin && (
        <button type="button" className="button button--primary" onClick={() => update(api.closeStage(trip.id))}>
          Clore l'étape
        </button>
      )}
    </section>
  )
}

function Details({ trip, option }: { trip: Trip; option: TripOption }) {
  const ski = trip.kind === 'ski'
  return (
    <>
      {option.stage === 'destination' && ski && option.amount !== null && <small className="muted">Forfait 6 jours : {option.amount} €</small>}
      {option.stage === 'lodging' && option.amount !== null && (
        <small className="muted">
          Prix total : {option.amount} €{option.pricePerPerson !== null && ` · soit ${option.pricePerPerson} € par personne`}
        </small>
      )}
      {option.url && (
        <small>
          <a href={option.url} target="_blank" rel="noreferrer" className="link">
            Voir l'annonce
          </a>
        </small>
      )}
      {option.note && <small className="muted">{option.note}</small>}
    </>
  )
}

function OptionRow({ trip, option, update }: { trip: Trip; option: TripOption; update: TripUpdate }) {
  const { api, me, members } = useSession()
  const approved = option.approvedBy.includes(me.id)
  const going = trip.members.some((m) => m.memberId === me.id && m.going)
  const voters = members.filter((m) => option.approvedBy.includes(m.id))

  return (
    <div className="option">
      <div className="row">
        <span className="row__label">
          <strong>{option.label}</strong>
          <Details trip={trip} option={option} />
        </span>
        {(me.isAdmin || option.createdById === me.id) && (
          <button type="button" className="button button--small button--danger" aria-label={`Retirer ${option.label}`} onClick={() => update(api.deleteOption(trip.id, option.id))}>
            ×
          </button>
        )}
      </div>
      <div className="row">
        <IconStack members={voters} />
        <span className="count">{option.approvedBy.length}</span>
        <span className="row__label" />
        <button
          type="button"
          className={approved ? 'button button--small button--accent' : 'button button--small'}
          aria-pressed={approved}
          disabled={!going}
          onClick={() => update(api.voteOption(trip.id, option.id, !approved))}
        >
          {approved ? 'Ça me va' : 'Approuver'}
        </button>
      </div>
      {me.isAdmin && (
        <button type="button" className="button button--small" aria-label={`Clore l'étape sur ${option.label}`} onClick={() => update(api.closeStage(trip.id, option.id))}>
          Clore l'étape
        </button>
      )}
    </div>
  )
}

/** Proposer une option : les champs dépendent de l'étape, et les semaines déjà dispo du groupe se proposent en un tap. */
function OptionForm({ trip, update }: { trip: Trip; update: TripUpdate }) {
  const { api, members } = useSession()
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [url, setUrl] = useState('')
  const [note, setNote] = useState('')
  const [week, setWeek] = useState('')
  const stage = trip.stage
  const proposed = new Set(currentOptions(trip).map((o) => o.weekStart))

  async function send(option: NewTripOption) {
    await update(api.addOption(trip.id, option))
    setLabel('')
    setAmount('')
    setUrl('')
    setNote('')
    setWeek('')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void send({
      label: label.trim() || undefined,
      weekStart: week || undefined,
      amount: amount === '' ? undefined : Number(amount),
      url: url.trim() || undefined,
      note: note.trim() || undefined,
    })
  }

  const ready = stage === 'dates' ? week !== '' : stage === 'budget' ? amount !== '' : label.trim() !== ''

  return (
    <>
      {stage === 'dates' && trip.suggestedWeeks.length > 0 && (
        <div className="suggestions">
          <p className="muted">Les semaines qui tiennent pour au moins 4 :</p>
          {trip.suggestedWeeks.slice(0, 6).map((suggestion) => (
            <button
              key={suggestion.weekStart}
              type="button"
              className="button button--small"
              disabled={proposed.has(suggestion.weekStart)}
              onClick={() => send({ weekStart: suggestion.weekStart })}
            >
              {weekLabel(suggestion.weekStart)}
              {suggestion.missingIds.length > 0
                ? ` · sans ${members.filter((m) => suggestion.missingIds.includes(m.id)).map((m) => m.name).join(', ')}`
                : ' · tout le monde'}
            </button>
          ))}
        </div>
      )}

      <form className="option-form" onSubmit={submit}>
        {stage === 'dates' && (
          <label className="field">
            <span>Une autre semaine (le samedi de départ)</span>
            <input type="date" value={week} onChange={(event) => setWeek(event.target.value)} />
          </label>
        )}
        {stage === 'budget' && (
          <label className="field">
            <span>Euros par personne</span>
            <input type="number" inputMode="numeric" min={1} value={amount} onChange={(event) => setAmount(event.target.value)} />
          </label>
        )}
        {(stage === 'destination' || stage === 'lodging') && (
          <label className="field">
            <span>{stage === 'lodging' ? 'Nom du logement' : trip.kind === 'ski' ? 'Station' : 'Destination'}</span>
            <input value={label} maxLength={80} onChange={(event) => setLabel(event.target.value)} />
          </label>
        )}
        {stage === 'lodging' && (
          <label className="field">
            <span>Lien Airbnb ou Booking</span>
            <input type="url" inputMode="url" placeholder="https://…" value={url} maxLength={300} onChange={(event) => setUrl(event.target.value)} />
          </label>
        )}
        {(stage === 'lodging' || (stage === 'destination' && trip.kind === 'ski')) && (
          <label className="field">
            <span>{stage === 'lodging' ? 'Prix total (€)' : 'Forfait 6 jours (€)'}</span>
            <input type="number" inputMode="numeric" min={0} value={amount} onChange={(event) => setAmount(event.target.value)} />
          </label>
        )}
        {(stage === 'destination' || stage === 'lodging') && (
          <label className="field">
            <span>{stage === 'destination' && trip.kind === 'ski' ? 'Altitude, domaine, ambiance' : 'Une précision'}</span>
            <input value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} />
          </label>
        )}
        <button type="submit" className="button button--small" disabled={!ready}>
          Proposer
        </button>
      </form>
    </>
  )
}
