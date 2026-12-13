import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  UploadCloud,
  History,
  Layers,
  Moon,
  Sun,
  Activity,
  GraduationCap,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTheme } from './theme-provider'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/analyze', label: 'Analyze', icon: UploadCloud },
  { to: '/learn', label: 'Learn', icon: GraduationCap },
  { to: '/history', label: 'History', icon: History },
  { to: '/groups', label: 'Groups', icon: Layers },
]

export function AppShell({ children }: { children: React.ReactNode }) {
  const { theme, toggle } = useTheme()
  const location = useLocation()
  const { data: health } = useQuery({
    queryKey: ['ai-health'],
    queryFn: api.aiHealth,
    refetchInterval: 30_000,
  })

  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r bg-card md:flex">
        <div className="flex h-14 items-center gap-2 border-b px-4">
          <Activity className="h-5 w-5 text-primary" aria-hidden />
          <span className="text-sm font-semibold tracking-tight">Traceback</span>
        </div>
        <nav className="flex-1 space-y-1 p-3" aria-label="Main navigation">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                )
              }
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t p-3">
          <div
            className="mb-3 flex items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs"
            title={health?.available ? `Connected: ${health.model_in_use}` : 'AI server unavailable — baseline analysis only'}
          >
            <span
              className={cn(
                'h-2 w-2 shrink-0 rounded-full',
                health === undefined
                  ? 'bg-muted-foreground/40'
                  : health.available
                    ? 'bg-emerald-500'
                    : 'bg-amber-500',
              )}
              aria-hidden
            />
            <span className="truncate text-muted-foreground">
              {health === undefined
                ? 'Checking AI…'
                : health.available
                  ? 'AI online'
                  : 'AI offline (baseline)'}
            </span>
          </div>
          <button
            onClick={toggle}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b bg-card px-4 md:hidden">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" aria-hidden />
          <span className="text-sm font-semibold">Traceback</span>
        </div>
        <button
          onClick={toggle}
          className="rounded-md p-2 text-muted-foreground hover:bg-accent"
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-card md:hidden"
        aria-label="Mobile navigation"
      >
        {nav.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cn(
                'flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium',
                isActive ? 'text-primary' : 'text-muted-foreground',
              )
            }
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Main content */}
      <main
        key={location.pathname}
        className="min-w-0 flex-1 animate-fade-in px-4 pb-20 pt-16 md:ml-56 md:px-8 md:pb-8 md:pt-8"
      >
        {children}
      </main>
    </div>
  )
}
