import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AlertTriangle, Search } from 'lucide-react'
import { api } from '@/lib/api'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { CategoryBadge, SeverityBadge } from '@/components/badges'
import { relativeTime } from '@/lib/utils'

export function GroupsPage() {
  const [search, setSearch] = useState('')

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['groups'],
    queryFn: () => api.listGroups(),
  })

  const filtered = (data?.groups ?? []).filter((g) => {
    if (!search) return true
    const q = search.toLowerCase()
    return (
      (g.exception_type ?? '').toLowerCase().includes(q) ||
      (g.message ?? '').toLowerCase().includes(q) ||
      g.fingerprint.includes(q)
    )
  })

  return (
    <div className="space-density">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Error groups</h1>
        <p className="text-base text-muted-foreground">
          Duplicate errors are grouped by deterministic fingerprint — one entry per unique issue.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter groups…"
          className="pl-9"
          aria-label="Filter groups"
        />
      </div>

      {isError && (
        <Card className="border-destructive/40">
          <p className="flex items-center gap-2 p-4 text-base text-destructive">
            <AlertTriangle className="h-4 w-4" aria-hidden />
            Failed to load groups: {(error as Error)?.message}
          </p>
        </Card>
      )}

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-base text-muted-foreground">
            No groups found.{' '}
            <Link to="/analyze" className="text-primary underline underline-offset-4">
              Analyze a log
            </Link>{' '}
            to get started.
          </div>
        ) : (
          <ul>
            {filtered.map((g) => (
              <li key={g.fingerprint} className="border-b last:border-b-0">
                <Link
                  to={`/groups/${g.fingerprint}`}
                  className="flex flex-wrap items-center gap-3 px-4 py-3.5 transition-colors hover:bg-accent/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-sm">
                      <span className="font-semibold">{g.exception_type ?? 'Unknown'}</span>
                      {g.message ? `: ${g.message}` : ''}
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      <span className="font-mono">{g.fingerprint}</span> · first seen{' '}
                      {relativeTime(g.first_seen)} · last seen {relativeTime(g.last_seen)}
                      {g.open_count > 0 && ` · ${g.open_count} open`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <SeverityBadge severity={g.severity} />
                    <CategoryBadge category={g.category} />
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums">
                      ×{g.count}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
