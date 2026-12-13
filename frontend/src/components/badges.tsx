import { Badge } from './ui/badge'
import type { ErrorEvent } from '@/lib/types'

const severityConfig: Record<
  ErrorEvent['severity'],
  { label: string; variant: 'destructive' | 'warning' | 'info' | 'neutral' }
> = {
  critical: { label: 'Critical', variant: 'destructive' },
  high: { label: 'High', variant: 'warning' },
  medium: { label: 'Medium', variant: 'info' },
  low: { label: 'Low', variant: 'neutral' },
}

export function SeverityBadge({ severity }: { severity: ErrorEvent['severity'] }) {
  const cfg = severityConfig[severity] ?? severityConfig.medium
  return (
    <Badge variant={cfg.variant} title={`Severity: ${cfg.label}`}>
      {cfg.label}
    </Badge>
  )
}

const categoryColors: Record<string, string> = {
  database: 'bg-violet-500/15 text-violet-700 dark:text-violet-400 border-transparent',
  network: 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-transparent',
  configuration: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-transparent',
  dependency: 'bg-orange-500/15 text-orange-700 dark:text-orange-400 border-transparent',
  authentication: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-transparent',
  type: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-transparent',
  validation: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-transparent',
  syntax: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-400 border-transparent',
  runtime: 'bg-red-500/15 text-red-700 dark:text-red-400 border-transparent',
  resource: 'bg-lime-500/15 text-lime-700 dark:text-lime-400 border-transparent',
  other: 'bg-muted text-muted-foreground border-transparent',
}

export function CategoryBadge({ category }: { category: string }) {
  return (
    <Badge
      variant="outline"
      className={categoryColors[category] ?? categoryColors.other}
      title={`Category: ${category}`}
    >
      {category}
    </Badge>
  )
}

export function StatusBadge({ status }: { status: ErrorEvent['status'] }) {
  if (status === 'resolved') return <Badge variant="success">Resolved</Badge>
  if (status === 'ignored') return <Badge variant="neutral">Ignored</Badge>
  return <Badge variant="secondary">Open</Badge>
}
