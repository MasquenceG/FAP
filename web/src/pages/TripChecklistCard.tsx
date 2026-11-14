import { useState, type FormEvent } from 'react'
import type { Member, Trip, TripTask } from '../api'
import { dayLabel } from '../dates'
import { useSession } from '../session-context'
import type { TripUpdate } from '../trips'

const MAX_LABEL = 100

function AssigneeSelect({ label, value, members, onChange }: { label: string; value: number | null; members: Member[]; onChange: (id: number | null) => void }) {
  return (
    <select aria-label={label} value={value ?? ''} onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}>
      <option value="">Personne</option>
      {members.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </select>
  )
}

/** La checklist : des tâches avec un responsable et une échéance, disponible à toutes les étapes. */
export function TripChecklistCard({ trip, update }: { trip: Trip; update: TripUpdate }) {
  const { api, members } = useSession()
  const open = trip.status === 'planning' || trip.status === 'ready'
  const [label, setLabel] = useState('')
  const [assigneeId, setAssigneeId] = useState<number | null>(null)
  const [dueDate, setDueDate] = useState('')

  async function add(event: FormEvent) {
    event.preventDefault()
    await update(api.addTask(trip.id, { label: label.trim(), assigneeId, dueDate: dueDate || null, done: false }))
    setLabel('')
    setAssigneeId(null)
    setDueDate('')
  }

  return (
    <section className="card">
      <h3>Checklist</h3>
      {trip.tasks.length === 0 && <p className="muted">Rien à faire pour l'instant. Billets, courses, assurance…</p>}
      {trip.tasks.map((task) => (
        <Task key={task.id} trip={trip} task={task} members={members} update={update} />
      ))}

      {open && (
        <form className="option-form" onSubmit={add}>
          <input aria-label="Nouvelle tâche" placeholder="Ajouter une tâche" value={label} maxLength={MAX_LABEL} onChange={(event) => setLabel(event.target.value)} />
          <div className="row">
            <AssigneeSelect label="Attribuer la nouvelle tâche à" value={assigneeId} members={members} onChange={setAssigneeId} />
            <input type="date" aria-label="Échéance de la nouvelle tâche" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </div>
          <button type="submit" className="button button--small" disabled={label.trim() === ''}>
            Ajouter
          </button>
        </form>
      )}
    </section>
  )
}

function Task({ trip, task, members, update }: { trip: Trip; task: TripTask; members: Member[]; update: TripUpdate }) {
  const { api, me } = useSession()
  const open = trip.status === 'planning' || trip.status === 'ready'
  const save = (change: Partial<{ assigneeId: number | null; dueDate: string | null; done: boolean }>) =>
    update(api.updateTask(trip.id, task.id, { label: task.label, assigneeId: task.assigneeId, dueDate: task.dueDate, done: task.done, ...change }))

  return (
    <div className="option">
      <div className="row">
        <label className="check-row row__label">
          <input type="checkbox" checked={task.done} disabled={!open} onChange={(event) => save({ done: event.target.checked })} />
          <span className={task.done ? 'task--done' : undefined}>{task.label}</span>
        </label>
        {open && (me.isAdmin || task.assigneeId === me.id) && (
          <button type="button" className="button button--small button--danger" aria-label={`Supprimer ${task.label}`} onClick={() => update(api.deleteTask(trip.id, task.id))}>
            ×
          </button>
        )}
      </div>
      {open ? (
        <div className="row">
          <AssigneeSelect label={`Responsable de ${task.label}`} value={task.assigneeId} members={members} onChange={(id) => save({ assigneeId: id })} />
          <input type="date" aria-label={`Échéance de ${task.label}`} value={task.dueDate ?? ''} onChange={(event) => save({ dueDate: event.target.value || null })} />
        </div>
      ) : (
        <small className="muted">
          {members.find((m) => m.id === task.assigneeId)?.name ?? 'Personne'}
          {task.dueDate && ` · ${dayLabel(task.dueDate)}`}
        </small>
      )}
    </div>
  )
}
