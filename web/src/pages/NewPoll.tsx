import { useEffect, useState } from 'react'
import type { CalendarSlot, DayPart, SlotRef } from '../api'
import { shortSlotLabel, slotKey, slotLabel, toIso, weekendLabel } from '../dates'
import { useLoad } from '../hooks'
import { IconRow } from '../MemberIcon'
import { navigate } from '../router'
import { useSession } from '../session-context'

const WEEKS = 6
const MAX_SLOTS = 8
const MIN_ATTENDEES = 3

const freeCount = (slot: CalendarSlot) => slot.statuses.filter((s) => s.status === 'free').length

export function NewPollPage() {
  const { api, members } = useSession()
  const calendar = useLoad(() => api.calendar(WEEKS))
  const [title, setTitle] = useState('Soirée')
  const [selected, setSelected] = useState<Map<string, SlotRef> | null>(null)
  const [extraDate, setExtraDate] = useState('')
  const [extraPart, setExtraPart] = useState<DayPart>('evening')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  // Présélection : les trois créneaux où le plus de monde est libre, s'ils tiennent à 3.
  useEffect(() => {
    if (!calendar.data || selected) return
    const best = calendar.data
      .flatMap((weekend) => weekend.slots)
      .filter((slot) => freeCount(slot) >= MIN_ATTENDEES)
      .sort((a, b) => freeCount(b) - freeCount(a))
      .slice(0, 3)
    setSelected(new Map(best.map((slot) => [slotKey(slot), { date: slot.date, part: slot.part }])))
  }, [calendar.data, selected])

  const picked = selected ?? new Map<string, SlotRef>()
  const calendarKeys = new Set(calendar.data?.flatMap((weekend) => weekend.slots.map(slotKey)))
  const extras = [...picked.values()].filter((slot) => !calendarKeys.has(slotKey(slot)))

  function toggle(slot: SlotRef) {
    const next = new Map(picked)
    const key = slotKey(slot)
    if (next.has(key)) next.delete(key)
    else if (next.size < MAX_SLOTS) next.set(key, { date: slot.date, part: slot.part })
    setSelected(next)
  }

  function addExtra() {
    if (!extraDate) return
    const slot = { date: extraDate, part: extraPart }
    if (!picked.has(slotKey(slot))) toggle(slot)
    setExtraDate('')
  }

  async function submit() {
    setSending(true)
    setError(null)
    try {
      const poll = await api.createPoll(title, [...picked.values()])
      navigate(`/sondages/${poll.id}`)
    } catch (problem) {
      setError((problem as Error).message)
      setSending(false)
    }
  }

  return (
    <>
      <h2>Nouveau sondage</h2>

      <section className="card">
        <label className="field">
          <span>C'est pour quoi ?</span>
          <input value={title} maxLength={60} onChange={(event) => setTitle(event.target.value)} />
        </label>
      </section>

      <p className="legend muted">
        Touche les créneaux à proposer ({MAX_SLOTS} au plus). Les meilleurs d'après les dispos de chacun sont déjà
        sélectionnés, en violet.
      </p>

      {calendar.data?.map((weekend) => (
        <section key={weekend.friday} className="card">
          <h3>{weekendLabel(weekend.friday)}</h3>
          {weekend.slots.map((slot) => {
            const free = freeCount(slot)
            return (
              <button
                key={slotKey(slot)}
                type="button"
                className={picked.has(slotKey(slot)) ? 'slot slot--picked' : 'slot'}
                aria-pressed={picked.has(slotKey(slot))}
                onClick={() => toggle(slot)}
              >
                <span className="slot__label">{shortSlotLabel(slot)}</span>
                <IconRow
                  members={members}
                  stateOf={(member) => {
                    const status = slot.statuses.find((s) => s.memberId === member.id)?.status
                    return status === 'free' ? 'on' : status === 'busy' ? 'off' : 'unknown'
                  }}
                />
                <span className={free >= MIN_ATTENDEES ? 'count count--ok' : 'count'}>{free}/5</span>
              </button>
            )
          })}
        </section>
      ))}

      <section className="card">
        <h3>Un autre créneau</h3>
        {extras.map((slot) => (
          <button key={slotKey(slot)} type="button" className="slot slot--picked" onClick={() => toggle(slot)}>
            <span className="check" aria-hidden="true" />
            <span className="slot__label">{slotLabel(slot)}</span>
          </button>
        ))}
        <div className="row">
          <input
            type="date"
            aria-label="Date"
            value={extraDate}
            min={toIso(new Date())}
            onChange={(event) => setExtraDate(event.target.value)}
          />
          <select aria-label="Moment" value={extraPart} onChange={(event) => setExtraPart(event.target.value as DayPart)}>
            <option value="evening">Soir</option>
            <option value="day">Journée</option>
          </select>
          <button type="button" className="button button--small" disabled={!extraDate} onClick={addExtra}>
            Ajouter
          </button>
        </div>
      </section>

      {error && <p className="error">{error}</p>}
      <button
        type="button"
        className="button button--primary"
        disabled={sending || picked.size === 0 || title.trim() === ''}
        onClick={submit}
      >
        Lancer le sondage ({picked.size} créneau{picked.size > 1 ? 'x' : ''})
      </button>
    </>
  )
}
