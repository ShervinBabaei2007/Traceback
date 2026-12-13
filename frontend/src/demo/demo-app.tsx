import { Bug, Github, Moon, Sun } from 'lucide-react'
import { HashRouter, Link, NavLink, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { SettingsProvider, useSettings } from '@/components/settings-provider'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { DemoBanner } from './demo-banner'
import { EXTENSION_URL, REPO_URL } from './demo-links'
import { DemoExperience } from './demo-experience'
import { LandingPage } from './landing-page'

/**
 * Entry point for the static public demo build (`npm run build:demo`).
 *
 * Reuses the app's design system (settings, theme, UI primitives) but makes
 * no backend calls: every analysis comes from pre-generated data built by the
 * real pipeline. HashRouter keeps deep links working on static hosts such as
 * GitHub Pages without server-side rewrites.
 */
export function DemoApp() {
  return (
    <SettingsProvider>
      <TooltipProvider delayDuration={200}>
        <HashRouter>
          <DemoBanner />
          <DemoHeader />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/demo" element={<DemoExperience />} />
              <Route path="*" element={<LandingPage />} />
            </Routes>
          </main>
          <DemoFooter />
        </HashRouter>
        <Toaster position="bottom-right" richColors closeButton />
      </TooltipProvider>
    </SettingsProvider>
  )
}

function DemoHeader() {
  const { resolvedTheme, setTheme } = useSettings()
  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      isActive
        ? 'bg-primary/10 text-primary'
        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
    )

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-md font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Bug className="h-5 w-5 text-primary" aria-hidden />
          Traceback
          <Badge variant="secondary" className="ml-0.5">
            Demo
          </Badge>
        </Link>
        <nav className="ml-4 hidden items-center gap-1 sm:flex" aria-label="Demo">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/demo" className={navLinkClass}>
            Interactive demo
          </NavLink>
          <a
            href={EXTENSION_URL}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            VS Code extension
          </a>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden />
            ) : (
              <Moon className="h-4 w-4" aria-hidden />
            )}
          </Button>
          <a
            href={REPO_URL}
            rel="noopener noreferrer"
            aria-label="Traceback on GitHub"
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'icon' }),
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            )}
          >
            <Github className="h-4 w-4" aria-hidden />
          </a>
        </div>
      </div>
    </header>
  )
}

function DemoFooter() {
  return (
    <footer className="border-t py-6 text-center text-xs text-muted-foreground">
      <p>
        Traceback — open-source, beginner-friendly error analysis. Runs locally; your code and
        logs stay on your machine.
      </p>
      <p className="mt-1">
        <a href={REPO_URL} className="underline underline-offset-2 hover:text-foreground">
          GitHub
        </a>{' '}
        ·{' '}
        <a href={EXTENSION_URL} className="underline underline-offset-2 hover:text-foreground">
          VS Code extension
        </a>
      </p>
    </footer>
  )
}
