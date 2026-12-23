import { assert, assertEquals } from 'jsr:@std/assert@1'
import { giftShare } from '../api/features/gifts.ts'
import { type App, type Name, startApp } from './harness.ts'
import { ok, status, subscribeAll } from './helpers.ts'

interface Share {
  memberId: number
  paid: boolean
}

const open = (app: App, buyer: Name, forMember: Name, amount = 100, title = 'Enceinte') =>
  ok(app.post(buyer, '/gifts', { forMemberId: app.ids[forMember], title, amount }))

Deno.test("La part est le montant divisé par quatre, arrondi à l'euro supérieur", () => {
  for (const [amount, share] of [[100, 25], [101, 26], [99, 25], [1, 1], [4, 1], [5, 2], [5000, 1250]]) {
    assertEquals(giftShare(amount), share, `${amount}`)
  }
})

Deno.test('Les cagnottes cadeau', async (t) => {
  const app = await startApp()
  await subscribeAll(app)
  const { Kiki: kiki, Rider: rider } = app.ids

  await t.step("l'acheteur ouvre la cagnotte et les trois autres doivent chacun une part", async () => {
    app.pushes.length = 0
    const gift = await open(app, 'Rider', 'Kiki', 101)

    assertEquals(gift.buyerId, rider)
    assertEquals(gift.share, 26)
    assertEquals(gift.shares.length, 3)
    assert(gift.shares.every((s: Share) => s.memberId !== kiki && s.memberId !== rider && !s.paid))

    // Les 3 qui doivent une part sont prévenus, ni le fêté ni l'acheteur.
    assertEquals(app.pushes.length, 3)
    assert(app.pushes.every((p) => p.memberId !== kiki && p.memberId !== rider))
  })

  await t.step('le fêté ne voit rien : ni liste, ni routes, ni notification', async () => {
    app.pushes.length = 0
    const gift = await open(app, 'Quent', 'Kiki', 80, 'Surprise')
    const secret = await open(app, 'Quent', 'Kiki', 40, 'Autre surprise')

    assert((await ok(app.get('Kiki', '/gifts'))).every((g: { forMemberId: number }) => g.forMemberId !== kiki))
    assert(app.pushes.every((p) => p.memberId !== kiki))

    // Toutes les routes répondent 404, comme si la cagnotte n'existait pas.
    await status(app.put('Kiki', '/gifts/99999/shares/1', { paid: true }), 404)
    await status(app.put('Kiki', `/gifts/${gift.id}/shares/${gift.shares[0].memberId}`, { paid: true }), 404)
    await status(app.put('Kiki', `/gifts/${gift.id}/shares/${kiki}`, { paid: true }), 404)
    await status(app.post('Kiki', `/gifts/${gift.id}/close`), 404)
    await status(app.del('Kiki', `/gifts/${gift.id}`), 404)

    // Même l'admin, s'il est le fêté.
    const forAdmin = await open(app, 'Quent', 'Masquence', 60, "Pour l'admin")
    assert((await ok(app.get('Masquence', '/gifts'))).every((g: { id: number }) => g.id !== forAdmin.id))
    await status(app.del('Masquence', `/gifts/${forAdmin.id}`), 404)

    // Et rien n'a bougé pour ceux qui la voient.
    const seen = (await ok(app.get('Mammouth', '/gifts'))).find((g: { id: number }) => g.id === secret.id)
    assertEquals(seen.closed, false)
    assertEquals(seen.buyerId, app.ids.Quent)
  })

  await t.step('pas de cagnotte pour soi, et les champs sont validés', async () => {
    const gift = (forMemberId: number, title: string, amount: number) =>
      app.post('Rider', '/gifts', { forMemberId, title, amount })
    await status(gift(rider, 'Pour moi', 50), 400)
    await status(gift(kiki, ' ', 50), 400)
    await status(gift(kiki, 'x'.repeat(81), 50), 400)
    await status(gift(kiki, 'Cadeau', 0), 400)
    await status(gift(kiki, 'Cadeau', 5001), 400)
    await status(gift(99999, 'Cadeau', 50), 400)
    await status(gift(kiki, 'Cadeau', 5000), 200)
  })

  await t.step("l'acheteur coche toutes les parts et chacun seulement la sienne", async () => {
    const gift = await open(app, 'Mammouth', 'Kiki', 90)
    const [first, second] = gift.shares.map((s: Share) => s.memberId)
    const self = (['Masquence', 'Rider', 'Quent'] as const).find((n) => app.ids[n] === first)!
    const paid = (g: { shares: Share[] }) => g.shares.filter((s) => s.paid).length

    // Un débiteur coche sa part, mais pas celle d'un autre.
    await status(app.put(self, `/gifts/${gift.id}/shares/${first}`, { paid: true }), 200)
    await status(app.put(self, `/gifts/${gift.id}/shares/${second}`, { paid: true }), 403)

    // L'acheteur coche celle qu'il veut, et peut décocher.
    assertEquals(paid(await ok(app.put('Mammouth', `/gifts/${gift.id}/shares/${second}`, { paid: true }))), 2)
    assertEquals(paid(await ok(app.put('Mammouth', `/gifts/${gift.id}/shares/${first}`, { paid: false }))), 1)

    // Ni l'acheteur ni le fêté n'ont de part à cocher.
    await status(app.put('Mammouth', `/gifts/${gift.id}/shares/${kiki}`, { paid: true }), 404)
  })

  await t.step("seuls l'acheteur et l'admin closent ou suppriment", async () => {
    const closing = await open(app, 'Mammouth', 'Kiki', 50, 'À clore')
    const deleting = await open(app, 'Mammouth', 'Kiki', 50, 'À supprimer')
    const adminCloses = await open(app, 'Mammouth', 'Rider', 50, "Clos par l'admin")

    await status(app.post('Quent', `/gifts/${closing.id}/close`), 403)
    await status(app.del('Quent', `/gifts/${deleting.id}`), 403)

    assertEquals((await ok(app.post('Mammouth', `/gifts/${closing.id}/close`))).closed, true)
    await status(app.del('Mammouth', `/gifts/${deleting.id}`), 204)
    assert((await ok(app.get('Mammouth', '/gifts'))).every((g: { id: number }) => g.id !== deleting.id))

    assertEquals((await ok(app.post('Masquence', `/gifts/${adminCloses.id}/close`))).closed, true)

    // Une cagnotte close ne se coche plus.
    await status(app.put('Mammouth', `/gifts/${closing.id}/shares/${closing.shares[0].memberId}`, { paid: true }), 409)
  })

  await app.stop()
})
