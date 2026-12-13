import {
  BookOpen,
  Code,
  Compass,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { CodeBlock } from '@/components/ui/code-block'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BulletList, NumberedList, Question } from '@/components/analysis-parts'
import type { DemoBaselineAnalysis } from './data.generated'

/**
 * Static rendering of a pre-generated baseline analysis.
 *
 * Mirrors the six-question layout of the live AnalysisPanel but reads purely
 * from build-time data — no API calls, no jobs, no AI. The header states this
 * explicitly so the demo never implies live inference.
 */
export function DemoAnalysis({ analysis }: { analysis: DemoBaselineAnalysis }) {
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
        <Badge variant="outline" className="w-fit border-amber-500/40 text-amber-700 dark:text-amber-400">
          Demo data — pre-generated, not live AI
        </Badge>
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
      </CardContent>
    </Card>
  )
}
