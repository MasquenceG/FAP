import type { Availability, CalendarSlot, Member, Weekend } from '../api'
import { slotKey, slotName, weekendLabel } from '../dates'
import { useLoad } from '../hooks'
import { IconStack } from '../MemberIcon'
import { useSession } from '../session-context'

const WEEKS = 8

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
      <section className="hello">
        <h2 className="headline">t'es là quand ?</h2>
        <p className="legend muted">
          Touche un créneau pour dire que tu viens. Le bouton prend ou enlève tout le week-end.
        </p>
      </section>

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
        <button
          type="button"
          className={anyFree ? 'button button--small button--danger' : 'button button--small button--accent'}
          onClick={() => onWeekend(anyFree ? 'busy' : 'free')}
        >
          {anyFree ? 'Pas dispo' : 'Dispo'}
        </button>
      </div>
      {weekend.slots.map((slot) => {
        // On ne montre que ceux qui viennent : c'est ce qui compte pour choisir une date.
        const free = members.filter((m) => slot.statuses.some((s) => s.memberId === m.id && s.status === 'free'))
        return (
          <button
            key={slotKey(slot)}
            type="button"
            className={isFree(slot) ? 'slot slot--free' : 'slot'}
            aria-pressed={isFree(slot)}
            onClick={() => onToggle(slot)}
          >
            <span className="slot__label">{slotName(slot)}</span>
            <IconStack members={free} />
            <span className="count">{free.length}/5</span>
          </button>
        )
      })}
    </section>
  )
}
