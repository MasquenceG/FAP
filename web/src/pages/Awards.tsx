import { useEffect, useState, type FormEvent } from 'react'
import type { AwardCategory, Awards, Member } from '../api'
import { GroupHeader } from '../GroupHeader'
import { useLoad } from '../hooks'
import { MemberIcon } from '../MemberIcon'
import { useSession } from '../session-context'

const MAX_TITLE = 80

/** Les FAP Awards : des trophées votés en fin d'année. Tant que l'année est ouverte, les votes restent secrets. */
export function AwardsPage() {
  const { api, me, members } = useSession()
  const years = useLoad(() => api.awardYears())
  const [year, setYear] = useState<number | undefined>(undefined)
  const awards = useLoad(() => api.awards(year))
  const [error, setError] = useState<string | null>(null)
  const [title, setTitle] = useState('')

  // Changer d'année recharge ses catégories.
  useEffect(() => {
    void awards.reload()
  }, [year, awards.reload])

  const current = new Date().getFullYear()
  const shown = awards.data
  const isCurrent = shown?.year === current
  const options = [...new Set([current, ...(years.data ?? [])])].sort((a, b) => b - a)

  async function run(action: Promise<Awards>): Promise<boolean> {
    try {
      awards.setData(await action)
      setError(null)
      void years.reload()
      return true
    } catch (problem) {
      setError((problem as Error).message)
      return false
    }
  }

  async function propose(event: FormEvent) {
    event.preventDefault()
    if (await run(api.addCategory(title.trim()))) setTitle('')
  }

  function close() {
    if (shown && window.confirm(`Clore les awards ${shown.year} ? Les résultats seront visibles et on ne pourra plus voter.`)) void run(api.closeAwards(shown.year))
  }

  return (
    <>
      <GroupHeader title="les fap awards." />
      {awards.error && <p className="error">{awards.error}</p>}
      {error && <p className="error">{error}</p>}

      {options.length > 1 && (
        <label className="field">
          <span>L'année</span>
          <select value={shown?.year ?? current} onChange={(event) => setYear(Number(event.target.value))}>
            {options.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      )}

      {shown && shown.categories.length === 0 && (
        <p className="muted">{isCurrent ? 'Aucune catégorie pour l\'instant. Propose la première.' : 'Pas d\'awards cette année-là.'}</p>
      )}
      {shown?.categories.map((category) =>
        shown.closed ? (
          <Podium key={category.id} category={category} members={members} />
        ) : (
          <Ballot key={category.id} category={category} members={members} meId={me.id} isAdmin={me.isAdmin} run={run} />
        ),
      )}

      {shown && isCurrent && !shown.closed && (
        <form className="card" onSubmit={propose}>
          <h3>Proposer une catégorie</h3>
          <label className="field">
            <span>Le trophée</span>
            <input value={title} maxLength={MAX_TITLE} placeholder="Le plus en retard" onChange={(event) => setTitle(event.target.value)} />
          </label>
          <button type="submit" className="button button--primary" disabled={title.trim() === ''}>
            Proposer
          </button>
        </form>
      )}

      {me.isAdmin && shown && isCurrent && !shown.closed && shown.categories.length > 0 && (
        <button type="button" className="button button--danger" onClick={close}>
          Clore les awards
        </button>
      )}
    </>
  )
}

function Ballot({
  category,
  members,
  meId,
  isAdmin,
  run,
}: {
  category: AwardCategory
  members: Member[]
  meId: number
  isAdmin: boolean
  run: (action: Promise<Awards>) => Promise<boolean>
}) {
  const { api } = useSession()
  const canDelete = isAdmin || category.proposedById === meId

  return (
    <section className="card">
      <h3>{category.title}</h3>
      <div className="nominees">
        {members.map((member) => {
          const picked = category.myVote === member.id
          // Retoucher son choix retire le vote.
          return (
            <button
              key={member.id}
              type="button"
              className={picked ? 'nominee nominee--picked' : 'nominee'}
              aria-pressed={picked}
              onClick={() => run(api.voteCategory(category.id, picked ? null : member.id))}
            >
              <MemberIcon icon={member.icon} name={member.name} size="md" />
              <span>{member.name}</span>
            </button>
          )
        })}
      </div>
      <div className="row">
        <small className="muted row__label">
          {category.voterCount} vote{category.voterCount > 1 ? 's' : ''} sur {members.length}
        </small>
        {canDelete && (
          <button type="button" className="button button--small button--danger" onClick={() => window.confirm(`Supprimer « ${category.title} » ?`) && run(api.deleteCategory(category.id))}>
            Supprimer
          </button>
        )}
      </div>
    </section>
  )
}

/** Le palmarès d'une catégorie : le ou les gagnants en grand, puis le décompte. */
function Podium({ category, members }: { category: AwardCategory; members: Member[] }) {
  const result = category.result
  const winners = members.filter((m) => result?.winnerIds.includes(m.id))

  return (
    <section className="card podium">
      <h3>{category.title}</h3>
      {winners.length === 0 && <p className="muted">Personne n'a voté.</p>}
      {winners.map((winner) => (
        <div key={winner.id} className="row">
          <MemberIcon icon={winner.icon} name={winner.name} size="lg" />
          <strong className="podium__winner">{winner.name}</strong>
        </div>
      ))}
      {winners.length > 1 && <small className="muted">Ex æquo.</small>}
      {result && result.tally.length > 0 && (
        <small className="muted">
          {result.tally.map((t) => `${members.find((m) => m.id === t.nomineeId)?.name} ${t.votes}`).join(' · ')}
        </small>
      )}
    </section>
  )
}
