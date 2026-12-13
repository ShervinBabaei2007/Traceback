import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, CircleDashed, Loader2, RefreshCw, Sparkles, ShieldAlert, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import type { Analysis } from '@/lib/types'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Badge } from './ui/badge'
import { Skeleton } from './ui/skeleton'

interface AnalysisPanelProps {
  fingerprint: string
  analysis: Analysis | null
}

/**
 * AI analysis panel. Triggers an async analysis job and polls for the result.
 * The model's output is displayed as text only — never executed.
 */
export function AnalysisPanel({ fingerprint, analysis }: AnalysisPanelProps) {
  const queryClient = useQueryClient()
  const [jobId, setJobId] = useState<number | null>(null)

  const mutation = useMutation({
    mutationFn: () => api.analyzeGroup(fingerprint),
    onSuccess: (data) => setJobId(data.job_id),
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
    }
  }, [job?.status, queryClient])

  const current: Analysis | null =
    job?.status === 'done' && job.result ? job.result : analysis

  const isRunning =
    mutation.isPending ||
    (job && (job.status === 'pending' || job.status === 'running'))

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="h-4 w-4 text-primary" aria-hidden />
          AI Analysis
          {current?.source === 'ai' && (
            <Badge variant="info" className="ml-1">
              {current.model ?? 'Qwen4'}
            </Badge>
          )}
          {current?.source === 'baseline' && (
            <Badge variant="neutral" className="ml-1">
              Baseline
            </Badge>
          )}
        </CardTitle>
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
              {current ? 'Re-analyze' : 'Analyze with AI'}
            </>
          )}
        </Button>
      </CardHeader>
      <CardContent>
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
              Running local Qwen4 inference… this can take up to a minute.
            </p>
          </div>
        )}

        {job?.status === 'failed' && (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <XCircle className="h-4 w-4" aria-hidden />
            {job.error ?? 'Analysis failed.'}
          </p>
        )}

        {current && !isRunning && (
          <div className="space-y-4 text-sm">
            <p className="leading-relaxed text-foreground/90">{current.summary}</p>

            {current.root_causes.length > 0 && (
              <section>
                <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden /> Potential root causes
                </h4>
                <ul className="space-y-1">
                  {current.root_causes.map((cause, i) => (
                    <li key={i} className="flex gap-2 leading-relaxed">
                      <CircleDashed className="mt-1 h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
                      <span>{cause}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {current.evidence.length > 0 && (
              <section>
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Supporting evidence
                </h4>
                <ul className="space-y-1">
                  {current.evidence.map((e, i) => (
                    <li key={i} className="flex gap-2 leading-relaxed text-muted-foreground">
                      <span aria-hidden>•</span>
                      <span>{e}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {current.recommendations.length > 0 && (
              <section>
                <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Recommendations
                </h4>
                <ol className="space-y-1">
                  {current.recommendations.map((rec, i) => (
                    <li key={i} className="flex gap-2 leading-relaxed">
                      <span className="font-mono text-xs text-muted-foreground">{i + 1}.</span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ol>
                <p className="mt-3 rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  Recommendations are suggestions for review only. Traceback never executes
                  AI-generated commands automatically.
                </p>
              </section>
            )}
          </div>
        )}

        {!current && !isRunning && !mutation.isError && (
          <p className="text-sm text-muted-foreground">
            No analysis yet. Run local AI inference to get root causes and debugging
            recommendations — or rely on the deterministic baseline if the AI server is offline.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
