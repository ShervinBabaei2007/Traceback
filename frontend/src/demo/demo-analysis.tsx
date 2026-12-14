import { useState } from 'react'
import {
  BookOpen,
  Check,
  CheckCircle2,
  Code,
  Compass,
  Eye,
  GraduationCap,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CodeBlock } from '@/components/ui/code-block'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BulletList, NumberedList, Question } from '@/components/analysis-parts'
import type { DemoBaselineAnalysis } from './data.generated'

/**
 * Static rendering of a pre-generated baseline analysis.
 *
 * Mirrors the six-question layout of the live AnalysisPanel but reads purely
 * from build-time data — no API calls, no jobs, no AI. The header states this
 * explicitly so the demo never implies live inference.
 *
 * Includes the same optional guided flow as the live app: the suggested fix
 * stays hidden until the student submits an attempt or explicitly skips.
 * In the demo there is no backend, so attempts are never recorded anywhere —
 * the note under the toggle says so plainly.
 */
export function DemoAnalysis({ analysis }: { analysis: DemoBaselineAnalysis }) {
  // Optional guided flow, local to this page only. Off by default; the demo
  // has no backend, so no progress is recorded — state just lives in React.
  const [guided, setGuided] = useState(false)
  const [attempt, setAttempt] = useState('')
  const [attemptSubmitted, setAttemptSubmitted] = useState(false)
  const [solutionRevealed, setSolutionRevealed] = useState(false)

  const toggleGuided = () => {
    // Fresh guided session: drop any previous attempt/reveal state.
    setAttempt('')
    setAttemptSubmitted(false)
    setSolutionRevealed(false)
    setGuided((g) => !g)
  }

  const submitAttempt = () => {
    if (!attempt.trim()) return
    setAttemptSubmitted(true)
  }

  const revealSolution = () => setSolutionRevealed(true)

  // In guided mode the suggested fix (and the concept/prevention content that
  // goes with it) stays hidden until the student submits an attempt or skips.
  const solutionVisible = !guided || solutionRevealed

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 space-y-0 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="h-4 w-4 text-primary" aria-hidden />
          Analysis
          <Badge variant="neutral" className="ml-1">
            Baseline
          </Badge>
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={guided ? 'default' : 'outline'}
            aria-pressed={guided}
            onClick={toggleGuided}
            title="Guided mode: try a fix yourself before seeing the suggested correction"
          >
            <GraduationCap aria-hidden /> Guided
          </Button>
          <Badge variant="outline" className="w-fit border-amber-500/40 text-amber-700 dark:text-amber-400">
            Demo data — pre-generated, not live AI
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm leading-relaxed">{analysis.summary}</p>

        {analysis.what_happened && (
          <Question icon={Compass} question="What happened?">
            <p>{analysis.what_happened}</p>
          </Question>
        )}

        {analysis.where_it_happens && (
          <Question icon={MapPin} question="Where does it happen?">
            <p>{analysis.where_it_happens}</p>
          </Question>
        )}

        {analysis.why.length > 0 && (
          <Question icon={ShieldAlert} question="Why did it happen?">
            <BulletList items={analysis.why} />
            <p className="mt-2 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
              These are likely causes based on the error message — educated guesses, not confirmed
              facts.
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
                  Read the log and the questions above, then try forming your own fix before
                  looking at the suggested correction. Describe what you would change and why — a
                  rough guess is enough.
                </p>
                <Label htmlFor="demo-guided-attempt" className="mb-1.5 block text-xs font-medium">
                  Your attempted solution
                </Label>
                <Textarea
                  id="demo-guided-attempt"
                  value={attempt}
                  onChange={(e) => setAttempt(e.target.value)}
                  rows={4}
                  placeholder="e.g. I think the divisor can be zero here, so I would check it before dividing…"
                  aria-describedby="demo-guided-attempt-help"
                />
                <p id="demo-guided-attempt-help" className="mt-1.5 text-xs text-muted-foreground">
                  Demo note: this attempt never leaves the page — the public demo has no backend,
                  so nothing is recorded or sent anywhere.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" onClick={submitAttempt} disabled={!attempt.trim()}>
                    <Check aria-hidden /> I&apos;ve tried a fix
                  </Button>
                  <Button size="sm" variant="ghost" onClick={revealSolution}>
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
                  <Button size="sm" onClick={revealSolution}>
                    <Eye aria-hidden /> Compare with the suggested fix
                  </Button>
                )}
              </>
            )}

            {solutionRevealed && !attemptSubmitted && (
              <p className="text-sm text-muted-foreground">
                No problem — the suggested fix is below. The guided exercise below walks you
                through progressive hints if you want to reconnect the reasoning.
              </p>
            )}
          </section>
        )}

        {solutionVisible && (
          <>
            {analysis.how_to_fix.length > 0 && (
              <Question icon={Wrench} question="How do I fix it?">
                <NumberedList items={analysis.how_to_fix} />
                <p className="mt-2 text-xs text-muted-foreground">
                  Suggestions for review only — Traceback never runs AI-generated commands.
                </p>
              </Question>
            )}

            {analysis.code_example && (
              <Question icon={Code} question="What might the fix look like?">
                <p className="mb-2 text-xs text-muted-foreground">
                  Illustrative example only — generic teaching code, not your actual file.
                </p>
                <CodeBlock code={analysis.code_example} label="Illustrative example" />
              </Question>
            )}

            {analysis.concept_to_learn && (
              <Question icon={BookOpen} question="What concept should I learn?">
                <p>{analysis.concept_to_learn}</p>
              </Question>
            )}

            {analysis.how_to_prevent.length > 0 && (
              <Question icon={ShieldCheck} question="How can I prevent it next time?">
                <BulletList items={analysis.how_to_prevent} />
              </Question>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}