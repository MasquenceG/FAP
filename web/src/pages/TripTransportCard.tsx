import { useState } from 'react'
import type { Trip, TripCar } from '../api'
import { IconStack, MemberIcon } from '../MemberIcon'
import { useSession } from '../session-context'
import type { TripUpdate } from '../trips'

const MAX_SEATS = 8

/** Transport : qui conduit, qui monte avec qui (invités compris), et ceux qui n'ont pas de voiture. */
export function TripTransportCard({ trip, update }: { trip: Trip; update: TripUpdate }) {
  const { api, me, members } = useSession()
  const [seats, setSeats] = useState(4)
  const open = trip.status === 'planning' || trip.status === 'ready'
  const going = trip.members.some((m) => m.memberId === me.id && m.going)
  const drives = trip.cars.some((c) => c.driverId === me.id)
  const without = members.filter((m) => trip.withoutCarIds.includes(m.id))

  return (
    <section className="card">
      <h3>Transport</h3>
      {trip.cars.length === 0 && <p className="muted">Aucune voiture pour l'instant.</p>}
      {trip.cars.map((car) => (
        <Car key={car.id} trip={trip} car={car} update={update} />
      ))}

      {open && going && !drives && (
        <div className="row">
          <label className="row__label" htmlFor="seats">
            Places passagers
          </label>
          <input id="seats" type="number" inputMode="numeric" className="input--short" min={1} max={MAX_SEATS} value={seats} onChange={(event) => setSeats(Number(event.target.value))} />
          <button type="button" className="button button--small" onClick={() => update(api.addCar(trip.id, seats))}>
            Je conduis
          </button>
        </div>
      )}

      {without.length > 0 && (
        <div className="row">
          <span className="row__label muted">Sans voiture</span>
          <IconStack members={without} />
        </div>
      )}
    </section>
  )
}

function Car({ trip, car, update }: { trip: Trip; car: TripCar; update: TripUpdate }) {
  const { api, me, members } = useSession()
  const open = trip.status === 'planning' || trip.status === 'ready'
  const driver = members.find((m) => m.id === car.driverId)
  const passengers = members.filter((m) => car.passengerIds.includes(m.id))
  const seated = car.passengerIds.includes(me.id)
  const going = trip.members.some((m) => m.memberId === me.id && m.going)
  const drivesAny = trip.cars.some((c) => c.driverId === me.id)

  return (
    <div className="option">
      <div className="row">
        {driver && <MemberIcon icon={driver.icon} name={driver.name} size="sm" />}
        <span className="row__label">
          <strong>Voiture de {driver?.name ?? '?'}</strong>
          <small className="muted">
            {car.seatsLeft > 0 ? `${car.seatsLeft} place${car.seatsLeft > 1 ? 's' : ''} libre${car.seatsLeft > 1 ? 's' : ''}` : 'Complète'} sur {car.seats}
          </small>
        </span>
        {open && (me.isAdmin || car.driverId === me.id) && (
          <button type="button" className="button button--small button--danger" aria-label={`Retirer la voiture de ${driver?.name ?? ''}`} onClick={() => update(api.deleteCar(trip.id, car.id))}>
            ×
          </button>
        )}
      </div>
      <div className="row">
        <IconStack members={passengers} />
        <span className="row__label" />
        {open && going && !drivesAny && (
          <button type="button" className="button button--small" aria-pressed={seated} onClick={() => update(api.seat(trip.id, car.id, !seated))}>
            {seated ? 'Descendre' : 'Monter'}
          </button>
        )}
      </div>
    </div>
  )
}
