import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AlertTriangle, CheckCircle2, Layers, ListX, UploadCloud } from 'lucide-react'
import { api } from '@/lib/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { CategoryBadge, SeverityBadge } from '@/components/badges'

/* Chart colors are verified to pass WCAG 1.4.11 (>= 3:1) against BOTH the
   white card background and the dark card background, so they work in both themes. */
const SEVERITY_COLORS: Record<string, string> = {
  critical: '#dc2626', // red-600
  high: '#d97706', // amber-600
  medium: '#0284c7', // sky-600
  low: '#64748b', // slate-500
}

const CATEGORY_COLORS = [
  '#2563eb', // blue-600
  '#7c3aed', // violet-600
  '#0284c7', // sky-600
  '#059669', // emerald-600
  '#d97706', // amber-600
  '#e11d48', // rose-600
  '#ea580c', // orange-600
  '#9333ea', // purple-600
]

const AXIS_TICK = { fontSize: 13, fill: 'hsl(var(--muted-foreground))' }
const AXIS_STROKE = 'hsl(var(--muted-foreground))'

function ChartTooltipContent({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border bg-popover px-4 py-3 text-sm shadow-md">
      <p className="font-medium">{label}</p>
      {payload.map((p: any) => (
        <p key={p.dataKey} className="text-muted-foreground">
          {p.name}: <span className="text-foreground">{p.value}</span>
        </p>
      ))}
    </div>
  )
}

export function DashboardPage() {
  const { data: stats, isLoading, isError, error } = useQuery({
    queryKey: ['stats'],
    queryFn: api.stats,
  })

  if (isLoading) {
    return (
      <div className="space-density">
        <Skeleton className="h-9 w-48" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    )
  }

  if (isError || !stats) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="pt-6">
          <p className="flex items-center gap-2 text-base text-destructive">
            <AlertTriangle className="h-5 w-5" aria-hidden />
            Failed to load dashboard: {(error as Error)?.message ?? 'unknown error'}.
            Is the backend running on port 8000?
          </p>
        </CardContent>
      </Card>
    )
  }

  const timeline = Object.entries(stats.events_per_day).map(([day, count]) => ({
    day: day.slice(5),
    count,
  }))
  const severityData = Object.entries(stats.by_severity).map(([name, value]) => ({
    name,
    value,
  }))
  const categoryData = Object.entries(stats.by_category)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, value]) => ({ name, value }))

  const cards = [
    { label: 'Total errors', value: stats.total_events, icon: ListX, to: '/history' },
    { label: 'Open', value: stats.open, icon: AlertTriangle, to: '/history?status=open' },
    { label: 'Resolved', value: stats.resolved, icon: CheckCircle2, to: '/history?status=resolved' },
    { label: 'Unique groups', value: stats.unique_groups, icon: Layers, to: '/groups' },
  ]

  return (
    <div className="space-density">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-base text-muted-foreground">
            Error overview from your local analysis history.
          </p>
        </div>
        <Link to="/analyze" className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-base font-medium text-primary-foreground transition-colors hover:bg-primary/90">
          <UploadCloud className="h-5 w-5" aria-hidden /> New analysis
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, to }) => (
          <Link key={label} to={to} className="group">
            <Card className="transition-colors group-hover:border-primary/40">
              <CardContent className="flex items-center gap-4 pt-6">
                <div className="rounded-md bg-muted p-3 text-muted-foreground">
                  <Icon className="h-6 w-6" aria-hidden />
                </div>
                <div>
                  <p className="text-3xl font-semibold tabular-nums">{value}</p>
                  <p className="text-sm text-muted-foreground">{label}</p>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg">Errors — last 14 days</CardTitle>
          </CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeline} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="errFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis dataKey="day" tick={AXIS_TICK} stroke={AXIS_STROKE} />
                <YAxis allowDecimals={false} tick={AXIS_TICK} stroke={AXIS_STROKE} />
                <Tooltip content={<ChartTooltipContent />} />
                <Area
                  type="monotone"
                  dataKey="count"
                  name="Errors"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fill="url(#errFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">By severity</CardTitle>
          </CardHeader>
          <CardContent className="h-80">
            {severityData.length === 0 ? (
              <p className="pt-16 text-center text-base text-muted-foreground">No data yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={severityData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={95}
                    paddingAngle={2}
                  >
                    {severityData.map((entry) => (
                      <Cell key={entry.name} fill={SEVERITY_COLORS[entry.name] ?? SEVERITY_COLORS.low} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltipContent />} />
                </PieChart>
              </ResponsiveContainer>
            )}
            <div className="mt-2 flex flex-wrap justify-center gap-3">
              {severityData.map((s) => (
                <span key={s.name} className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: SEVERITY_COLORS[s.name] }}
                    aria-hidden
                  />
                  {s.name} ({s.value})
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Top categories</CardTitle>
          </CardHeader>
          <CardContent className="h-80">
            {categoryData.length === 0 ? (
              <p className="pt-16 text-center text-base text-muted-foreground">No data yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                  <XAxis dataKey="name" tick={AXIS_TICK} stroke={AXIS_STROKE} />
                  <YAxis allowDecimals={false} tick={AXIS_TICK} stroke={AXIS_STROKE} />
                  <Tooltip content={<ChartTooltipContent />} cursor={{ fill: 'hsl(var(--muted))' }} />
                  <Bar dataKey="value" name="Errors" radius={[4, 4, 0, 0]}>
                    {categoryData.map((_, i) => (
                      <Cell key={i} fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Most frequent errors</CardTitle>
          </CardHeader>
          <CardContent>
            {stats.top_groups.length === 0 ? (
              <p className="py-16 text-center text-base text-muted-foreground">
                No errors ingested yet.{' '}
                <Link to="/analyze" className="text-primary underline underline-offset-4">
                  Analyze your first log
                </Link>
                .
              </p>
            ) : (
              <ul className="divide-y">
                {stats.top_groups.map((g) => (
                  <li key={g.fingerprint}>
                    <Link
                      to={`/groups/${g.fingerprint}`}
                      className="flex items-center justify-between gap-3 py-3.5 transition-colors hover:bg-accent/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-sm">
                          {g.exception_type ?? 'Unknown'}
                          {g.message ? `: ${g.message}` : ''}
                        </p>
                        <div className="mt-1 flex items-center gap-2">
                          <CategoryBadge category={g.category} />
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <SeverityBadge severity={g.severity} />
                        <span className="text-base font-semibold tabular-nums text-muted-foreground">
                          ×{g.count}
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
