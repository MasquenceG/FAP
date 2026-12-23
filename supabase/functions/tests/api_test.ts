import { assert, assertEquals } from 'jsr:@std/assert@1'
import { startApp } from './harness.ts'

Deno.test("L'accès à l'API", async (t) => {
  const app = await startApp()

  await t.step('health répond sans clé', async () => {
    assertEquals((await app.raw('/api/health')).status, 200)
  })

  await t.step("sans clé valide, c'est 401, lisible par le navigateur", async () => {
    const answers = [
      await app.raw('/api/me'),
      await app.raw('/api/me', { headers: { 'X-Fap-Key': 'cle-inconnue' } }),
    ]
    for (const response of answers) {
      assertEquals(response.status, 401)
      // Sans cet en-tête, le front prendrait une clé périmée pour une panne.
      assertEquals(response.headers.get('Access-Control-Allow-Origin'), '*')
    }
  })

  await t.step('le navigateur a le droit d\'envoyer la clé', async () => {
    const response = await app.raw('/api/polls/1', {
      method: 'OPTIONS',
      headers: { Origin: 'https://ailleurs.test', 'Access-Control-Request-Method': 'PUT' },
    })
    assertEquals(response.status, 204)
    assert(response.headers.get('Access-Control-Allow-Headers')!.includes('X-Fap-Key'))
    assert(response.headers.get('Access-Control-Allow-Methods')!.includes('PUT'))
  })

  await t.step('les 5 membres sont là, avec leur icône et un seul admin', async () => {
    const { body } = await app.get('Rider', '/members')
    assertEquals(body, [
      { id: 1, name: 'Masquence', icon: 'pc', isAdmin: true },
      { id: 2, name: 'Mammouth', icon: 'mammoth', isAdmin: false },
      { id: 3, name: 'Rider', icon: 'helmet', isAdmin: false },
      { id: 4, name: 'Quent', icon: 'joint', isAdmin: false },
      { id: 5, name: 'Kiki', icon: 'parachute', isAdmin: false },
    ])
  })

  await t.step('chaque clé personnelle identifie son membre', async () => {
    const { body: links } = await app.get('Masquence', '/admin/links')
    assertEquals(new Set(links.map((l: { key: string }) => l.key)).size, 5)
    for (const { name, key } of links) {
      assert(/^[0-9a-f]{64}$/.test(key))
      const me = await app.raw('/api/me', { headers: { 'X-Fap-Key': key } })
      assertEquals((await me.json()).name, name)
    }
  })

  await t.step('un membre non admin ne voit pas les clés', async () => {
    assertEquals((await app.get('Rider', '/admin/links')).status, 403)
  })

  await t.step('un corps illisible ou mal typé est refusé proprement', async () => {
    for (const body of ['{', '[]', '"texte"']) {
      const response = await app.raw('/api/me/birthday', { method: 'PUT', headers: { 'X-Fap-Key': app.keys.Rider }, body })
      assertEquals(response.status, 400)
    }
    for (const title of [12, 'nul\0', {}, null]) {
      assertEquals((await app.post('Rider', '/polls', { title, slots: [] })).status, 400)
    }
    assertEquals((await app.get('Rider', '/polls/abc')).status, 404)
    assertEquals((await app.get('Rider', '/polls/99999999999')).status, 404)
  })

  await app.stop()
})
