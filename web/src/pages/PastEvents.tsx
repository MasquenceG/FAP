import { slotLabel } from '../dates'
import { useLoad } from '../hooks'
import { IconStack } from '../MemberIcon'
import { Link } from '../router'
import { useSession } from '../session-context'

/** L'historique : qui était là, chez qui. */
export function PastEventsPage() {
  const { api, members } = useSession()
  const history = useLoad(() => api.history())

  return (
    <>
      <section className="hello">
        <Link to="/groupe" className="muted">
          ← Le groupe
        </Link>
        <h2 className="headline">les soirées passées.</h2>
      </section>

      <section className="card">
        {history.data?.length === 0 && <p className="muted">Aucune soirée passée pour l'instant.</p>}
        {history.data?.map((event) => {
          const host = members.find((m) => m.id === event.hostId)
          return (
            <Link key={event.pollId} to={`/sondages/${event.pollId}`} className="line">
              <span className="row__label">
                <strong>{event.title}</strong>
                <small className="muted">
                  {slotLabel(event)}
                  {host && ` · chez ${host.name}`}
                  {event.guestCount > 0 && ` · +${event.guestCount}`}
                </small>
              </span>
              <IconStack members={members.filter((m) => event.attendeeIds.includes(m.id))} />
            </Link>
          )
        })}
      </section>
    </>
  )
}
