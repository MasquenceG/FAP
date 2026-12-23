import type { Api } from './api'

// --- Installation ---

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
}

let installPrompt: InstallPromptEvent | null = null

/** À appeler au démarrage : Chrome n'émet l'événement qu'une fois, souvent avant le premier rendu. */
export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installPrompt = event as InstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    installPrompt = null
  })
}

export const getInstallPrompt = () => installPrompt

/** L'appli tourne-t-elle depuis l'écran d'accueil ? */
export const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)

export const isMobile = () => isIos() || /android/i.test(navigator.userAgent)

// --- Notifications ---

export type PushState = 'unavailable' | 'blocked' | 'off' | 'on'

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return undefined
  return navigator.serviceWorker.getRegistration()
}

/** Où en sont les notifications sur cet appareil. Si elles sont actives, on redit l'abonnement à l'API. */
export async function syncPush(api: Api): Promise<PushState> {
  const worker = await registration()
  if (!worker) return 'unavailable'
  if (Notification.permission === 'denied') return 'blocked'
  const subscription = await worker.pushManager.getSubscription()
  if (!subscription) return 'off'
  // Un abonnement fait pour d'autres clés (l'ancien serveur, à la même adresse) ne recevra jamais rien : on repart de zéro.
  if (!sameBytes(subscription.options.applicationServerKey, fromBase64Url(await api.pushKey()))) {
    await subscription.unsubscribe()
    return 'off'
  }
  await api.subscribePush(subscription.toJSON())
  return 'on'
}

export async function enablePush(api: Api): Promise<PushState> {
  const worker = await registration()
  if (!worker) return 'unavailable'
  if ((await Notification.requestPermission()) !== 'granted') {
    return Notification.permission === 'denied' ? 'blocked' : 'off'
  }
  const subscription = await worker.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: fromBase64Url(await api.pushKey()),
  })
  await api.subscribePush(subscription.toJSON())
  return 'on'
}

function sameBytes(a: ArrayBuffer | null, b: Uint8Array): boolean {
  const bytes = new Uint8Array(a ?? new ArrayBuffer(0))
  return bytes.length === b.length && bytes.every((byte, i) => byte === b[i])
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=')
  const raw = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}
