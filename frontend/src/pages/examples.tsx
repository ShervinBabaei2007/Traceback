import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Code2, Lightbulb, Loader2, Terminal } from 'lucide-react'
import { api } from '@/lib/api'
import type { ExampleError } from '@/lib/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { CodeBlock } from '@/components/ui/code-block'
import { CategoryBadge } from '@/components/badges'

/**
 * Built-in example errors for practice.
 *
 * Flow per example: read the log -> predict -> reveal hints one at a time ->
 * compare with the worked explanation. Completing the exercise (all hints
 * revealed + marked done) records learning progress.
 */
export function ExamplesPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['examples'],
    queryFn: api.examples,
    staleTime: Infinity,
  })

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
          <Code2 className="h-6 w-6 text-primary" aria-hidden />
          Practice examples
        </h1>
        <p className="text-base text-muted-foreground">
          Realistic errors to learn from. Read the log, guess what happened, then check your
          reasoning against the worked explanation. Hints are revealed one at a time.
        </p>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2" role="status" aria-label="Loading examples">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-36 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {(data?.examples ?? []).map((ex) => (
            <Card
              key={ex.id}
              className="cursor-pointer transition-colors hover:border-primary/50 hover:bg-accent/40"
              onClick={() => setSelectedId(ex.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setSelectedId(ex.id)
                }
              }}
              aria-label={`Open example: ${ex.title}`}
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={ex.language === 'python' ? 'info' : 'warning'}>
                    {ex.language === 'python' ? 'Python' : 'JavaScript'}
                  </Badge>
                  <CategoryBadge category={ex.category} />
                </div>
                <CardTitle className="text-base leading-snug">{ex.title}</CardTitle>
                <CardDescription>Click to practice this error</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}

      {/* key resets the exercise state whenever a different example opens */}
      <ExampleDialog key={selectedId ?? 'none'} exampleId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  )
}

function ExampleDialog({
  exampleId,
  onClose,
}: {
  exampleId: string | null
  onClose: () => void
}) {
  const { data: example, isLoading } = useQuery({
    queryKey: ['example', exampleId],
    queryFn: () => api.example(exampleId!),
    enabled: exampleId !== null,
    staleTime: Infinity,
  })

  const [hintsShown, setHintsShown] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [completed, setCompleted] = useState(false)
  const recorded = useRef(false)

  const revealHint = () => {
    setHintsShown((n) => n + 1)
    if (exampleId) {
      api.recordProgress('hint_revealed', { example_id: exampleId }).catch(() => {})
    }
  }

  const revealExplanation = () => {
    setRevealed(true)
    if (exampleId) {
      api.recordProgress('exercise_completed', { example_id: exampleId }).catch(() => {})
    }
  }

  const markCompleted = () => {
    setCompleted(true)
    if (exampleId && !recorded.current) {
      recorded.current = true
      api.recordProgress('example_completed', { example_id: exampleId }).catch(() => {})
    }
  }

  return (
    <Dialog open={exampleId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        {isLoading || !example ? (
          <div className="space-y-3 py-4" role="status" aria-label="Loading example">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-4 w-1/2" />
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Loading example…
            </p>
          </div>
        ) : (
          <ExampleBody
            key={example.id}
            example={example}
            hintsShown={hintsShown}
            revealed={revealed}
            completed={completed}
            onRevealHint={revealHint}
            onRevealExplanation={revealExplanation}
            onMarkCompleted={markCompleted}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function ExampleBody({
  example,
  hintsShown,
  revealed,
  completed,
  onRevealHint,
  onRevealExplanation,
  onMarkCompleted,
}: {
  example: ExampleError
  hintsShown: number
  revealed: boolean
  completed: boolean
  onRevealHint: () => void
  onRevealExplanation: () => void
  onMarkCompleted: () => void
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-8">{example.title}</DialogTitle>
        <DialogDescription>
          <span className="flex items-center gap-2 pt-1">
            <Badge variant={example.language === 'python' ? 'info' : 'warning'}>
              {example.language === 'python' ? 'Python' : 'JavaScript'}
            </Badge>
            <CategoryBadge category={example.category} />
          </span>
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <section>
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Terminal className="h-4 w-4 text-primary" aria-hidden />
            The error
          </h4>
          <CodeBlock code={example.log} language={example.language === 'python' ? 'python' : 'javascript'} />
          <p className="mt-2 text-xs text-muted-foreground">
            Before reading on: what do you think went wrong? Scroll the log — the last line
            usually tells you.
          </p>
        </section>

        <section className="rounded-lg border border-dashed p-4">
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Lightbulb className="h-4 w-4 text-amber-600" aria-hidden />
            Hints ({hintsShown}/{example.hints.length})
          </h4>
          {hintsShown > 0 && (
            <ol className="mb-3 space-y-1.5">
              {example.hints.slice(0, hintsShown).map((hint, i) => (
                <li key={i} className="flex gap-2 text-sm leading-relaxed">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500/15 font-mono text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    {i + 1}
                  </span>
                  <span>{hint}</span>
                </li>
              ))}
            </ol>
          )}
          {hintsShown < example.hints.length && (
            <Button size="sm" variant="outline" onClick={onRevealHint}>
              <Lightbulb className="h-3.5 w-3.5 text-amber-600" aria-hidden />
              {hintsShown === 0 ? 'Give me a hint' : 'Next hint'}
            </Button>
          )}
        </section>

        {!revealed ? (
          <Button className="w-full" onClick={onRevealExplanation}>
            I&apos;ve tried — show the explanation
          </Button>
        ) : (
          <>
            <section className="space-y-3">
              <div>
                <h4 className="mb-1 text-sm font-semibold">What happened?</h4>
                <p className="text-sm leading-relaxed text-foreground/90">{example.what_happened}</p>
              </div>
              <div>
                <h4 className="mb-1 text-sm font-semibold">Where?</h4>
                <p className="text-sm leading-relaxed text-foreground/90">{example.where}</p>
              </div>
              <div>
                <h4 className="mb-1 text-sm font-semibold">Why?</h4>
                <p className="text-sm leading-relaxed text-foreground/90">{example.why}</p>
              </div>
              <div>
                <h4 className="mb-1 text-sm font-semibold">How to fix it</h4>
                <ol className="space-y-1">
                  {example.fix_steps.map((step, i) => (
                    <li key={i} className="flex gap-2 text-sm leading-relaxed">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono text-[10px] font-semibold text-primary">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </section>

            <section>
              <h4 className="mb-2 text-sm font-semibold">
                Before and after{' '}
                <span className="font-normal text-muted-foreground">
                  (illustrative — not your code)
                </span>
              </h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <CodeBlock code={example.before_code} language={example.language} label="Before (buggy)" />
                <CodeBlock code={example.after_code} language={example.language} label="After (fixed)" />
              </div>
            </section>

            <section className="rounded-lg bg-muted/50 p-4">
              <h4 className="mb-1 text-sm font-semibold">
                Concept to learn:{' '}
                <span className="capitalize">{example.concept.replace(/-/g, ' ')}</span>
              </h4>
              <p className="text-sm leading-relaxed text-muted-foreground">{example.prevention}</p>
            </section>

            {completed ? (
              <p className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                Marked as completed — nice work!
              </p>
            ) : (
              <Button className="w-full" variant="outline" onClick={onMarkCompleted}>
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                Mark this example as completed
              </Button>
            )}
          </>
        )}
      </div>
    </>
  )
}
