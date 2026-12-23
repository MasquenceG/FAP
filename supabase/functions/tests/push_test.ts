// L'envoi réel d'une notification, contre un faux service de push local.
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { Buffer } from 'node:buffer'
import { createECDH, randomBytes } from 'node:crypto'
import ece from 'npm:http_ece@1.2.0'
import webpush from 'npm:web-push@3.6.7'
import { webPushSender } from '../api/features/push.ts'

Deno.test('Envoi Web Push', async (t) => {
  let answer = 201
  const received: { method: string; path: string; headers: Headers; body: Uint8Array }[] = []
  const server = Deno.serve({ hostname: '127.0.0.1', port: 0, onListen: () => {} }, async (request) => {
    received.push({
      method: request.method,
      path: new URL(request.url).pathname,
      headers: request.headers,
      body: new Uint8Array(await request.arrayBuffer()),
    })
    return new Response(null, { status: answer })
  })

  // Les clés d'un abonné, comme un navigateur les fabrique.
  const device = createECDH('prime256v1')
  const auth = randomBytes(16)
  const subscription = {
    id: 1,
    memberId: 3,
    endpoint: `http://localhost:${server.addr.port}/abonne`,
    p256dh: device.generateKeys().toString('base64url'),
    auth: auth.toString('base64url'),
  }
  const vapid = webpush.generateVAPIDKeys()
  const message = { title: "C'est calé : Raclette", body: 'Vendredi 20 novembre · soir', url: '/sondages/1' }
  const send = (target = subscription) => webPushSender('https://github.com/MasquenceG/FAP')(target, message, vapid)

  await t.step("le message part chiffré, signé, et l'abonné sait le déchiffrer", async () => {
    assertEquals(await send(), 'sent')
    assertEquals(received.length, 1)
    const [{ method, path, headers, body }] = received
    assertEquals([method, path], ['POST', '/abonne'])
    assertEquals(headers.get('content-encoding'), 'aes128gcm')
    assertEquals(headers.get('ttl'), '2419200')
    assert(headers.get('authorization')!.startsWith('vapid t='))
    assert(headers.get('authorization')!.includes(`k=${vapid.publicKey}`))
    assert(!new TextDecoder().decode(body).includes('Raclette'))

    const clear = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: device, authSecret: auth.toString('base64url') })
    assertEquals(JSON.parse(clear.toString('utf8')), message)
  })

  await t.step("404 ou 410 : l'abonnement a disparu", async () => {
    for (answer of [410, 404]) assertEquals(await send(), 'gone', `${answer}`)
  })

  await t.step('une autre erreur est un échec, sans lever', async () => {
    for (answer of [500, 429, 302]) assertEquals(await send(), 'failed', `${answer}`)
    // Des clés d'abonné illisibles ne font pas tomber l'envoi.
    answer = 201
    assertEquals(await send({ ...subscription, p256dh: 'p', auth: 'a' }), 'failed')
  })

  await server.shutdown()
  await t.step('un service injoignable est un échec', async () => {
    assertEquals(await send(), 'failed')
  })
})
