// Les abonnements Web Push, et l'envoi réel d'une notification.
import webpush from 'npm:web-push@3.6.7'
import { type Api, type Deps, invalid, text, vapidKeys } from '../core.ts'

export function mapPush(api: Api) {
  api.get('/push/key', async ({ sql }) => ({ publicKey: (await vapidKeys(sql)).publicKey }))

  api.post('/push/subscriptions', async ({ sql, me, body }) => {
    const keys = (body.keys ?? {}) as Record<string, unknown>
    const [endpoint, p256dh, auth] = [text(body.endpoint), text(keys.p256dh), text(keys.auth)]
    // Le serveur enverra des requêtes à cette adresse : on n'accepte que du https.
    if (
      endpoint.length > 1000 || !URL.canParse(endpoint) || new URL(endpoint).protocol !== 'https:' ||
      p256dh.length < 1 || p256dh.length > 200 || auth.length < 1 || auth.length > 200
    ) {
      throw invalid('Abonnement invalide.')
    }

    // Même appareil, rouvert avec un autre lien perso : il change de propriétaire.
    await sql`
      insert into fap.push_subscriptions (member_id, endpoint, p256dh, auth) values (${me.id}, ${endpoint}, ${p256dh}, ${auth})
      on conflict (endpoint) do update set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth`
  })
}

/** Chiffre et envoie. Les services de push exigent un contact : `subject` est une URL https ou une adresse mailto. */
export function webPushSender(subject: string): Deps['sendPush'] {
  return async (subscription, message, { publicKey, privateKey }) => {
    try {
      const { endpoint, headers, body } = webpush.generateRequestDetails(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        JSON.stringify(message),
        { vapidDetails: { subject, publicKey, privateKey }, TTL: 24 * 3600 },
      )
      const { 'Content-Length': _, ...rest } = headers as Record<string, string>
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: Object.fromEntries(Object.entries(rest).map(([name, value]) => [name, String(value)])),
        body: new Uint8Array(body as Uint8Array),
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      })
      await response.body?.cancel()
      if (response.ok) return 'sent'
      if (response.status === 404 || response.status === 410) return 'gone'
      console.warn(`Notification refusée (${response.status}) pour le membre ${subscription.memberId}`)
    } catch (error) {
      console.warn(`Notification non envoyée au membre ${subscription.memberId}`, error)
    }
    return 'failed'
  }
}
