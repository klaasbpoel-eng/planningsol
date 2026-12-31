export interface SafeElectronInfo {
  process: {
    versions: {
      electron?: string
      chrome?: string
      node?: string
      [key: string]: string | undefined
    }
  }
}

export interface SyncProgressData {
  queryId: string
  queryName: string
  targetTable: string
  currentBatch: number
  totalBatches: number
  syncedRows: number
  totalRows: number
  percent: number
  etaSeconds: number
}

export interface SyncStatusData {
  queryId: string
  status: 'running' | 'success' | 'error' | 'canceled'
  queryName?: string
  targetTable?: string
  rowsSynced?: number
  durationMs?: number
  isManual?: boolean
  message?: string
}

export interface HealthCheckResult {
  tableName: string
  queryId?: string
  queryName: string
  rowCount: number | null
  latestDate: string | null
  lastSyncAt: string | null
  status: 'ok' | 'warning' | 'error'
  message: string
}

declare global {
  interface Window {
    electron: SafeElectronInfo
    api: {
      connectDb: (config: any) => Promise<{ success: boolean; error?: string }>
      getDbStatus: () => Promise<{ connected: boolean }>
      queryDb: (query: string) => Promise<{ success: boolean; results?: any[]; columnMeta?: { name: string; type: string }[]; error?: string }>
      fetchDatabases: (config: any) => Promise<{ success: boolean; databases?: string[]; error?: string }>
      getSettings: (options?: { syncCloud?: boolean }) => Promise<any>
      syncCloudQueries: () => Promise<{ success: boolean; savedQueries?: any[] }>
      saveSettings: (settings: any) => Promise<{ success: boolean; error?: string }>
      saveConnectionSettings: (partial: { sqlConfig?: any; supabaseConfig?: any }) => Promise<{ success: boolean }>
      addLog: (log: any) => Promise<{ success: boolean; error?: string }>
      clearLogs: () => Promise<{ success: boolean }>
      createTable: (params: { connectionString?: string; tableName: string; columns: any[]; primaryKey?: string }) => Promise<{ success: boolean; error?: string }>
      notify: (title: string, body: string) => void

      // Sync Service APIs
      runSyncNow: (queryId: string) => Promise<{ success: boolean; rowsSynced?: number; error?: string }>
      runAllSync: () => Promise<{ success: boolean }>
      cancelSync: (queryId: string) => Promise<{ success: boolean }>
      getRunningSyncs: () => Promise<Record<string, { running: boolean; progress?: SyncProgressData }>>
      getHealthCheck: () => Promise<HealthCheckResult[]>
      fetchSupabaseTables: () => Promise<string[]>

      // System Auto Launch
      getAutoLaunch: () => Promise<boolean>
      setAutoLaunch: (enable: boolean) => Promise<{ success: boolean }>

      // Events
      onSyncProgress: (callback: (progress: SyncProgressData) => void) => () => void
      onSyncStatus: (callback: (status: SyncStatusData) => void) => () => void
    }
  }
}
