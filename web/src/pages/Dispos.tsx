import type { Availability, CalendarSlot, Member, Weekend } from '../api'
import { shortSlotLabel, slotKey, weekendLabel } from '../dates'
import { useLoad } from '../hooks'
import { IconRow, type IconState } from '../MemberIcon'
import { useSession } from '../session-context'

const WEEKS = 8

const ICON_STATE: Record<Availability, IconState> = { free: 'on', busy: 'off', unknown: 'unknown' }

export function DisposPage() {
  const { api, me, members } = useSession()
  const calendar = useLoad(() => api.calendar(WEEKS))

  const isFree = (slot: CalendarSlot) => slot.statuses.find((s) => s.memberId === me.id)?.status === 'free'

  /** Applique tout de suite le changement à l'écran, puis l'envoie ; en cas d'échec on recharge. */
  async function setSlots(slots: CalendarSlot[], status: Availability) {
    const keys = new Set(slots.map(slotKey))
    calendar.setData(
      (weekends) =>
        weekends?.map((weekend) => ({
          ...weekend,
          slots: weekend.slots.map((slot) =>
            keys.has(slotKey(slot))
              ? { ...slot, statuses: slot.statuses.map((s) => (s.memberId === me.id ? { ...s, status } : s)) }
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

  return (
    <>
      <h2>Mes dispos</h2>
      <p className="legend muted">
        Touche un créneau pour dire que tu es dispo, retouche-le pour l'enlever. Le bouton du week-end prend ou
        enlève les trois d'un coup.
      </p>

      {calendar.error && <p className="muted">{calendar.error}</p>}
      {calendar.data?.map((weekend) => (
        <WeekendCard
          key={weekend.friday}
          members={members}
          weekend={weekend}
          isFree={isFree}
          onToggle={(slot) => setSlots([slot], isFree(slot) ? 'busy' : 'free')}
          onWeekend={(status) => setSlots(weekend.slots, status)}
        />
      ))}
    </>
  )
}

function WeekendCard({
  members,
  weekend,
  isFree,
  onToggle,
  onWeekend,
}: {
  members: Member[]
  weekend: Weekend
  isFree: (slot: CalendarSlot) => boolean
  onToggle: (slot: CalendarSlot) => void
  onWeekend: (status: Availability) => void
}) {
  // Dès qu'un créneau est pris, le bouton sert à tout enlever ; sinon, à tout prendre.
  const anyFree = weekend.slots.some(isFree)
  return (
    <section className="card">
      <div className="row">
        <h3 className="row__label">{weekendLabel(weekend.friday)}</h3>
        <button type="button" className="button button--small" onClick={() => onWeekend(anyFree ? 'busy' : 'free')}>
          {anyFree ? 'Pas dispo' : 'Dispo'}
        </button>
      </div>
      {weekend.slots.map((slot) => {
        const free = slot.statuses.filter((s) => s.status === 'free').length
        return (
          <button
            key={slotKey(slot)}
            type="button"
            className={isFree(slot) ? 'slot slot--free' : 'slot'}
            aria-pressed={isFree(slot)}
            onClick={() => onToggle(slot)}
          >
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
