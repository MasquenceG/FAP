import { useEffect, useState, type FormEvent } from 'react'
import { useLoad } from '../hooks'
import { Link } from '../router'
import { useSession } from '../session-context'

const MAX_BEDS = 20

/** La fiche « chez moi » : ce qu'il faut savoir quand les autres débarquent. */
export function ChezMoiPage() {
  const { api, me } = useSession()
  const places = useLoad(() => api.places())
  const mine = places.data?.find((p) => p.memberId === me.id)

  const [name, setName] = useState(`Chez ${me.name}`)
  const [address, setAddress] = useState('')
  const [beds, setBeds] = useState('0')
  const [parking, setParking] = useState('')
  const [notes, setNotes] = useState('')
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)

  // La fiche enregistrée remplit le formulaire quand elle arrive.
  useEffect(() => {
    if (!mine) return
    setName(mine.name)
    setAddress(mine.address)
    setBeds(String(mine.beds))
    setParking(mine.parking)
    setNotes(mine.notes)
  }, [mine])

  async function save(event: FormEvent) {
    event.preventDefault()
    try {
      await api.savePlace({ name, address, beds: Number(beds), parking, notes })
      await places.reload()
      setMessage({ text: 'Enregistré.', failed: false })
    } catch (problem) {
      setMessage({ text: (problem as Error).message, failed: true })
    }
  }

  async function remove() {
    if (!window.confirm('Supprimer ta fiche ?')) return
    await api.deletePlace()
    setName(`Chez ${me.name}`)
    setAddress('')
    setBeds('0')
    setParking('')
    setNotes('')
    await places.reload()
    setMessage({ text: 'Fiche supprimée.', failed: false })
  }

  return (
    <>
      <section className="hello">
        <Link to="/groupe" className="muted">
          ← Le groupe
        </Link>
        <h2 className="headline">mon chez-moi.</h2>
      </section>

      <form className="card" onSubmit={save}>
        <label className="field">
          <span>Le nom</span>
          <input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field">
          <span>L'adresse</span>
          <input value={address} maxLength={200} autoComplete="street-address" onChange={(event) => setAddress(event.target.value)} />
        </label>
        <label className="field">
          <span>Couchages en plus du tien</span>
          <input type="number" inputMode="numeric" min={0} max={MAX_BEDS} value={beds} onChange={(event) => setBeds(event.target.value)} />
        </label>
        <label className="field">
          <span>Parking</span>
          <input value={parking} maxLength={200} onChange={(event) => setParking(event.target.value)} />
        </label>
        <label className="field">
          <span>À savoir (digicode, étage, chat…)</span>
          <textarea value={notes} maxLength={500} rows={3} onChange={(event) => setNotes(event.target.value)} />
        </label>
        {message && <p className={message.failed ? 'error' : 'muted'}>{message.text}</p>}
        <button type="submit" className="button button--primary" disabled={name.trim() === '' || beds === ''}>
          Enregistrer
        </button>
      </form>

      {mine && (
        <button type="button" className="button button--danger" onClick={remove}>
          Supprimer ma fiche
        </button>
      )}
    </>
  )
}
