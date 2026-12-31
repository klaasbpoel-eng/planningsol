import { contextBridge, ipcRenderer } from 'electron'

// Minimal read-only version metadata (no raw ipcRenderer exposed to renderer)
const safeElectronInfo = {
  process: {
    versions: {
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node
    }
  }
}

// Explicitly allowlisted IPC APIs for renderer
const api = {
  connectDb: (config: any) => ipcRenderer.invoke('sql:connect', config),
  getDbStatus: () => ipcRenderer.invoke('sql:status'),
  queryDb: (query: string) => ipcRenderer.invoke('sql:query', query),
  fetchDatabases: (config: any) => ipcRenderer.invoke('sql:fetchDatabases', config),
  getSettings: (options?: { syncCloud?: boolean }) => ipcRenderer.invoke('store:getSettings', options),
  syncCloudQueries: () => ipcRenderer.invoke('store:syncCloudQueries'),
  saveSettings: (settings: any) => ipcRenderer.invoke('store:saveSettings', settings),
  saveConnectionSettings: (partial: { sqlConfig?: any; supabaseConfig?: any }) =>
    ipcRenderer.invoke('store:saveConnectionSettings', partial),
  addLog: (log: any) => ipcRenderer.invoke('store:addLog', log),
  clearLogs: () => ipcRenderer.invoke('store:clearLogs'),
  createTable: (params: { connectionString?: string; tableName: string; columns: any[]; primaryKey?: string }) =>
    ipcRenderer.invoke('sql:createTable', params),
  notify: (title: string, body: string) => ipcRenderer.send('app:notify', { title, body }),

  // Sync Service APIs
  runSyncNow: (queryId: string) => ipcRenderer.invoke('sync:runNow', queryId),
  runAllSync: () => ipcRenderer.invoke('sync:runAll'),
  cancelSync: (queryId: string) => ipcRenderer.invoke('sync:cancel', queryId),
  getRunningSyncs: () => ipcRenderer.invoke('sync:getRunning'),
  getHealthCheck: () => ipcRenderer.invoke('sync:getHealthCheck'),
  fetchSupabaseTables: () => ipcRenderer.invoke('sync:fetchTables'),

  // System Auto Launch
  getAutoLaunch: () => ipcRenderer.invoke('app:getAutoLaunch'),
  setAutoLaunch: (enable: boolean) => ipcRenderer.invoke('app:setAutoLaunch', enable),

  // Events
  onSyncProgress: (callback: (progress: any) => void) => {
    const handler = (_: any, progress: any) => callback(progress)
    ipcRenderer.on('sync:progress', handler)
    return () => ipcRenderer.removeListener('sync:progress', handler)
  },
  onSyncStatus: (callback: (status: any) => void) => {
    const handler = (_: any, status: any) => callback(status)
    ipcRenderer.on('sync:status', handler)
    return () => ipcRenderer.removeListener('sync:status', handler)
  }
}

contextBridge.exposeInMainWorld('electron', safeElectronInfo)
contextBridge.exposeInMainWorld('api', api)
