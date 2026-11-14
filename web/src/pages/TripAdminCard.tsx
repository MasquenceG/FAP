import { useState, type FormEvent } from 'react'
import type { Trip } from '../api'
import { useSession } from '../session-context'
import type { TripUpdate } from '../trips'

/** Réservé à l'admin : annuler le voyage, ou l'archiver une fois prêt (coût final, album). */
export function TripAdminCard({ trip, update }: { trip: Trip; update: TripUpdate }) {
  const { api, me } = useSession()
  const [cost, setCost] = useState('')
  const [album, setAlbum] = useState('')

  if (trip.status === 'done') {
    return (
      <section className="card">
        <h3>Archive</h3>
        <p>{trip.finalCost !== null ? `Coût final : ${trip.finalCost} €` : 'Coût final non renseigné.'}</p>
        {trip.albumUrl && (
          <a className="button" href={trip.albumUrl} target="_blank" rel="noreferrer">
            Voir l'album
          </a>
        )}
      </section>
    )
  }

  if (!me.isAdmin || trip.status === 'cancelled') return null

  function archive(event: FormEvent) {
    event.preventDefault()
    void update(api.archiveTrip(trip.id, cost === '' ? null : Number(cost), album.trim()))
  }

  function cancel() {
    if (window.confirm('Annuler ce voyage pour tout le monde ?')) void update(api.cancelTrip(trip.id))
  }

  return (
    <>
      {trip.status === 'ready' && (
        <form className="card" onSubmit={archive}>
          <h3>Archiver le voyage</h3>
          <label className="field">
            <span>Coût final total (€)</span>
            <input type="number" inputMode="numeric" min={0} value={cost} onChange={(event) => setCost(event.target.value)} />
          </label>
          <label className="field">
            <span>Lien de l'album Google Photos</span>
            <input type="url" inputMode="url" placeholder="https://…" value={album} maxLength={300} onChange={(event) => setAlbum(event.target.value)} />
          </label>
          <button type="submit" className="button button--primary">
            Archiver
          </button>
        </form>
      )}
      <button type="button" className="button button--danger" onClick={cancel}>
        Annuler le voyage
      </button>
    </>
  )
}
