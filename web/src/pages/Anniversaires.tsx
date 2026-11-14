import { useEffect, useState, type FormEvent } from 'react'
import { monthDayLabel } from '../dates'
import { GroupHeader } from '../GroupHeader'
import { useLoad } from '../hooks'
import { MemberIcon } from '../MemberIcon'
import { useSession } from '../session-context'
import { countdown } from '../trips'

const MONTHS = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(new Date(2024, i, 1)))

/** Ma date d'anniversaire, puis les prochains du groupe. */
export function AnniversairesPage() {
  const { api, me, members } = useSession()
  const birthdays = useLoad(() => api.birthdays())
  const mine = birthdays.data?.find((b) => b.memberId === me.id)

  const [month, setMonth] = useState('1')
  const [day, setDay] = useState('')
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)

  // La date enregistrée remplit le formulaire quand elle arrive.
  useEffect(() => {
    if (!mine) return
    setMonth(String(mine.month))
    setDay(String(mine.day))
  }, [mine])

  async function save(event: FormEvent) {
    event.preventDefault()
    try {
      await api.setBirthday(Number(month), Number(day))
      await birthdays.reload()
      setMessage({ text: 'Enregistré.', failed: false })
    } catch (problem) {
      setMessage({ text: (problem as Error).message, failed: true })
    }
  }

  async function clear() {
    await api.setBirthday(null, null)
    setDay('')
    await birthdays.reload()
    setMessage({ text: 'Date effacée.', failed: false })
  }

  return (
    <>
      <GroupHeader title="les anniversaires." />

      <form className="card" onSubmit={save}>
        <h3>Ma date</h3>
        <div className="row">
          <label className="field row__label">
            <span>Le jour</span>
            <input type="number" inputMode="numeric" min={1} max={31} value={day} onChange={(event) => setDay(event.target.value)} />
          </label>
          <label className="field row__label">
            <span>Le mois</span>
            <select value={month} onChange={(event) => setMonth(event.target.value)}>
              {MONTHS.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted hint">Pas l'année : on ne rappelle l'âge de personne.</p>
        {message && <p className={message.failed ? 'error' : 'muted'}>{message.text}</p>}
        <button type="submit" className="button button--primary" disabled={day === ''}>
          Enregistrer
        </button>
        {mine && (
          <button type="button" className="button button--danger" onClick={clear}>
            Effacer ma date
          </button>
        )}
      </form>

      <section className="card">
        <h3>Les prochains</h3>
        {birthdays.error && <p className="error">{birthdays.error}</p>}
        {birthdays.data?.length === 0 && <p className="muted">Personne n'a donné sa date pour l'instant.</p>}
        {birthdays.data?.map((birthday) => {
          const member = members.find((m) => m.id === birthday.memberId)
          if (!member) return null
          return (
            <div key={birthday.memberId} className="line">
              <MemberIcon icon={member.icon} name={member.name} />
              <span className="row__label">
                <strong>{member.name}</strong>
                <small className="muted">{monthDayLabel(birthday.month, birthday.day)}</small>
              </span>
              <span className={birthday.daysUntil <= 7 ? 'badge' : 'muted'}>{countdown(birthday.daysUntil)}</span>
            </div>
          )
        })}
      </section>
    </>
  )
}
