import { useState, type FormEvent } from 'react'
import type { Gift } from '../api'
import { GroupHeader } from '../GroupHeader'
import { useLoad } from '../hooks'
import { MemberIcon } from '../MemberIcon'
import { useSession } from '../session-context'

const MAX_TITLE = 80
const MAX_AMOUNT = 5000

/** Les cagnottes cadeau : celui qui a acheté avance, les autres remboursent leur part. L'appli ne fait que cocher. */
export function CagnottesPage() {
  const { api, me, members } = useSession()
  const gifts = useLoad(() => api.gifts())
  const [error, setError] = useState<string | null>(null)

  const [forId, setForId] = useState('')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')

  async function run(action: Promise<unknown>): Promise<boolean> {
    try {
      await action
      await gifts.reload()
      setError(null)
      return true
    } catch (problem) {
      setError((problem as Error).message)
      return false
    }
  }

  async function open(event: FormEvent) {
    event.preventDefault()
    if (await run(api.createGift(Number(forId), title.trim(), Number(amount)))) {
      setForId('')
      setTitle('')
      setAmount('')
    }
  }

  const ongoing = gifts.data?.filter((g) => !g.closed) ?? []
  const past = gifts.data?.filter((g) => g.closed) ?? []

  return (
    <>
      <GroupHeader title="les cagnottes." />
      {gifts.error && <p className="error">{gifts.error}</p>}
      {error && <p className="error">{error}</p>}

      <section className="section">
        <h3>En cours</h3>
        {gifts.data && ongoing.length === 0 && <p className="muted">Aucune cagnotte en cours.</p>}
        {ongoing.map((gift) => (
          <GiftCard key={gift.id} gift={gift} run={run} />
        ))}
      </section>

      <form className="card" onSubmit={open}>
        <h3>Ouvrir une cagnotte</h3>
        <p className="muted hint">Tu as acheté un cadeau ? Les autres te remboursent. Le fêté ne voit rien.</p>
        <label className="field">
          <span>Pour qui</span>
          <select value={forId} onChange={(event) => setForId(event.target.value)}>
            <option value="">Choisis…</option>
            {members
              .filter((m) => m.id !== me.id)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          <span>Le cadeau</span>
          <input value={title} maxLength={MAX_TITLE} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="field">
          <span>Ce que tu as payé (en euros)</span>
          <input type="number" inputMode="numeric" min={1} max={MAX_AMOUNT} value={amount} onChange={(event) => setAmount(event.target.value)} />
        </label>
        <button type="submit" className="button button--primary" disabled={forId === '' || title.trim() === '' || amount === ''}>
          Ouvrir
        </button>
      </form>

      {past.length > 0 && (
        <section className="section">
          <h3>Les anciennes</h3>
          {past.map((gift) => (
            <GiftCard key={gift.id} gift={gift} run={run} />
          ))}
        </section>
      )}
    </>
  )
}

function GiftCard({ gift, run }: { gift: Gift; run: (action: Promise<unknown>) => Promise<boolean> }) {
  const { api, me, members } = useSession()
  const forMember = members.find((m) => m.id === gift.forMemberId)
  const buyer = members.find((m) => m.id === gift.buyerId)
  const canManage = me.id === gift.buyerId || me.isAdmin
  const paidCount = gift.shares.filter((s) => s.paid).length

  return (
    <div className="card">
      <div className="row">
        <h3 className="row__label">{gift.title}</h3>
        {gift.closed && <span className="badge">Clôturée</span>}
      </div>
      <p className="muted">
        Pour {forMember?.name}. {buyer?.name} a avancé {gift.amount} €, soit {gift.share} € chacun. {paidCount} remboursé{paidCount > 1 ? 's' : ''} sur {gift.shares.length}.
      </p>

      {gift.shares.map((share) => {
        const member = members.find((m) => m.id === share.memberId)
        if (!member) return null
        const allowed = !gift.closed && (me.id === gift.buyerId || share.memberId === me.id)
        return (
          <label key={share.memberId} className="check-row">
            <input type="checkbox" checked={share.paid} disabled={!allowed} onChange={(event) => run(api.setShare(gift.id, share.memberId, event.target.checked))} />
            <MemberIcon icon={member.icon} name={member.name} size="sm" />
            <span className={share.paid ? 'task--done row__label' : 'row__label'}>
              {member.name} · {gift.share} €
            </span>
          </label>
        )
      })}

      {canManage && (
        <div className="row row--wrap">
          {!gift.closed && (
            <button type="button" className="button button--small" onClick={() => run(api.closeGift(gift.id))}>
              Clore
            </button>
          )}
          <button
            type="button"
            className="button button--small button--danger"
            onClick={() => window.confirm(`Supprimer la cagnotte « ${gift.title} » ?`) && run(api.deleteGift(gift.id))}
          >
            Supprimer
          </button>
        </div>
      )}
    </div>
  )
}
