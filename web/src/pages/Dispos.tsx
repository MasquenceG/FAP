import type { Availability, CalendarSlot, Member, Recurring, Weekend } from '../api'
import { shortSlotLabel, slotKey, weekendLabel } from '../dates'
import { useLoad } from '../hooks'
import { IconRow, type IconState } from '../MemberIcon'
import { useSession } from '../session-context'

const WEEKS = 8

const HABITS: { key: keyof Recurring; label: string }[] = [
  { key: 'friEvening', label: 'Vendredi soir' },
  { key: 'satDay', label: 'Samedi journée' },
  { key: 'satEvening', label: 'Samedi soir' },
]

const ICON_STATE: Record<Availability, IconState> = { free: 'on', busy: 'off', unknown: 'unknown' }

export function DisposPage() {
  const { api, me, members } = useSession()
  const calendar = useLoad(() => api.calendar(WEEKS))
  const recurring = useLoad(() => api.recurring())

  const myStatus = (slot: CalendarSlot) => slot.statuses.find((s) => s.memberId === me.id)?.status ?? 'unknown'

  /** Applique tout de suite le changement à l'écran, puis l'envoie ; en cas d'échec on recharge. */
  async function setSlots(slots: CalendarSlot[], status: Availability) {
    const keys = new Set(slots.map(slotKey))
    calendar.setData(
      (weekends) =>
        weekends?.map((weekend) => ({
          ...weekend,
          slots: weekend.slots.map((slot) =>
            keys.has(slotKey(slot))
              ? {
                  ...slot,
                  statuses: slot.statuses.map((s) => (s.memberId === me.id ? { ...s, status, overridden: true } : s)),
                }
              : slot,
          ),
        })) ?? null,
    )
    try {
      await api.setAvailability(slots.map(({ date, part }) => ({ date, part, status })))
    } catch {
      await calendar.reload()
    }
  }

  async function setHabit(key: keyof Recurring, value: boolean) {
    if (!recurring.data) return
    // Retaper sur le choix actif l'efface.
    const next = { ...recurring.data, [key]: recurring.data[key] === value ? null : value }
    recurring.setData(next)
    await api.setRecurring(next)
    await calendar.reload()
  }

  return (
    <>
      <h2>Mes dispos</h2>

      <section className="card">
        <h3>Mes habitudes</h3>
        <p className="muted">Dis une fois quand tu es libre en général. Tu ajusteras au cas par cas en dessous.</p>
        {HABITS.map(({ key, label }) => (
          <div key={key} className="row">
            <span className="row__label">{label}</span>
            <div className="segmented">
              <button
                type="button"
                className={recurring.data?.[key] === true ? 'is-on' : ''}
                onClick={() => setHabit(key, true)}
              >
                Libre
              </button>
              <button
                type="button"
                className={recurring.data?.[key] === false ? 'is-off' : ''}
                onClick={() => setHabit(key, false)}
              >
                Pris
              </button>
            </div>
          </div>
        ))}
      </section>

      <p className="legend muted">
        Touche un créneau pour changer ta dispo. Icône allumée : libre. Éteinte : pris. En pointillés : on ne sait pas.
      </p>

      {calendar.error && <p className="muted">{calendar.error}</p>}
      {calendar.data?.map((weekend) => (
        <WeekendCard
          key={weekend.friday}
          members={members}
          weekend={weekend}
          myStatus={myStatus}
          onToggle={(slot) => setSlots([slot], myStatus(slot) === 'free' ? 'busy' : 'free')}
          onWeekend={(status) => setSlots(weekend.slots, status)}
        />
      ))}
    </>
  )
}

function WeekendCard({
  members,
  weekend,
  myStatus,
  onToggle,
  onWeekend,
}: {
  members: Member[]
  weekend: Weekend
  myStatus: (slot: CalendarSlot) => Availability
  onToggle: (slot: CalendarSlot) => void
  onWeekend: (status: Availability) => void
}) {
  const allBusy = weekend.slots.every((slot) => myStatus(slot) === 'busy')
  return (
    <section className="card">
      <div className="row">
        <h3 className="row__label">{weekendLabel(weekend.friday)}</h3>
        <button type="button" className="button button--small" onClick={() => onWeekend(allBusy ? 'free' : 'busy')}>
          {allBusy ? 'Finalement dispo' : 'Pas dispo'}
        </button>
      </div>
      {weekend.slots.map((slot) => {
        const free = slot.statuses.filter((s) => s.status === 'free').length
        return (
          <button key={slotKey(slot)} type="button" className={`slot slot--${myStatus(slot)}`} onClick={() => onToggle(slot)}>
            <span className="slot__label">{shortSlotLabel(slot)}</span>
            <IconRow
              members={members}
              stateOf={(member) => ICON_STATE[slot.statuses.find((s) => s.memberId === member.id)?.status ?? 'unknown']}
            />
            <span className={free >= 3 ? 'count count--ok' : 'count'}>{free}/5</span>
          </button>
        )
      })}
    </section>
  )
}
