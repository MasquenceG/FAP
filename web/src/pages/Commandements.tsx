import { useRef, useState, type FormEvent } from 'react'
import type { Member, Proposal, Rule, Rules } from '../api'
import { GroupHeader } from '../GroupHeader'
import { useLoad } from '../hooks'
import { IconStack, MemberIcon } from '../MemberIcon'
import { useSession } from '../session-context'

const MAX_TEXT = 140

/** Les commandements FAP : la liste en vigueur, les propositions en attente, et de quoi en proposer. */
export function CommandementsPage() {
  const { api, me, members } = useSession()
  const data = useLoad(() => api.rules())
  const [error, setError] = useState<string | null>(null)
  // La règle qu'on veut modifier, ou `null` pour proposer une nouvelle règle.
  const [target, setTarget] = useState<Rule | null>(null)
  const [text, setText] = useState('')
  const form = useRef<HTMLFormElement>(null)

  async function run(action: Promise<Rules>): Promise<boolean> {
    try {
      data.setData(await action)
      setError(null)
      return true
    } catch (problem) {
      setError((problem as Error).message)
      return false
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (await run(api.propose(text.trim(), target?.id ?? null))) {
      setText('')
      setTarget(null)
    }
  }

  function amend(rule: Rule) {
    setTarget(rule)
    setText(rule.text)
    form.current?.scrollIntoView({ behavior: 'smooth' })
  }

  // Un tap échange avec le voisin tout de suite ; si l'API refuse, on recharge la vraie liste.
  async function move(index: number, step: -1 | 1) {
    const current = data.data
    if (!current) return
    const next = [...current.rules]
    const [moved] = next.splice(index, 1)
    next.splice(index + step, 0, moved)
    data.setData({ ...current, rules: next })
    try {
      data.setData(await api.reorderRules(next.map((r) => r.id)))
      setError(null)
    } catch (problem) {
      setError((problem as Error).message)
      void data.reload()
    }
  }

  function remove(rule: Rule) {
    if (window.confirm(`Supprimer ce commandement ?\n« ${rule.text} »`)) void run(api.deleteRule(rule.id))
  }

  const rules = data.data?.rules ?? []
  const proposals = data.data?.proposals ?? []

  return (
    <>
      <GroupHeader title="les commandements." />
      {data.error && <p className="error">{data.error}</p>}
      {error && <p className="error">{error}</p>}

      <section className="card commandments">
        {data.data && rules.length === 0 && <p className="muted">Aucun commandement pour l'instant. À vous d'en écrire.</p>}
        <ol className="commandments__list">
          {rules.map((rule, index) => (
            <li key={rule.id} className="commandment">
              <p className="commandment__text">{rule.text}</p>
              <div className="row row--wrap">
                {me.isAdmin && (
                  <div className="commandment__move">
                    <button type="button" className="button button--small button--round" aria-label="Monter" disabled={index === 0} onClick={() => move(index, -1)}>
                      ↑
                    </button>
                    <button type="button" className="button button--small button--round" aria-label="Descendre" disabled={index === rules.length - 1} onClick={() => move(index, 1)}>
                      ↓
                    </button>
                  </div>
                )}
                <button type="button" className="button button--small" onClick={() => amend(rule)}>
                  Proposer une modification
                </button>
                {me.isAdmin && (
                  <button type="button" className="button button--small button--danger" onClick={() => remove(rule)}>
                    Supprimer
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {proposals.length > 0 && (
        <section className="section">
          <h3>En attente</h3>
          {proposals.map((proposal) => (
            <ProposalCard
              key={proposal.id}
              proposal={proposal}
              rule={rules.find((r) => r.id === proposal.ruleId)}
              run={run}
              meId={me.id}
              isAdmin={me.isAdmin}
              members={members}
            />
          ))}
        </section>
      )}

      <form ref={form} className="card" onSubmit={submit}>
        <h3>{target ? 'Modifier un commandement' : 'Proposer une règle'}</h3>
        {target && (
          <p className="muted">
            Tu proposes de remplacer « {target.text} ».{' '}
            <button
              type="button"
              className="link"
              onClick={() => {
                setTarget(null)
                setText('')
              }}
            >
              Plutôt une nouvelle règle
            </button>
          </p>
        )}
        <label className="field">
          <span>{target ? 'Le nouveau texte' : 'Ta règle'}</span>
          <textarea value={text} maxLength={MAX_TEXT} rows={3} onChange={(event) => setText(event.target.value)} />
        </label>
        <small className="muted">{text.length} / {MAX_TEXT}</small>
        <button type="submit" className="button button--primary" disabled={text.trim() === ''}>
          Proposer
        </button>
      </form>
    </>
  )
}

function ProposalCard({
  proposal,
  rule,
  run,
  meId,
  isAdmin,
  members,
}: {
  proposal: Proposal
  rule: Rule | undefined
  run: (action: Promise<Rules>) => Promise<boolean>
  meId: number
  isAdmin: boolean
  members: Member[]
}) {
  const { api } = useSession()
  const author = members.find((m) => m.id === proposal.authorId)
  const mine = proposal.opinions.find((o) => o.memberId === meId)?.inFavor ?? null
  const voters = (inFavor: boolean) => members.filter((m) => proposal.opinions.some((o) => o.memberId === m.id && o.inFavor === inFavor))
  const pros = voters(true)
  const cons = voters(false)

  // Retoucher le pouce déjà levé le retire.
  const thumb = (inFavor: boolean) => run(api.giveOpinion(proposal.id, mine === inFavor ? null : inFavor))

  return (
    <div className="card">
      <p className="commandment__text">« {proposal.text} »</p>
      {rule && <small className="muted">À la place de « {rule.text} »</small>}
      {!proposal.ruleId && <small className="muted">Nouvelle règle</small>}
      {author && (
        <div className="row">
          <MemberIcon icon={author.icon} name={author.name} size="sm" />
          <small className="muted">Proposé par {author.name}</small>
        </div>
      )}

      <div className="row">
        <button type="button" className={`button button--small${mine === true ? ' button--accent' : ''}`} aria-pressed={mine === true} onClick={() => thumb(true)}>
          Pour
        </button>
        <IconStack members={pros} />
        <span className="row__label" />
        <IconStack members={cons} />
        <button type="button" className={`button button--small${mine === false ? ' button--accent' : ''}`} aria-pressed={mine === false} onClick={() => thumb(false)}>
          Contre
        </button>
      </div>

      <div className="row row--wrap">
        {isAdmin && (
          <>
            <button type="button" className="button button--small button--accent" onClick={() => run(api.acceptProposal(proposal.id))}>
              Accepter
            </button>
            <button type="button" className="button button--small button--danger" onClick={() => run(api.rejectProposal(proposal.id))}>
              Refuser
            </button>
          </>
        )}
        {proposal.authorId === meId && (
          <button type="button" className="button button--small" onClick={() => run(api.withdrawProposal(proposal.id))}>
            Retirer
          </button>
        )}
      </div>
    </div>
  )
}
