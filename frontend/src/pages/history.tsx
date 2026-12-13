import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Search,
  Trash2,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { ErrorEvent } from '@/lib/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { StackTraceView } from '@/components/stack-trace-view'
import { CategoryBadge, SeverityBadge, StatusBadge } from '@/components/badges'
import { formatDate, relativeTime } from '@/lib/utils'

const PAGE_SIZE = 25

function EventRow({ event }: { event: ErrorEvent }) {
  const [expanded, setExpanded] = useState(false)
  const queryClient = useQueryClient()

  const statusMutation = useMutation({
    mutationFn: (status: ErrorEvent['status']) => api.updateStatus(event.id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] })
      queryClient.invalidateQueries({ queryKey: ['stats'] })
      queryClient.invalidateQueries({ queryKey: ['group', event.fingerprint] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteEvent(event.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] })
      queryClient.invalidateQueries({ queryKey: ['stats'] })
    },
  })

  return (
    <div className="border-b last:border-b-0">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <button
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-expanded={expanded}
        >
          {expanded ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-mono text-sm">
              <span className="font-semibold">{event.exception_type ?? 'Unknown'}</span>
              {event.message ? `: ${event.message}` : ''}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Link
                to={`/groups/${event.fingerprint}`}
                className="underline-offset-2 hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {event.fingerprint}
              </Link>
              <span aria-hidden>·</span>
              <span title={formatDate(event.created_at)}>{relativeTime(event.created_at)}</span>
              <span aria-hidden>·</span>
              <span>{event.language}</span>
              {event.affected_files[0] && (
                <>
                  <span aria-hidden>·</span>
                  <span className="truncate font-mono">{event.affected_files[0]}</span>
                </>
              )}
            </p>
          </div>
        </button>
        <div className="flex shrink-0 items-center gap-2">
          <SeverityBadge severity={event.severity} />
          <CategoryBadge category={event.category} />
          <StatusBadge status={event.status} />
        </div>
      </div>

      {expanded && (
        <div className="space-y-4 border-t bg-muted/20 px-4 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Status:</span>
            {(['open', 'resolved', 'ignored'] as const).map((s) => (
              <Button
                key={s}
                size="sm"
                variant={event.status === s ? 'default' : 'outline'}
                onClick={() => statusMutation.mutate(s)}
                disabled={statusMutation.isPending || event.status === s}
              >
                {s}
              </Button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-destructive hover:text-destructive"
              onClick={() => {
                if (window.confirm('Delete this error event?')) deleteMutation.mutate()
              }}
              disabled={deleteMutation.isPending}
              aria-label="Delete event"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
            </Button>
          </div>
          <StackTraceView
            rawLog={event.raw_log}
            frames={event.frames}
            affectedFiles={event.affected_files}
          />
        </div>
      )}
    </div>
  )
}

export function HistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState(searchParams.get('q') ?? '')
  const status = searchParams.get('status') ?? ''
  const category = searchParams.get('category') ?? ''
  const severity = searchParams.get('severity') ?? ''
  const page = Number(searchParams.get('page') ?? '1')

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    next.set('page', '1')
    setSearchParams(next)
  }

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['events', { q: search, status, category, severity, page }],
    queryFn: () =>
      api.listEvents({
        q: search || undefined,
        status: status || undefined,
        category: category || undefined,
        severity: severity || undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
  })

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  return (
    <div className="space-density">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Error history</h1>
        <p className="text-base text-muted-foreground">
          Every ingested error, searchable and filterable.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form
          className="relative min-w-[220px] flex-1"
          onSubmit={(e) => {
            e.preventDefault()
            setParam('q', search)
          }}
          role="search"
        >
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search messages, exceptions, logs…"
            className="pl-9"
            aria-label="Search errors"
          />
        </form>
        <Select
          value={status}
          onChange={(e) => setParam('status', e.target.value)}
          className="w-auto"
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
          <option value="ignored">Ignored</option>
        </Select>
        <Select
          value={severity}
          onChange={(e) => setParam('severity', e.target.value)}
          className="w-auto"
          aria-label="Filter by severity"
        >
          <option value="">All severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </Select>
        <Select
          value={category}
          onChange={(e) => setParam('category', e.target.value)}
          className="w-auto"
          aria-label="Filter by category"
        >
          <option value="">All categories</option>
          {[
            'database', 'network', 'configuration', 'dependency', 'authentication',
            'type', 'validation', 'syntax', 'runtime', 'resource', 'other',
          ].map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </Select>
      </div>

      {isError && (
        <Card className="border-destructive/40">
          <p className="flex items-center gap-2 p-4 text-base text-destructive">
            <AlertTriangle className="h-4 w-4" aria-hidden />
            Failed to load history: {(error as Error)?.message}
          </p>
        </Card>
      )}

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : data && data.events.length === 0 ? (
          <div className="p-10 text-center text-base text-muted-foreground">
            No errors found.{' '}
            <Link to="/analyze" className="text-primary underline underline-offset-4">
              Analyze a log
            </Link>{' '}
            to get started.
          </div>
        ) : (
          data?.events.map((ev) => <EventRow key={ev.id} event={ev} />)
        )}
      </Card>

      {data && data.total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {page} of {totalPages} · {data.total} events
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setParam('page', String(page - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setParam('page', String(page + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {status && (
        <Badge variant="secondary" className="cursor-pointer" onClick={() => setParam('status', '')}>
          Filtered: {status} ✕
        </Badge>
      )}
    </div>
  )
}
