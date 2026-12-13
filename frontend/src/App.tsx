import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { SettingsProvider } from './components/settings-provider'
import { AppShell } from './components/app-shell'
import { TooltipProvider } from './components/ui/tooltip'
import { DashboardPage } from './pages/dashboard'
import { AnalyzePage } from './pages/analyze'
import { HistoryPage } from './pages/history'
import { GroupsPage } from './pages/groups'
import { GroupDetailPage } from './pages/group-detail'
import { LearnPage } from './pages/learn'
import { GlossaryPage } from './pages/glossary'
import { ExamplesPage } from './pages/examples'
import { SettingsPage } from './pages/settings'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  },
})

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SettingsProvider>
        <TooltipProvider delayDuration={200}>
          <BrowserRouter>
            <AppShell>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/analyze" element={<AnalyzePage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/groups" element={<GroupsPage />} />
                <Route path="/groups/:fingerprint" element={<GroupDetailPage />} />
                <Route path="/learn" element={<LearnPage />} />
                <Route path="/learn/glossary" element={<GlossaryPage />} />
                <Route path="/learn/examples" element={<ExamplesPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<DashboardPage />} />
              </Routes>
            </AppShell>
            <Toaster position="bottom-right" richColors closeButton />
          </BrowserRouter>
        </TooltipProvider>
      </SettingsProvider>
    </QueryClientProvider>
  )
}
