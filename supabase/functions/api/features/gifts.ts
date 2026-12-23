// Cagnotte cadeau : l'outil note qui a payé sa part, rien de plus. Le fêté ne doit jamais rien voir : ni dans la
// liste, ni par une route (404, comme si elle n'existait pas), ni par une notification.
import { type Api, bool, conflict, type Ctx, forbidden, invalid, notFound, optInt, type Sql, text } from '../core.ts'

const MAX_AMOUNT = 5000
const MAX_TITLE = 80

/** L'acheteur participe comme les autres : le prix se divise entre les 4 qui ne sont pas fêtés, arrondi au-dessus. */
export const giftShare = (amount: number) => Math.ceil(amount / 4)

interface Pot {
  id: number
  forMemberId: number
  title: string
  buyerId: number
  amount: number
  createdAt: Date
  closed: boolean
  shares: { memberId: number; paid: boolean }[]
}

const toDto = ({ createdAt, ...pot }: Pot) => ({ ...pot, share: giftShare(pot.amount), createdAtUtc: createdAt })

/** Les cagnottes que `me` a le droit de voir. Toute lecture passe par ici. */
const loadVisible = (sql: Sql, me: number, id: number | null = null) =>
  sql<Pot[]>`
    select p.*, (
      select json_agg(json_build_object('memberId', s.member_id, 'paid', s.paid) order by s.member_id)
      from fap.gift_shares s where s.pot_id = p.id
    ) as shares
    from fap.gift_pots p
    where p.for_member_id <> ${me} and (${id}::int is null or p.id = ${id}::int)
    order by p.id desc`

/** La cagnotte, ou le même 404 qu'elle n'existe pas ou que je sois le fêté. */
async function findVisible(ctx: Ctx, id = ctx.id()): Promise<Pot> {
  const [pot] = await loadVisible(ctx.sql, ctx.me.id, id)
  if (!pot) throw notFound()
  return pot
}

function checkOwner(pot: Pot, { me }: Ctx) {
  if (pot.buyerId !== me.id && !me.isAdmin) throw forbidden()
}

export function mapGifts(api: Api) {
  api.get('/gifts', async ({ sql, me }) => (await loadVisible(sql, me.id)).map(toDto))

  api.post('/gifts', async (ctx) => {
    const { sql, me, now, body } = ctx
    const title = text(body.title)
    if (title.length < 1 || title.length > MAX_TITLE) throw invalid(`Il faut un titre de ${MAX_TITLE} caractères au plus.`)

    const amount = optInt(body.amount)
    if (amount === null || amount < 1 || amount > MAX_AMOUNT) throw invalid(`Le montant va de 1 à ${MAX_AMOUNT} euros.`)

    const members = await sql<{ id: number; name: string }[]>`select id, name from fap.members order by id`
    const forId = optInt(body.forMemberId)
    const birthday = members.find((m) => m.id === forId)
    if (!birthday) throw invalid("Ce membre n'existe pas.")
    if (birthday.id === me.id) throw invalid('Tu ne peux pas ouvrir une cagnotte pour toi-même.')

    const debtors = members.map((m) => m.id).filter((id) => id !== birthday.id && id !== me.id)
    const [{ id }] = await sql<{ id: number }[]>`
      insert into fap.gift_pots (for_member_id, title, buyer_id, amount, created_at)
      values (${birthday.id}, ${title}, ${me.id}, ${amount}, ${now}) returning id`
    await sql`insert into fap.gift_shares (pot_id, member_id) select ${id}::int, unnest(${debtors}::int[])`

    ctx.notify(debtors, {
      title: 'Cagnotte cadeau',
      body: `${me.name} a acheté « ${title} » pour ${birthday.name} : ta part est de ${giftShare(amount)} €.`,
      url: '/groupe/cagnottes',
    })
    return toDto(await findVisible(ctx, id))
  })

  api.put('/gifts/:id/shares/:memberId', async (ctx) => {
    const { sql, me, body } = ctx
    const pot = await findVisible(ctx)
    const memberId = ctx.id('memberId')
    if (!pot.shares.some((s) => s.memberId === memberId)) throw notFound()
    const paid = bool(body.paid)

    // L'acheteur coche qui l'a remboursé ; chacun peut cocher sa propre part.
    if (pot.buyerId !== me.id && memberId !== me.id) throw forbidden()
    if (pot.closed) throw conflict('Cette cagnotte est close.')

    await sql`update fap.gift_shares set paid = ${paid} where pot_id = ${pot.id} and member_id = ${memberId}`
    return toDto(await findVisible(ctx))
  })

  api.post('/gifts/:id/close', async (ctx) => {
    const pot = await findVisible(ctx)
    checkOwner(pot, ctx)
    await ctx.sql`update fap.gift_pots set closed = true where id = ${pot.id}`
    return toDto(await findVisible(ctx))
  })

  api.delete('/gifts/:id', async (ctx) => {
    const pot = await findVisible(ctx)
    checkOwner(pot, ctx)
    await ctx.sql`delete from fap.gift_pots where id = ${pot.id}`
  })
}
