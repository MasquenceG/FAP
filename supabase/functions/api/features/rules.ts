// Les commandements FAP : une liste lue par tous, que seul l'admin écrit, modifie, supprime et ordonne.
import { type Api, conflict, type Ctx, int, invalid, memberIds, notFound, type Sql, text } from '../core.ts'

const MAX_TEXT = 140
const MAX_RULES = 50

const snapshot = async (sql: Sql) => ({
  rules: await sql<{ id: number; text: string; position: number }[]>`select id, text, position from fap.rules order by position, id`,
})

function readText({ body }: Ctx) {
  const value = text(body.text)
  if (value.length < 1 || value.length > MAX_TEXT) throw invalid(`Il faut un texte de ${MAX_TEXT} caractères au plus.`)
  return value
}

export function mapRules(api: Api) {
  api.get('/rules', ({ sql }) => snapshot(sql))

  /** Un nouveau commandement arrive en dernier et prévient les 4 autres. */
  api.post('/rules', async (ctx) => {
    const { sql, me, notify } = ctx
    const value = readText(ctx)
    const { rules } = await snapshot(sql)
    if (rules.length >= MAX_RULES) throw conflict(`${MAX_RULES} commandements au plus.`)

    await sql`insert into fap.rules (text, position) values (${value}, ${(rules.at(-1)?.position ?? 0) + 1})`
    notify((await memberIds(sql)).filter((id) => id !== me.id), {
      title: 'Nouveau commandement FAP',
      body: value,
      url: '/groupe/commandements',
    })
    return snapshot(sql)
  }, { admin: true })

  /** Les identifiants doivent être exactement ceux des commandements. À déclarer avant `/rules/:id`. */
  api.put('/rules/order', async ({ sql, body }) => {
    const ids = Array.isArray(body.ids) ? body.ids.map(int) : []
    const { rules } = await snapshot(sql)
    if (ids.length !== rules.length || new Set(ids).size !== ids.length || rules.some((r) => !ids.includes(r.id))) {
      throw invalid('La liste doit contenir chaque commandement une fois, ni plus ni moins.')
    }
    for (const [index, id] of ids.entries()) await sql`update fap.rules set position = ${index + 1} where id = ${id}`
    return snapshot(sql)
  }, { admin: true })

  api.put('/rules/:id', async (ctx) => {
    const { sql } = ctx
    const id = ctx.id()
    if (!(await snapshot(sql)).rules.some((r) => r.id === id)) throw notFound()
    await sql`update fap.rules set text = ${readText(ctx)} where id = ${id}`
    return snapshot(sql)
  }, { admin: true })

  api.delete('/rules/:id', async ({ sql, id }) => {
    const { count } = await sql`delete from fap.rules where id = ${id()}`
    if (count === 0) throw notFound()
    return snapshot(sql)
  }, { admin: true })
}
