import type { SkiLevel, Trip, TripMember, TripMeForm } from '../api'
import { IconStack, MemberIcon } from '../MemberIcon'
import { useSession } from '../session-context'
import { MIN_GOERS, SKI_LEVELS, type TripUpdate } from '../trips'

const MAX_GUESTS = 9

/** Qui part : ma participation, et le récapitulatif du groupe (au ski : niveaux, locations, forfaits). */
export function TripGoersCard({ trip, update }: { trip: Trip; update: TripUpdate }) {
  const { api, me, members } = useSession()
  const open = trip.status === 'planning' || trip.status === 'ready'
  const mine = trip.members.find((m) => m.memberId === me.id)
  const form: TripMeForm = {
    going: mine?.going ?? true,
    guestCount: mine?.guestCount ?? 0,
    skiLevel: mine?.skiLevel ?? null,
    needsRental: mine?.needsRental ?? false,
    needsPass: mine?.needsPass ?? false,
  }
  const save = (change: Partial<TripMeForm>) => update(api.setMyTrip(trip.id, { ...form, ...change }))

  const goers = trip.members.filter((m) => m.going)
  const absent = trip.members.filter((m) => !m.going)
  const ski = trip.kind === 'ski'

  return (
    <section className="card">
      <h3>Qui part</h3>

      {open && (
        <>
          <div className="segmented segmented--wide" role="group" aria-label="Ta participation">
            <button type="button" className={form.going ? 'is-on' : ''} aria-pressed={form.going} onClick={() => save({ going: true })}>
              Je pars
            </button>
            <button type="button" className={form.going ? '' : 'is-off'} aria-pressed={!form.going} onClick={() => save({ going: false })}>
              Je ne pars pas
            </button>
          </div>
          {!form.going && <p className="muted">Tu gardes la lecture, mais tu ne votes plus et on ne te relance plus.</p>}

          {form.going && (
            <>
              <div className="row">
                <span className="row__label">Tes invités</span>
                <button type="button" className="button button--small" aria-label="Un invité de moins" disabled={form.guestCount <= 0} onClick={() => save({ guestCount: form.guestCount - 1 })}>
                  −
                </button>
                <span className="count" aria-live="polite">
                  {form.guestCount}
                </span>
                <button type="button" className="button button--small" aria-label="Un invité de plus" disabled={form.guestCount >= MAX_GUESTS} onClick={() => save({ guestCount: form.guestCount + 1 })}>
                  +
                </button>
              </div>

              {ski && (
                <>
                  <label className="field">
                    <span>Ton niveau de ski</span>
                    <select value={form.skiLevel ?? ''} onChange={(event) => save({ skiLevel: (event.target.value || null) as SkiLevel | null })}>
                      <option value="">Je ne sais pas encore</option>
                      {SKI_LEVELS.map(({ level, label }) => (
                        <option key={level} value={level}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="check-row">
                    <input type="checkbox" checked={form.needsRental} onChange={(event) => save({ needsRental: event.target.checked })} />
                    <span>J'ai besoin de louer le matos</span>
                  </label>
                  <label className="check-row">
                    <input type="checkbox" checked={form.needsPass} onChange={(event) => save({ needsPass: event.target.checked })} />
                    <span>Il me faut un forfait</span>
                  </label>
                </>
              )}
            </>
          )}
        </>
      )}

      {trip.belowMinimum && (
        <p className="error">
          Ils ne sont que {goers.length} à partir : il en faut {MIN_GOERS} au moins pour que le voyage tienne.
        </p>
      )}

      <div className="facts">
        {goers.map((member) => (
          <Goer key={member.memberId} member={member} ski={ski} />
        ))}
        {absent.length > 0 && (
          <div className="line">
            <span className="row__label muted">Ne partent pas</span>
            <IconStack members={members.filter((m) => absent.some((a) => a.memberId === m.id))} />
          </div>
        )}
      </div>

      <p className="muted">
        {trip.peopleCount} personne{trip.peopleCount > 1 ? 's' : ''} au total, invités compris.
      </p>
      {ski && <SkiSummary goers={goers} />}
    </section>
  )
}

function Goer({ member, ski }: { member: TripMember; ski: boolean }) {
  const { members } = useSession()
  const who = members.find((m) => m.id === member.memberId)
  if (!who) return null
  const level = SKI_LEVELS.find((l) => l.level === member.skiLevel)?.label
  return (
    <div className="line">
      <MemberIcon icon={who.icon} name={who.name} size="sm" />
      <span className="row__label">
        <strong>{who.name}</strong>
        {member.guestCount > 0 && <small className="muted">+{member.guestCount} invité{member.guestCount > 1 ? 's' : ''}</small>}
        {ski && level && <small className="muted">{level}</small>}
      </span>
    </div>
  )
}

/** Au ski : combien de chaque niveau, de locations et de forfaits. */
function SkiSummary({ goers }: { goers: TripMember[] }) {
  const levels = SKI_LEVELS.map(({ level, label }) => ({ label, count: goers.filter((g) => g.skiLevel === level).length })).filter((l) => l.count > 0)
  const unknown = goers.filter((g) => g.skiLevel === null).length
  return (
    <dl className="facts">
      <div>
        <dt className="muted">Niveaux</dt>
        <dd>
          {levels.length === 0 && unknown === goers.length
            ? 'Personne ne l\'a dit.'
            : [...levels.map((l) => `${l.count} ${l.label.toLowerCase()}`), ...(unknown > 0 ? [`${unknown} sans niveau`] : [])].join(' · ')}
        </dd>
      </div>
      <div>
        <dt className="muted">Matos et forfaits</dt>
        <dd>
          {goers.filter((g) => g.needsRental).length} location{goers.filter((g) => g.needsRental).length > 1 ? 's' : ''} ·{' '}
          {goers.filter((g) => g.needsPass).length} forfait{goers.filter((g) => g.needsPass).length > 1 ? 's' : ''}
        </dd>
      </div>
    </dl>
  )
}
