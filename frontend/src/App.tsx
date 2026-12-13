import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from './components/theme-provider'
import { AppShell } from './components/app-shell'
import { DashboardPage } from './pages/dashboard'
import { AnalyzePage } from './pages/analyze'
import { HistoryPage } from './pages/history'
import { GroupsPage } from './pages/groups'
import { GroupDetailPage } from './pages/group-detail'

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
      <ThemeProvider>
        <BrowserRouter>
          <AppShell>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/analyze" element={<AnalyzePage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/groups" element={<GroupsPage />} />
              <Route path="/groups/:fingerprint" element={<GroupDetailPage />} />
              <Route path="*" element={<DashboardPage />} />
            </Routes>
          </AppShell>
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
