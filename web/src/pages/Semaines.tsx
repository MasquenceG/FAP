import type { Week, WeekStatus } from '../api'
import { weekLabel } from '../dates'
import { useLoad } from '../hooks'
import { IconStack } from '../MemberIcon'
import { Link } from '../router'
import { useSession } from '../session-context'

const CHOICES: { status: WeekStatus; label: string; className: string }[] = [
  { status: 'possible', label: 'Possible', className: 'is-on' },
  { status: 'booked', label: 'Congés posés', className: 'is-maybe' },
  { status: 'impossible', label: 'Impossible', className: 'is-off' },
]

/** Une semaine « tient » pour quelqu'un s'il est possible ou si ses congés sont posés. */
const holds = (status: WeekStatus | null) => status === 'possible' || status === 'booked'

/** Les 26 prochaines semaines : chacun dit lesquelles lui vont, pour choisir les vacances. */
export function SemainesPage() {
  const { api, me, members } = useSession()
  const weeks = useLoad(() => api.weeks(26))

  const mine = (week: Week) => week.statuses.find((s) => s.memberId === me.id)?.status ?? null

  /** Applique tout de suite le choix à l'écran, puis l'envoie ; en cas d'échec on recharge. Retoucher le choix actif l'efface. */
  async function choose(week: Week, status: WeekStatus) {
    const next = mine(week) === status ? null : status
    weeks.setData(
      (all) =>
        all?.map((w) =>
          w.weekStart === week.weekStart
            ? { ...w, statuses: w.statuses.map((s) => (s.memberId === me.id ? { ...s, status: next } : s)) }
            : w,
        ) ?? null,
    )
    try {
      await api.setWeeks([{ weekStart: week.weekStart, status: next }])
    } catch {
      await weeks.reload()
    }
  }

  return (
    <>
      <section className="hello">
        <Link to="/voyages" className="muted">
          ← Les voyages
        </Link>
        <h2 className="headline">mes semaines.</h2>
        <p className="legend muted">Dis quelles semaines te vont. Retouche ton choix pour l'effacer.</p>
      </section>

      {weeks.error && <p className="error">{weeks.error}</p>}
      {weeks.data?.map((week) => {
        const current = mine(week)
        const holding = members.filter((m) => holds(week.statuses.find((s) => s.memberId === m.id)?.status ?? null))
        return (
          <section key={week.weekStart} className="card">
            <div className="row">
              <h3 className="row__label">{weekLabel(week.weekStart)}</h3>
              <IconStack members={holding} />
              <span className="count">{holding.length}/5</span>
            </div>
            <div className="segmented segmented--compact" role="group" aria-label={`Ta semaine du ${weekLabel(week.weekStart)}`}>
              {CHOICES.map(({ status, label, className }) => (
                <button
                  key={status}
                  type="button"
                  className={current === status ? className : ''}
                  aria-pressed={current === status}
                  onClick={() => choose(week, status)}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>
        )
      })}
    </>
  )
}
