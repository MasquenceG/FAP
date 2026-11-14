import { useSyncExternalStore, type ReactNode } from 'react'

// Routeur minimal : l'appli a une poignée d'écrans, le chemin de l'URL suffit.
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('popstate', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('popstate', listener)
  }
}

export function navigate(path: string) {
  history.pushState(null, '', path)
  window.scrollTo(0, 0)
  listeners.forEach((listener) => listener())
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname)
}

export function Link({ to, className, label, children }: { to: string; className?: string; label?: string; children: ReactNode }) {
  return (
    <a
      href={to}
      className={className}
      aria-label={label}
      onClick={(event) => {
        event.preventDefault()
        navigate(to)
      }}
    >
      {children}
    </a>
  )
}
