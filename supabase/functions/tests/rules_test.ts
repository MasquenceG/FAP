import { assert, assertEquals } from 'jsr:@std/assert@1'
import { type App, type Name, startApp } from './harness.ts'
import { ok, status, subscribeAll } from './helpers.ts'

interface Rule {
  id: number
  text: string
  position: number
}

const add = (app: App, text: string) => ok(app.post('Masquence', '/rules', { text }))
const current = async (app: App): Promise<Rule[]> => (await ok(app.get('Rider', '/rules'))).rules
const order = (app: App, who: Name, ids: number[]) => app.put(who, '/rules/order', { ids })

Deno.test('Les commandements', async (t) => {
  const app = await startApp()
  await subscribeAll(app)

  await t.step("l'admin ajoute en dernier, les 4 autres sont prévenus et tout le monde lit", async () => {
    app.pushes.length = 0
    const added = await add(app, '  Personne ne reste seul  ')
    assertEquals(added.rules.at(-1).text, 'Personne ne reste seul')
    assertEquals(app.pushes.length, 4)
    assert(app.pushes.every((p) => p.memberId !== app.ids.Masquence && p.message.body === 'Personne ne reste seul'))

    await add(app, 'Celui qui a la déter fait')
    const { rules } = await ok(app.get('Kiki', '/rules'))
    assertEquals(rules.slice(-2).map((r: Rule) => r.text), ['Personne ne reste seul', 'Celui qui a la déter fait'])
  })

  await t.step('un non-admin ne peut ni ajouter, ni modifier, ni supprimer, ni ordonner', async () => {
    const rule = (await add(app, 'Pas de spoil')).rules.at(-1)
    const ids = (await current(app)).map((r) => r.id)
    await status(app.post('Kiki', '/rules', { text: 'Intrus' }), 403)
    await status(app.put('Kiki', `/rules/${rule.id}`, { text: 'Intrus' }), 403)
    await status(app.del('Kiki', `/rules/${rule.id}`), 403)
    await status(order(app, 'Kiki', ids), 403)
    assertEquals((await current(app)).find((r) => r.id === rule.id)!.text, 'Pas de spoil')
  })

  await t.step("le texte est validé à l'ajout et à la modification", async () => {
    const rule = (await add(app, 'Texte valide')).rules.at(-1)
    for (const text of ['  ', 'x'.repeat(141)]) {
      await status(app.post('Masquence', '/rules', { text }), 400)
      await status(app.put('Masquence', `/rules/${rule.id}`, { text }), 400)
    }
    await status(app.post('Masquence', '/rules', {}), 400)
    await status(app.post('Masquence', '/rules', { text: 'x'.repeat(140) }), 200)
    assertEquals((await current(app)).find((r) => r.id === rule.id)!.text, 'Texte valide')
  })

  await t.step("l'admin modifie le texte sans bouger la position ni prévenir personne", async () => {
    const rule = (await add(app, 'Chacun son tour')).rules.at(-1)
    app.pushes.length = 0
    const edited = await ok(app.put('Masquence', `/rules/${rule.id}`, { text: ' Chacun son tour, sauf Quent ' }))
    const updated = edited.rules.find((r: Rule) => r.id === rule.id)
    assertEquals(updated.text, 'Chacun son tour, sauf Quent')
    assertEquals(updated.position, rule.position)
    assertEquals(app.pushes, [])
    await status(app.put('Masquence', '/rules/99999', { text: 'Fantôme' }), 404)
  })

  await t.step("l'admin supprime un commandement sans prévenir personne", async () => {
    const rule = (await add(app, 'Règle éphémère')).rules.at(-1)
    app.pushes.length = 0
    const after = await ok(app.del('Masquence', `/rules/${rule.id}`))
    assert(after.rules.every((r: Rule) => r.id !== rule.id))
    assertEquals(app.pushes, [])
    await status(app.del('Masquence', `/rules/${rule.id}`), 404)
  })

  await t.step("l'admin redéfinit l'ordre et un nouveau commandement arrive en dernier", async () => {
    await add(app, 'Ordre A')
    await add(app, 'Ordre B')
    const before = await current(app)
    assertEquals(before.toSorted((a, b) => a.position - b.position || a.id - b.id), before)

    const reversed = before.map((r) => r.id).reverse()
    app.pushes.length = 0
    const after = await ok(order(app, 'Masquence', reversed))
    assertEquals(after.rules.map((r: Rule) => r.id), reversed)
    assertEquals(after.rules.map((r: Rule) => r.position), reversed.map((_, i) => i + 1))
    assertEquals((await current(app)).map((r) => r.id), reversed)
    assertEquals(app.pushes, [])

    const added = await add(app, 'Ordre C')
    assertEquals(added.rules.at(-1).text, 'Ordre C')
    assertEquals(added.rules.slice(0, reversed.length).map((r: Rule) => r.id), reversed)
  })

  await t.step("la liste d'ordre doit être exacte", async () => {
    await add(app, 'Exact A')
    await add(app, 'Exact B')
    const ids = (await current(app)).map((r) => r.id)
    const rest = ids.slice(1)
    for (const bad of [rest, [...ids, 99999], [...rest, 99999], [...rest, ids[1]]]) {
      await status(order(app, 'Masquence', bad), 400)
    }
    await status(app.put('Masquence', '/rules/order', {}), 400)
    assertEquals((await current(app)).map((r) => r.id), ids)
  })

  await app.stop()
})

Deno.test('Les commandements sont plafonnés à cinquante', async () => {
  const app = await startApp()
  const count = (await ok(app.get('Masquence', '/rules'))).rules.length
  for (let i = count; i < 50; i++) await add(app, `Règle ${i}`)
  await status(app.post('Masquence', '/rules', { text: 'La cinquante et unième' }), 409)
  await app.stop()
})
