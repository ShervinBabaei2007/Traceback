import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BookOpen,
  Check,
  CheckCircle2,
  Code,
  Compass,
  Eye,
  GraduationCap,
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
import { CodeBlock } from './ui/code-block'
import { Label } from './ui/label'
import { Skeleton } from './ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from './ui/tabs'
import { Textarea } from './ui/textarea'
import { BulletList, NumberedList, Question } from './analysis-parts'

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
  // Optional guided flow: the student tries a fix before the suggested
  // correction is revealed. Off by default; beginner/advanced modes are
  // unaffected and keep working exactly as before.
  const [guided, setGuided] = useState(false)
  const [attempt, setAttempt] = useState('')
  const [attemptSubmitted, setAttemptSubmitted] = useState(false)
  const [solutionRevealed, setSolutionRevealed] = useState(false)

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

  // Reset progressive hints and the guided flow whenever a fresh result arrives.
  useEffect(() => {
    if (job?.status === 'done') {
      setHintsShown(0)
      setAttempt('')
      setAttemptSubmitted(false)
      setSolutionRevealed(false)
    }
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

  const toggleGuided = () => {
    const next = !guided
    setGuided(next)
    if (next) {
      // Fresh guided session: drop any previous attempt/reveal state.
      setAttempt('')
      setAttemptSubmitted(false)
      setSolutionRevealed(false)
      record('guided_started', { fingerprint })
    }
  }

  const submitAttempt = () => {
    const text = attempt.trim()
    if (!text) return
    // The attempt is stored locally for progress only — never executed,
    // never sent to an AI provider.
    record('guided_attempt_submitted', { fingerprint, attempt: text, chars: text.length })
    setAttemptSubmitted(true)
  }

  const revealSolution = (skipped: boolean) => {
    setSolutionRevealed(true)
    record(skipped ? 'guided_skipped' : 'guided_solution_revealed', { fingerprint })
  }

  // In guided mode the suggested fix (and the concept/prevention content that
  // goes with it) stays hidden until the student submits an attempt or skips.
  const solutionVisible = !guided || solutionRevealed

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
            variant={guided ? 'default' : 'outline'}
            aria-pressed={guided}
            onClick={toggleGuided}
            title="Guided mode: try a fix yourself before seeing the suggested correction"
          >
            <GraduationCap aria-hidden /> Guided
          </Button>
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

            {guided && (
              <section
                className="rounded-lg border border-primary/40 bg-primary/5 p-4"
                aria-label="Guided debugging"
              >
                <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <GraduationCap className="h-4 w-4 text-primary" aria-hidden />
                  Guided debugging
                </h4>

                {!attemptSubmitted && !solutionRevealed && (
                  <>
                    <p className="mb-3 text-sm text-muted-foreground">
                      Read the log and the questions above, then try forming your own fix
                      before looking at the suggested correction. Describe what you would
                      change and why — a rough guess is enough. Your attempt stays on this
                      device; Traceback never runs or grades it.
                    </p>
                    <Label htmlFor="guided-attempt" className="mb-1.5 block text-xs font-medium">
                      Your attempted solution
                    </Label>
                    <Textarea
                      id="guided-attempt"
                      value={attempt}
                      onChange={(e) => setAttempt(e.target.value)}
                      rows={4}
                      placeholder="e.g. I think the divisor can be zero here, so I would check it before dividing…"
                      aria-describedby="guided-attempt-help"
                    />
                    <p id="guided-attempt-help" className="mt-1.5 text-xs text-muted-foreground">
                      Optional — you can also reveal the progressive hints below one at a
                      time, or skip straight to the fix whenever you like.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" onClick={submitAttempt} disabled={!attempt.trim()}>
                        <Check aria-hidden /> I&apos;ve tried a fix
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => revealSolution(true)}>
                        Stuck? Just show me the fix
                      </Button>
                    </div>
                  </>
                )}

                {attemptSubmitted && (
                  <>
                    <p className="mb-2 text-sm">
                      <CheckCircle2
                        className="mr-1 inline h-4 w-4 text-emerald-600"
                        aria-hidden
                      />
                      {solutionRevealed
                        ? 'Good habit: you formed a hypothesis before reading the answer. Compare it with the suggested fix below.'
                        : 'Nice — you tried before looking. Ready to compare your idea with the suggested fix?'}
                    </p>
                    <div className="mb-3 rounded-md bg-background/60 p-3">
                      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Your attempt
                      </p>
                      <p className="whitespace-pre-wrap text-sm">{attempt.trim()}</p>
                    </div>
                    {!solutionRevealed && (
                      <Button size="sm" onClick={() => revealSolution(false)}>
                        <Eye aria-hidden /> Compare with the suggested fix
                      </Button>
                    )}
                  </>
                )}

                {solutionRevealed && !attemptSubmitted && (
                  <p className="text-sm text-muted-foreground">
                    No problem — the suggested fix is below. The progressive hints can help
                    you reconnect the reasoning next time.
                  </p>
                )}
              </section>
            )}

            {solutionVisible && (
              <>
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

                {current.code_example && (
                  <Question icon={Code} question="What might the fix look like?">
                    <p className="mb-2 text-xs text-muted-foreground">
                      Illustrative example only — generic teaching code, not your actual file.
                    </p>
                    <CodeBlock code={current.code_example} label="Illustrative example" />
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
              </>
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
                  <Lightbulb className="h-4 w-4 text-amber-600" aria-hidden />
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
                    <Lightbulb className="h-3.5 w-3.5 text-amber-600" aria-hidden />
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
