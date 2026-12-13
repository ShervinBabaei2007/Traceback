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
  Settings,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSettings } from './settings-provider'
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
  const { resolvedTheme, setTheme, showSidebar } = useSettings()
  const location = useLocation()
  const { data: health } = useQuery({
    queryKey: ['ai-health'],
    queryFn: api.aiHealth,
    refetchInterval: 30_000,
  })

  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar */}
      {showSidebar && (
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r bg-card md:flex">
          <div className="flex h-16 items-center gap-2 border-b px-5">
            <Activity className="h-6 w-6 text-primary" aria-hidden />
            <span className="text-base font-semibold tracking-tight">Traceback</span>
          </div>
          <nav className="flex-1 space-y-1.5 p-4" aria-label="Main navigation">
            {nav.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-md px-4 py-2.5 text-base font-medium transition-colors',
                    isActive
                      ? 'bg-accent text-accent-foreground'
                      : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                  )
                }
              >
                <Icon className="h-5 w-5" aria-hidden />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="border-t p-4">
            <div
              className="mb-3 flex items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm"
              title={
                health === undefined
                  ? 'Checking AI server…'
                  : health.available
                    ? health.hint ?? `Connected: ${health.model_in_use} at ${health.endpoint ?? '?'}`
                    : health.hint ?? `AI server unreachable — baseline analysis only${health.error ? ` (${health.error})` : ''}`
              }
            >
              <span
                className={cn(
                  'h-2.5 w-2.5 shrink-0 rounded-full',
                  health === undefined
                    ? 'bg-muted-foreground/40'
                    : health.available && health.model_available !== false
                      ? 'bg-emerald-600'
                      : 'bg-amber-600',
                )}
                aria-hidden
              />
              <span className="truncate text-muted-foreground">
                {health === undefined
                  ? 'Checking AI…'
                  : health.available
                    ? health.model_available === false
                      ? 'AI model mismatch'
                      : 'AI online'
                    : 'AI offline (baseline)'}
              </span>
            </div>
            <NavLink
              to="/settings"
              className={({ isActive }) =>
                cn(
                  'flex w-full items-center gap-3 rounded-md px-4 py-2.5 text-base font-medium transition-colors',
                  isActive
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                )
              }
            >
              <Settings className="h-5 w-5" aria-hidden />
              Settings
            </NavLink>
            <button
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              className="mt-1 flex w-full items-center gap-3 rounded-md px-4 py-2.5 text-base font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-5 w-5" aria-hidden />
              ) : (
                <Moon className="h-5 w-5" aria-hidden />
              )}
              {resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}
            </button>
          </div>
        </aside>
      )}

      {/* Mobile top bar */}
      <div
        className={cn(
          'fixed inset-x-0 top-0 z-30 flex h-16 items-center justify-between border-b bg-card px-4 md:hidden',
          !showSidebar && 'pl-4',
        )}
      >
        <div className="flex items-center gap-2">
          <Activity className="h-6 w-6 text-primary" aria-hidden />
          <span className="text-base font-semibold">Traceback</span>
        </div>
        <div className="flex items-center gap-1">
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              cn(
                'rounded-md p-2.5 transition-colors',
                isActive
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )
            }
            aria-label="Settings"
          >
            <Settings className="h-5 w-5" />
          </NavLink>
          <button
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            className="rounded-md p-2.5 text-muted-foreground hover:bg-accent"
            aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {resolvedTheme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
        </div>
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
                'flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs font-medium',
                isActive ? 'text-primary' : 'text-muted-foreground',
              )
            }
          >
            <Icon className="h-5 w-5" aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Main content */}
      <main
        key={location.pathname}
        className={cn(
          'min-w-0 flex-1 animate-fade-in px-4 pb-24 pt-20 md:px-8 md:pb-10 md:pt-8',
          showSidebar ? 'md:ml-64' : '',
        )}
      >
        <div className="mx-auto w-full max-w-[var(--content-width)]">{children}</div>
      </main>
    </div>
  )
}