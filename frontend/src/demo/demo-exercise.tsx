import { useState } from 'react'
import { BookOpen, Eye, Lightbulb, RotateCcw, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CodeBlock } from '@/components/ui/code-block'
import { NumberedList } from '@/components/analysis-parts'
import type { DemoExample } from './data.generated'

/**
 * Guided debugging exercise for one demo example.
 *
 * Flow: predict what happened -> reveal the explanation -> work through
 * progressive hints -> compare before/after code and the fix steps.
 * State is local; the parent remounts this component per example (key prop),
 * so no progress leaks between examples.
 */
export function DemoExercise({ example }: { example: DemoExample }) {
  const [explanationShown, setExplanationShown] = useState(false)
  const [hintsShown, setHintsShown] = useState(0)
  const [fixShown, setFixShown] = useState(false)

  const hints = example.hints
  const exercise = example.exercise

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Wrench className="h-4 w-4 text-primary" aria-hidden />
          Practice: debug this error yourself
        </CardTitle>
        <CardDescription>
          Read the log above and form your own hypothesis first. Only then reveal the
          explanation, hints, and the fix — that is how debugging skills actually grow.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Step 1: prediction + explanation */}
        <section aria-label="Step 1: prediction and explanation" className="rounded-lg border p-4">
          <h4 className="text-sm font-semibold">1. What do you think happened?</h4>
          <p className="mt-1 text-sm text-muted-foreground">
            Before revealing anything: which line is broken, and what is the program doing wrong?
          </p>
          {!explanationShown ? (
            <Button size="sm" variant="outline" className="mt-3" onClick={() => setExplanationShown(true)}>
              <Eye className="h-3.5 w-3.5" aria-hidden />
              Reveal the explanation
            </Button>
          ) : (
            <div className="mt-3 space-y-2 text-sm leading-relaxed">
              <p>
                <span className="font-semibold">What happened: </span>
                {exercise.what_happened}
              </p>
              <p>
                <span className="font-semibold">Where: </span>
                {exercise.where}
              </p>
              <p>
                <span className="font-semibold">Why: </span>
                {exercise.why}
              </p>
            </div>
          )}
        </section>

        {/* Step 2: progressive hints */}
        <section
          aria-label="Step 2: progressive hints"
          className="rounded-lg border border-dashed p-4"
        >
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <Lightbulb className="h-4 w-4 text-amber-600" aria-hidden />
            2. Hints ({hintsShown}/{hints.length})
          </h4>
          {hintsShown > 0 && (
            <ol className="mt-3 space-y-1.5">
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
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {hintsShown < hints.length ? (
              <Button size="sm" variant="outline" onClick={() => setHintsShown((n) => n + 1)}>
                <Lightbulb className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                {hintsShown === 0 ? 'Need a hint?' : 'Show next hint'}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                That&apos;s all the hints — try the fix below, then close the loop in your head:
                could you have found this from the log alone?
              </p>
            )}
          </div>
        </section>

        {/* Step 3: before/after fix */}
        <section aria-label="Step 3: the fix" className="rounded-lg border p-4">
          <h4 className="text-sm font-semibold">3. Compare with the fix</h4>
          {!fixShown ? (
            <Button size="sm" variant="outline" className="mt-3" onClick={() => setFixShown(true)}>
              <Wrench className="h-3.5 w-3.5" aria-hidden />
              Show before / after code
            </Button>
          ) : (
            <div className="mt-3 space-y-4">
              <div className="grid gap-3 lg:grid-cols-2">
                <CodeBlock code={exercise.before_code} language={example.language} label="Before — broken" />
                <CodeBlock code={exercise.after_code} language={example.language} label="After — fixed" />
              </div>
              <div>
                <h5 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Fix steps
                </h5>
                <NumberedList items={exercise.fix_steps} />
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <h5 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden />
                  Concept to learn
                </h5>
                <p className="text-sm capitalize leading-relaxed">
                  {exercise.concept.replace(/-/g, ' ')}
                </p>
              </div>
              <div>
                <h5 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Prevention
                </h5>
                <p className="text-sm leading-relaxed">{exercise.prevention}</p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setExplanationShown(false)
                  setHintsShown(0)
                  setFixShown(false)
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                Reset exercise (try again from scratch)
              </Button>
            </div>
          )}
        </section>
      </CardContent>
    </Card>
  )
}
