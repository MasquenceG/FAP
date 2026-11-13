import { useCallback, useEffect, useRef, useState } from 'react'

/** Charge une donnée au montage ; `reload` la rafraîchit, `setData` sert aux mises à jour optimistes. */
export function useLoad<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(loader)
  latest.current = loader

  const reload = useCallback(
    () =>
      latest.current().then(
        (next) => {
          setData(next)
          setError(null)
        },
        (problem: Error) => setError(problem.message),
      ),
    [],
  )

  useEffect(() => {
    void reload()
  }, [reload])

  return { data, setData, error, reload }
}
