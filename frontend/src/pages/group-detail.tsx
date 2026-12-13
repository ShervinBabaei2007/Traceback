import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import { api } from '@/lib/api'
import type { ErrorEvent } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { AnalysisPanel } from '@/components/analysis-panel'
import { StackTraceView } from '@/components/stack-trace-view'
import { CategoryBadge, SeverityBadge, StatusBadge } from '@/components/badges'
import { formatDate, relativeTime } from '@/lib/utils'

function OccurrenceRow({ event, defaultOpen }: { event: ErrorEvent; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen)
  const queryClient = useQueryClient()

  const statusMutation = useMutation({
    mutationFn: (status: ErrorEvent['status']) => api.updateStatus(event.id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group'] })
      queryClient.invalidateQueries({ queryKey: ['events'] })
      queryClient.invalidateQueries({ queryKey: ['stats'] })
    },
  })

  return (
    <div className="border-b last:border-b-0">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
          aria-expanded={open}
        >
          {open ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <span className="truncate font-mono text-xs text-muted-foreground">
            #{event.id} · {formatDate(event.created_at)} · {event.source}
            {event.filename ? ` · ${event.filename}` : ''}
          </span>
        </button>
        <div className="flex items-center gap-1.5">
          <StatusBadge status={event.status} />
          {event.status !== 'resolved' && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => statusMutation.mutate('resolved')}
              disabled={statusMutation.isPending}
            >
              {statusMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : null}
              Resolve
            </Button>
          )}
          {event.status !== 'ignored' && event.status !== 'resolved' && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => statusMutation.mutate('ignored')}
              disabled={statusMutation.isPending}
            >
              Ignore
            </Button>
          )}
        </div>
      </div>
      {open && (
        <div className="border-t bg-muted/20 px-4 py-4">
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

export function GroupDetailPage() {
  const { fingerprint } = useParams<{ fingerprint: string }>()
  const navigate = useNavigate()
  const { data: group, isLoading, isError, error } = useQuery({
    queryKey: ['group', fingerprint],
    queryFn: () => api.getGroup(fingerprint!),
    enabled: !!fingerprint,
  })

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </div>
    )
  }

  if (isError || !group) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="space-y-3 pt-6">
          <p className="text-base text-destructive">
            Group not found: {(error as Error)?.message ?? fingerprint}
          </p>
          <Button variant="outline" size="sm" onClick={() => navigate('/groups')}>
            <ArrowLeft aria-hidden /> Back to groups
          </Button>
        </CardContent>
      </Card>
    )
  }

  const latest = group.events[0]

  return (
    <div className="space-density">
      <div>
        <Link
          to="/groups"
          className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" aria-hidden /> All groups
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words font-mono text-2xl font-semibold tracking-tight">
              {group.exception_type ?? 'Unknown error'}
              {group.message ? `: ${group.message}` : ''}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="font-mono">{group.fingerprint}</span>
              <span aria-hidden>·</span>
              <span>{group.count} occurrence{group.count === 1 ? '' : 's'}</span>
              <span aria-hidden>·</span>
              <span>last seen {relativeTime(latest?.created_at)}</span>
              <span aria-hidden>·</span>
              <span>{group.language}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <SeverityBadge severity={group.severity} />
            <CategoryBadge category={group.category} />
          </div>
        </div>
      </div>

      <AnalysisPanel fingerprint={group.fingerprint} analysis={group.analysis} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Latest stack trace
            {latest?.filename && (
              <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
                {latest.filename}
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {latest ? (
            <StackTraceView
              rawLog={latest.raw_log}
              frames={latest.frames}
              affectedFiles={latest.affected_files}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No occurrences recorded.</p>
          )}
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle className="text-base">Occurrences ({group.events.length})</CardTitle>
        </CardHeader>
        <div>
          {group.events.map((ev, i) => (
            <OccurrenceRow key={ev.id} event={ev} defaultOpen={i === 0 && group.events.length === 1} />
          ))}
        </div>
      </Card>
    </div>
  )
}
