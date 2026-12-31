import { app, shell, BrowserWindow, ipcMain, Tray, Menu } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { connectToDatabase, executeQueryWithMeta, fetchDatabases, createSupabaseTable, isDatabaseConnected } from './db'
import { getSettings, saveSettings, saveConnectionSettingsOnly, addSyncLog, clearSyncLogs, pullSavedQueriesFromCloud } from './store'
import {
  setBroadcastCallback,
  setUpdateTrayCallback,
  startBackgroundScheduler,
  runSyncJob,
  runAllSyncJobs,
  cancelSync,
  getRunningSyncStatuses,
  getSupabaseHealthCheck,
  fetchSupabaseTables
} from './sync-service'

let tray: Tray | null = null
let mainWindow: BrowserWindow | null = null
let isQuitting = false

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 980,
    minHeight: 640,
    title: 'SOL SQL Sync — SOL Nederland',
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    try {
      const parsed = new URL(details.url)
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        shell.openExternal(details.url)
      }
    } catch {
      // ignore invalid external URL
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (is.dev && devUrl && navigationUrl.startsWith(devUrl)) {
      return
    }
    if (navigationUrl.startsWith('file://')) {
      return
    }
    event.preventDefault()
  })

  // HMR for renderer based on electron-vite cli.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function updateTrayMenu() {
  if (!tray) return
  const settings: any = getSettings()
  const savedQueries = settings.savedQueries || []
  const syncLogs = settings.syncLogs || []
  const isAutoLaunch = app.getLoginItemSettings().openAtLogin

  const queryItems: Electron.MenuItemConstructorOptions[] = savedQueries.map((q: any) => {
    const lastLog = syncLogs.find((l: any) => l.queryId === q.id || l.name === q.name || l.targetTable === q.targetTable)
    let statusText = 'Gepland'
    if (q.isPaused) statusText = 'Gepauzeerd'
    else if (lastLog) {
      statusText = lastLog.status === 'success'
        ? `OK (${new Date(lastLog.timestamp).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })})`
        : 'Fout'
    }
    return {
      label: `${q.name} ➔ ${q.targetTable} [${statusText}]`,
      click: () => {
        runSyncJob(q, true)
      }
    }
  })

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'SOL SQL Sync openen',
      click: () => {
        mainWindow?.show()
        mainWindow?.focus()
      }
    },
    {
      label: 'Alles nu synchroniseren',
      click: () => {
        runAllSyncJobs()
      }
    },
    { type: 'separator' },
    ...(queryItems.length > 0 ? [
      { label: 'Sync Pipelines:', enabled: false },
      ...queryItems,
      { type: 'separator' as const }
    ] : []),
    {
      label: 'Starten met Windows',
      type: 'checkbox',
      checked: isAutoLaunch,
      click: (item) => {
        app.setLoginItemSettings({ openAtLogin: item.checked })
      }
    },
    { type: 'separator' },
    {
      label: 'Afsluiten',
      click: () => {
        isQuitting = true
        app.quit()
      }
    }
  ])

  tray.setContextMenu(contextMenu)
  tray.setToolTip('SOL SQL Sync — Achtergrondservice')
}

function createTray() {
  tray = new Tray(icon)
  updateTrayMenu()

  tray.on('double-click', () => {
    mainWindow?.show()
  })
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('nl.solgroup.sqlsync')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Hook up sync callbacks
  setBroadcastCallback((channel, data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, data)
    }
  })
  setUpdateTrayCallback(() => {
    updateTrayMenu()
  })

  // SQL connection IPC handlers
  ipcMain.handle('sql:connect', async (_, origConfig) => {
    try {
      const config = JSON.parse(JSON.stringify(origConfig))
      if (config.options?.instanceName) {
        delete config.port
      } else if (config.options) {
        delete config.options.instanceName
      }
      await connectToDatabase(config, true)
      return { success: true }
    } catch (error: any) {
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('sql:status', () => {
    return { connected: isDatabaseConnected() }
  })

  ipcMain.handle('sql:query', async (_, query) => {
    try {
      if (!isDatabaseConnected()) {
        const currentSettings: any = getSettings()
        if (currentSettings?.sqlConfig?.server && currentSettings?.sqlConfig?.database) {
          const autoCfg = JSON.parse(JSON.stringify(currentSettings.sqlConfig))
          if (autoCfg.options?.instanceName) {
            delete autoCfg.port
          } else if (autoCfg.options) {
            delete autoCfg.options.instanceName
          }
          await connectToDatabase(autoCfg)
        }
      }
      const { rows, columns } = await executeQueryWithMeta(query)
      return { success: true, results: rows, columnMeta: columns }
    } catch (error: any) {
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('sql:fetchDatabases', async (_, origConfig) => {
    try {
      const config = JSON.parse(JSON.stringify(origConfig))
      if (config.options?.instanceName) {
        delete config.port
      } else if (config.options) {
        delete config.options.instanceName
      }
      const databases = await fetchDatabases(config)
      return { success: true, databases }
    } catch (error: any) {
      console.error('Fetch DBs IPC Error:', error)
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('sql:createTable', async (_, { connectionString, tableName, columns, primaryKey }) => {
    try {
      const settings: any = getSettings()
      const sbConfig = settings?.supabaseConfig
      const effectiveConn = connectionString || sbConfig?.connectionString || ''
      const result = await createSupabaseTable(effectiveConn, tableName, columns, primaryKey, sbConfig)
      return result
    } catch (error: any) {
      return { success: false, error: error.message }
    }
  })

  // Store IPC handlers — fast local reads; cloud pull only when requested or on startup
  ipcMain.handle('store:getSettings', async (_, options?: { syncCloud?: boolean }) => {
    if (options?.syncCloud) {
      await pullSavedQueriesFromCloud().catch(() => {})
    }
    return getSettings()
  })

  ipcMain.handle('store:syncCloudQueries', async () => {
    const queries = await pullSavedQueriesFromCloud()
    updateTrayMenu()
    return { success: true, savedQueries: queries }
  })

  ipcMain.handle('store:saveSettings', async (_, settings) => {
    await saveSettings(settings, true)
    updateTrayMenu()
    return { success: true }
  })

  ipcMain.handle('store:saveConnectionSettings', (_, partial) => {
    saveConnectionSettingsOnly(partial)
    updateTrayMenu()
    return { success: true }
  })

  ipcMain.handle('store:addLog', (_, log) => {
    addSyncLog(log)
    updateTrayMenu()
    return { success: true }
  })

  ipcMain.handle('store:clearLogs', () => {
    clearSyncLogs()
    updateTrayMenu()
    return { success: true }
  })

  // Background Sync IPC Handlers
  ipcMain.handle('sync:runNow', async (_, queryId) => {
    const settings = getSettings()
    const q = (settings.savedQueries || []).find((x: any) => x.id === queryId)
    if (!q) return { success: false, error: 'Query not found' }
    return runSyncJob(q, true)
  })

  ipcMain.handle('sync:runAll', async () => {
    await runAllSyncJobs()
    return { success: true }
  })

  ipcMain.handle('sync:cancel', (_, queryId) => {
    return { success: cancelSync(queryId) }
  })

  ipcMain.handle('sync:getRunning', () => {
    return getRunningSyncStatuses()
  })

  ipcMain.handle('sync:getHealthCheck', async () => {
    return getSupabaseHealthCheck()
  })

  ipcMain.handle('sync:fetchTables', async () => {
    const settings = getSettings()
    return fetchSupabaseTables(settings.supabaseConfig)
  })

  // Windows Auto-Launch IPC
  ipcMain.handle('app:getAutoLaunch', () => {
    return app.getLoginItemSettings().openAtLogin
  })

  ipcMain.handle('app:setAutoLaunch', (_, enable) => {
    app.setLoginItemSettings({ openAtLogin: enable })
    updateTrayMenu()
    return { success: true }
  })

  ipcMain.on('app:notify', (_, { title, body }) => {
    const { Notification } = require('electron')
    if (Notification.isSupported()) {
      new Notification({ title, body, icon }).show()
    }
  })

  createWindow()
  createTray()
  startBackgroundScheduler()

  // Sync saved queries from Supabase cloud once on startup
  pullSavedQueriesFromCloud().then(() => {
    updateTrayMenu()
  }).catch(() => {})

  // Attempt auto-connect on startup
  const settings: any = getSettings()
  if (settings?.sqlConfig?.server && settings?.sqlConfig?.database) {
    const startupConfig = JSON.parse(JSON.stringify(settings.sqlConfig))
    if (startupConfig.options?.instanceName) {
      delete startupConfig.port
    } else if (startupConfig.options) {
      delete startupConfig.options.instanceName
    }

    connectToDatabase(startupConfig).then(() => {
      console.log('Startup auto-connect successful')
    }).catch(err => {
      console.error('Startup auto-connect failed:', err.message)
    })
  }

  app.on('window-all-closed', () => {
    // Keep app running in background when window is closed
  })
})
