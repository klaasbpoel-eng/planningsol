import { lazy, Suspense, useState } from 'react'
import { Sidebar, AppView } from './components/Sidebar'
import { PipelinesOverview } from './components/PipelinesOverview'
import { Toaster } from 'sonner'
import { AutoSyncManager } from './components/AutoSyncManager'

const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
)
const LogsView = lazy(() =>
  import('./components/LogsView').then((m) => ({ default: m.LogsView }))
)
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
)

function ViewFallback() {
  return (
    <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
      Bezig met laden...
    </div>
  )
}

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
    <div className="h-screen w-screen flex bg-[#f4f6f9] text-[#172336] overflow-hidden font-sans">
      <Sidebar onNavigate={setCurrentView} currentView={currentView} />

      <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#f4f6f9] overflow-hidden">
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
            <Suspense fallback={<ViewFallback />}>
              <DashboardView
                studioRequest={studioQueryRequest}
                onConsumeStudioRequest={() => setStudioQueryRequest(null)}
                onNavigateToPipelines={() => setCurrentView('pipelines')}
              />
            </Suspense>
          </div>
        )}

        {currentView === 'logs' && (
          <div className="flex-1 min-h-0 p-6 lg:p-8 flex flex-col h-full overflow-hidden">
            <Suspense fallback={<ViewFallback />}>
              <LogsView />
            </Suspense>
          </div>
        )}

        {currentView === 'settings' && (
          <div className="flex-1 overflow-y-auto p-6 lg:p-8">
            <Suspense fallback={<ViewFallback />}>
              <SettingsView />
            </Suspense>
          </div>
        )}
      </main>

      <Toaster richColors position="bottom-right" theme="light" />
      <AutoSyncManager />
    </div>
  )
}

export default App
