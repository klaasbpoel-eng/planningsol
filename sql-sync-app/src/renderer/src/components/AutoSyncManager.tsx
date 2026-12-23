import { useEffect } from 'react'
import { toast } from 'sonner'

export function AutoSyncManager() {
  useEffect(() => {
    const cleanup = window.api?.onSyncStatus?.((status) => {
      // Manual triggers show their own contextual toast in the active view
      if (status.isManual) return

      const label = status.queryName || status.targetTable || 'Pipeline'
      if (status.status === 'success' && status.rowsSynced !== undefined) {
        if (status.rowsSynced > 0) {
          toast.success(
            `Automatische sync voltooid: ${status.rowsSynced.toLocaleString('nl-NL')} rijen bijgewerkt in "${label}".`
          )
        }
      } else if (status.status === 'error') {
        toast.error(`Automatische sync mislukt voor "${label}": ${status.message || 'Onbekende fout'}`)
      } else if (status.status === 'canceled') {
        toast.info(`Synchronisatie geannuleerd voor "${label}".`)
      }
    })

    return () => {
      if (cleanup) cleanup()
    }
  }, [])

  return null
}
