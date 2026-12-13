import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BookOpen,
  CircleDashed,
  Compass,
  Lightbulb,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import type { Analysis, AnalysisMode } from '@/lib/types'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Badge } from './ui/badge'
import { Skeleton } from './ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from './ui/tabs'

interface AnalysisPanelProps {
  fingerprint: string
  analysis: Analysis | null
}

/** Fire-and-forget progress recording; learning stats must never block the UI. */
function record(kind: Parameters<typeof api.recordProgress>[0], detail?: Record<string, unknown>) {
  api
    .recordProgress(kind, detail)
    .catch(() => {})
}

/** One numbered question section. */
function Question({
  icon: Icon,
  question,
  children,
}: {
  icon: typeof Compass
  question: string
  children: React.ReactNode
}) {
  return (
    <section className="rounded-lg border bg-card p-4">
      <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        {question}
      </h4>
      <div className="text-sm leading-relaxed text-foreground/90">{children}</div>
    </section>
  )
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2">
          <CircleDashed className="mt-1 h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

function NumberedList({ items }: { items: string[] }) {
  return (
    <ol className="space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2">
          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono text-[10px] font-semibold text-primary">
            {i + 1}
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ol>
  )
}

/**
 * AI analysis panel built around six beginner-friendly questions:
 * what happened, where, why, how to fix, what to learn, how to prevent.
 *
 * Facts come from the log itself; causes are clearly labeled as hypotheses.
 * The model's output is displayed as text only — never executed.
 */
export function AnalysisPanel({ fingerprint, analysis }: AnalysisPanelProps) {
  const queryClient = useQueryClient()
  const [jobId, setJobId] = useState<number | null>(null)
  const [mode, setMode] = useState<AnalysisMode>('beginner')
  const [hintsShown, setHintsShown] = useState(0)

  const mutation = useMutation({
    mutationFn: () => api.analyzeGroup(fingerprint, { mode }),
    onSuccess: (data) => setJobId(data.job_id),
    onError: (err: Error) => toast.error(err.message),
  })

  const { data: job } = useQuery({
    queryKey: ['analysis-job', jobId],
    queryFn: () => api.getJob(jobId!),
    enabled: jobId !== null,
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status === 'pending' || status === 'running' ? 1500 : false
    },
  })

  // Refresh the group (and cached analysis) once a job finishes.
  useEffect(() => {
    if (job?.status === 'done' || job?.status === 'failed') {
      queryClient.invalidateQueries({ queryKey: ['group'] })
      queryClient.invalidateQueries({ queryKey: ['progress'] })
    }
  }, [job?.status, queryClient])

  // Reset progressive hints whenever a fresh result arrives.
  useEffect(() => {
    if (job?.status === 'done') setHintsShown(0)
  }, [job?.status, jobId])

  const current: Analysis | null =
    job?.status === 'done' && job.result ? job.result : analysis

  const isRunning =
    mutation.isPending ||
    (job && (job.status === 'pending' || job.status === 'running'))

  const changeMode = (next: AnalysisMode) => {
    if (next === mode) return
    setMode(next)
    record('mode_changed', { mode: next })
  }

  const revealNextHint = () => {
    setHintsShown((n) => n + 1)
    record('hint_revealed', { fingerprint })
  }

  const hasSixQuestions = Boolean(
    current &&
      (current.what_happened || current.how_to_fix || current.root_causes?.length),
  )
  const hints = current?.hints ?? []

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="h-4 w-4 text-primary" aria-hidden />
          Analysis
          {current?.source === 'ai' && (
            <Badge variant="info" className="ml-1">
              {current.model ?? 'AI'}
            </Badge>
          )}
          {current?.source === 'baseline' && (
            <Badge variant="neutral" className="ml-1">
              Baseline
            </Badge>
          )}
          {current?.mode && (
            <Badge variant="neutral" className="hidden sm:inline-flex">
              {current.mode}
            </Badge>
          )}
        </CardTitle>
        <div className="flex items-center gap-2">
          <Tabs value={mode} onValueChange={(v) => changeMode(v as AnalysisMode)}>
            <TabsList aria-label="Explanation style">
              <TabsTrigger value="beginner">Beginner</TabsTrigger>
              <TabsTrigger value="advanced">Advanced</TabsTrigger>
            </TabsList>
          </Tabs>
          <Button
            size="sm"
            variant={current ? 'outline' : 'default'}
            onClick={() => mutation.mutate()}
            disabled={isRunning}
          >
            {isRunning ? (
              <>
                <Loader2 className="animate-spin" aria-hidden /> Analyzing…
              </>
            ) : (
              <>
                {current ? <RefreshCw aria-hidden /> : <Sparkles aria-hidden />}
                {current ? 'Re-analyze' : 'Analyze'}
              </>
            )}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {mutation.isError && (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <XCircle className="h-4 w-4" aria-hidden />
            {mutation.error.message}
          </p>
        )}

        {isRunning && !current && (
          <div className="space-y-2" aria-label="Analysis in progress" role="status">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <p className="flex items-center gap-2 pt-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
              Running local AI inference… this can take up to a minute.
            </p>
          </div>
        )}

        {job?.status === 'failed' && (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <XCircle className="h-4 w-4" aria-hidden />
            {job.error ?? 'Analysis failed.'}
          </p>
        )}

        {current && !isRunning && hasSixQuestions && (
          <div className="space-y-3">
            {current.what_happened && (
              <Question icon={Compass} question="What happened?">
                <p>{current.what_happened}</p>
              </Question>
            )}

            {current.where_it_happens && (
              <Question icon={MapPin} question="Where does it happen?">
                <p>{current.where_it_happens}</p>
              </Question>
            )}

            {(current.why?.length ?? 0) > 0 && (
              <Question icon={ShieldAlert} question="Why did it happen?">
                <BulletList items={current.why!} />
                <p className="mt-2 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                  {mode === 'beginner'
                    ? 'These are likely causes based on the error message — educated guesses, not confirmed facts.'
                    : 'Candidate causes inferred from the log; verify against your code.'}
                </p>
              </Question>
            )}

            {(current.how_to_fix?.length ?? 0) > 0 && (
              <Question icon={Wrench} question="How do I fix it?">
                <NumberedList items={current.how_to_fix!} />
                {mode === 'beginner' && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Suggestions for review only — Traceback never runs AI-generated commands.
                  </p>
                )}
              </Question>
            )}

            {current.concept_to_learn && (
              <Question icon={BookOpen} question="What concept should I learn?">
                <p>{current.concept_to_learn}</p>
              </Question>
            )}

            {(current.how_to_prevent?.length ?? 0) > 0 && (
              <Question icon={ShieldCheck} question="How can I prevent it next time?">
                <BulletList items={current.how_to_prevent!} />
              </Question>
            )}

            {/* Legacy fields — shown in advanced mode for extra depth. */}
            {mode === 'advanced' && (current.evidence?.length ?? 0) > 0 && (
              <section className="rounded-lg border bg-muted/30 p-4">
                <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                  Evidence from the log (verified)
                </h4>
                <ul className="space-y-1">
                  {current.evidence!.map((e, i) => (
                    <li key={i} className="flex gap-2 text-sm leading-relaxed text-muted-foreground">
                      <span aria-hidden>•</span>
                      <span>{e}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {hints.length > 0 && (
              <section className="rounded-lg border border-dashed p-4">
                <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <Lightbulb className="h-4 w-4 text-amber-500" aria-hidden />
                  Hints ({hintsShown}/{hints.length})
                </h4>
                {hintsShown > 0 && (
                  <ol className="mb-3 space-y-1.5">
                    {hints.slice(0, hintsShown).map((hint, i) => (
                      <li key={i} className="flex gap-2 text-sm leading-relaxed">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500/15 font-mono text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                          {i + 1}
                        </span>
                        <span>{hint}</span>
                      </li>
                    ))}
                  </ol>
                )}
                {hintsShown < hints.length ? (
                  <Button size="sm" variant="outline" onClick={revealNextHint}>
                    <Lightbulb className="h-3.5 w-3.5 text-amber-500" aria-hidden />
                    {hintsShown === 0 ? 'Need a hint?' : 'Show next hint'}
                  </Button>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    That&apos;s all the hints — try working through the fix steps above.
                  </p>
                )}
              </section>
            )}
          </div>
        )}

        {/* Fallback for analyses cached before the six-question redesign. */}
        {current && !isRunning && !hasSixQuestions && (
          <div className="space-y-3 text-sm">
            {current.summary && <p className="leading-relaxed">{current.summary}</p>}
            {(current.root_causes?.length ?? 0) > 0 && (
              <section>
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Potential root causes
                </h4>
                <BulletList items={current.root_causes!} />
              </section>
            )}
            {(current.recommendations?.length ?? 0) > 0 && (
              <section>
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Recommendations
                </h4>
                <NumberedList items={current.recommendations!} />
              </section>
            )}
            <p className="text-xs text-muted-foreground">
              This analysis was created before the learning redesign. Click{' '}
              <span className="font-medium">Re-analyze</span> for the six-question format.
            </p>
          </div>
        )}

        {!current && !isRunning && !mutation.isError && (
          <p className="text-sm text-muted-foreground">
            No analysis yet. Run local AI inference for a plain-language explanation — or rely on
            the deterministic baseline if the AI server is offline.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
