import { useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../services/api-error'
import { useApiMode } from './useApiMode'

interface Result<T> {
  request: object
  data?: T
  error?: string
}

// load mora biti stabilna funkcija (useCallback), inače bi se podaci učitavali pri svakom iscrtavanju
export function useApiQuery<T>(load: () => Promise<T>) {
  const mode = useApiMode()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T> | null>(null)

  // Novi objekat kad se promeni šta se učitava, API ili kad se traži ponovno učitavanje
  const request = useMemo(() => ({ load, mode, attempt }), [load, mode, attempt])

  useEffect(() => {
    let current = true
    request.load().then(
      (data) => current && setResult({ request, data }),
      (error) => current && setResult({ request, error: errorMessage(error) }),
    )
    // Odgovor zakasnelog zahteva (npr. posle brze promene API-ja) se ignoriše
    return () => {
      current = false
    }
  }, [request])

  const loading = result?.request !== request

  return {
    data: result?.data,
    error: loading ? undefined : result?.error,
    loading,
    reload: () => setAttempt((n) => n + 1),
  }
}
