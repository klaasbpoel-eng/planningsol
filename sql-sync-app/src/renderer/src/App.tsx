import { useState } from 'react'
import { Sidebar, AppView } from './components/Sidebar'
import { PipelinesOverview } from './components/PipelinesOverview'
import { DashboardView } from './components/DashboardView'
import { LogsView } from './components/LogsView'
import { SettingsView } from './components/SettingsView'
import { Toaster } from 'sonner'
import { AutoSyncManager } from './components/AutoSyncManager'

function App() {
  const [currentView, setCurrentView] = useState<AppView>('pipelines')
  const [studioQueryRequest, setStudioQueryRequest] = useState<{
    queryId: string | null
    openConfigModal?: boolean
    resetNew?: boolean
  } | null>(null)

  const handleOpenInStudio = (queryId: string, openConfigModal = false) => {
    setStudioQueryRequest({ queryId, openConfigModal })
    setCurrentView('studio')
  }

  const handleCreateNewInStudio = () => {
    setStudioQueryRequest({ queryId: null, resetNew: true })
    setCurrentView('studio')
  }

  return (
    <div className="h-screen w-screen flex bg-[#f4f7fb] text-slate-800 overflow-hidden font-sans">
      <Sidebar onNavigate={setCurrentView} currentView={currentView} />

      <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#f4f7fb] overflow-hidden">
        {currentView === 'pipelines' && (
          <div className="flex-1 overflow-y-auto p-6 lg:p-8">
            <PipelinesOverview
              onOpenInStudio={handleOpenInStudio}
              onCreateNewInStudio={handleCreateNewInStudio}
              onOpenSettings={() => setCurrentView('settings')}
              onOpenLogs={() => setCurrentView('logs')}
            />
          </div>
        )}

        {currentView === 'studio' && (
          <div className="flex-1 min-h-0 p-6 flex flex-col h-full overflow-hidden">
            <DashboardView
              studioRequest={studioQueryRequest}
              onConsumeStudioRequest={() => setStudioQueryRequest(null)}
              onNavigateToPipelines={() => setCurrentView('pipelines')}
            />
          </div>
        )}

        {currentView === 'logs' && (
          <div className="flex-1 min-h-0 p-6 lg:p-8 flex flex-col h-full overflow-hidden">
            <LogsView />
          </div>
        )}

        {currentView === 'settings' && (
          <div className="flex-1 overflow-y-auto p-6 lg:p-8">
            <SettingsView />
          </div>
        )}
      </main>

      <Toaster richColors position="bottom-right" theme="light" />
      <AutoSyncManager />
    </div>
  )
}

export default App
