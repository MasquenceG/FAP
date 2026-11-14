import { useState, type FormEvent } from 'react'
import type { Rule, Rules } from '../api'
import { GroupHeader } from '../GroupHeader'
import { useLoad } from '../hooks'
import { useSession } from '../session-context'

const MAX_TEXT = 140

/** Les commandements FAP : tout le monde les lit, seul l'admin les écrit, les modifie, les supprime et les ordonne. */
export function CommandementsPage() {
  const { api, me } = useSession()
  const data = useLoad(() => api.rules())
  const [error, setError] = useState<string | null>(null)
  // Le commandement en cours de modification, avec son texte en cours de frappe.
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null)
  const [draft, setDraft] = useState('')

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

  async function add(event: FormEvent) {
    event.preventDefault()
    if (await run(api.addRule(draft.trim()))) setDraft('')
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (editing && (await run(api.editRule(editing.id, editing.text.trim())))) setEditing(null)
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

  return (
    <>
      <GroupHeader title="les commandements." />
      {data.error && <p className="error">{data.error}</p>}
      {error && <p className="error">{error}</p>}

      <section className="card commandments">
        {data.data && rules.length === 0 && <p className="muted">Aucun commandement pour l'instant. Les tables de la loi sont encore vierges.</p>}
        <ol className="commandments__list">
          {rules.map((rule, index) => (
            <li key={rule.id} className="commandment">
              {editing?.id === rule.id ? (
                <form className="commandment__edit" onSubmit={save}>
                  <label className="field">
                    <span>Le nouveau texte</span>
                    <textarea value={editing.text} maxLength={MAX_TEXT} rows={3} onChange={(event) => setEditing({ id: rule.id, text: event.target.value })} />
                  </label>
                  <small className="muted">{editing.text.length} / {MAX_TEXT}</small>
                  <div className="row row--wrap">
                    <button type="submit" className="button button--small button--primary" disabled={editing.text.trim() === ''}>
                      Enregistrer
                    </button>
                    <button type="button" className="button button--small" onClick={() => setEditing(null)}>
                      Annuler
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="commandment__text">{rule.text}</p>
                  {me.isAdmin && (
                    <div className="row row--wrap">
                      <div className="commandment__move">
                        <button type="button" className="button button--small button--round" aria-label="Monter" disabled={index === 0} onClick={() => move(index, -1)}>
                          ↑
                        </button>
                        <button type="button" className="button button--small button--round" aria-label="Descendre" disabled={index === rules.length - 1} onClick={() => move(index, 1)}>
                          ↓
                        </button>
                      </div>
                      <button type="button" className="button button--small" onClick={() => setEditing({ id: rule.id, text: rule.text })}>
                        Modifier
                      </button>
                      <button type="button" className="button button--small button--danger" onClick={() => remove(rule)}>
                        Supprimer
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ol>
      </section>

      {me.isAdmin && (
        <form className="card" onSubmit={add}>
          <h3>Ajouter un commandement</h3>
          <label className="field">
            <span>Le texte</span>
            <textarea value={draft} maxLength={MAX_TEXT} rows={3} onChange={(event) => setDraft(event.target.value)} />
          </label>
          <small className="muted">{draft.length} / {MAX_TEXT}</small>
          <button type="submit" className="button button--primary" disabled={draft.trim() === ''}>
            Ajouter
          </button>
        </form>
      )}
    </>
  )
}
