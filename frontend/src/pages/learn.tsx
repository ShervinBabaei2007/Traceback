import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  BookOpen,
  Code2,
  GraduationCap,
  Layers,
  Lightbulb,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { api } from '@/lib/api'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'

export function LearnPage() {
  const progress = useQuery({ queryKey: ['progress'], queryFn: api.progress })
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: api.categories,
    staleTime: Infinity,
  })

  const p = progress.data

  return (
    <div className="space-density">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
          <GraduationCap className="h-6 w-6 text-primary" aria-hidden />
          Learn
        </h1>
        <p className="text-base text-muted-foreground">
          Practice with built-in errors, look up debugging vocabulary, and understand the
          categories Traceback detects. Your progress comes only from real interactions.
        </p>
      </div>

      {/* Quick links */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          to="/learn/glossary"
          className="group rounded-lg border bg-card p-5 transition-colors hover:border-primary/50 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BookOpen className="mb-2 h-5 w-5 text-primary" aria-hidden />
          <h2 className="font-semibold group-hover:text-primary">Glossary</h2>
          <p className="mt-1 text-base text-muted-foreground">
            Plain-language definitions of stack traces, exceptions, dependencies, and more.
          </p>
        </Link>
        <Link
          to="/learn/examples"
          className="group rounded-lg border bg-card p-5 transition-colors hover:border-primary/50 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Code2 className="mb-2 h-5 w-5 text-primary" aria-hidden />
          <h2 className="font-semibold group-hover:text-primary">Practice examples</h2>
          <p className="mt-1 text-base text-muted-foreground">
            Worked Python and JavaScript errors with progressive hints and before/after code.
          </p>
        </Link>
      </div>

      {/* Progress */}
      <section aria-label="Learning progress">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
          <Sparkles className="h-5 w-5 text-primary" aria-hidden />
          Your progress
        </h2>
        {progress.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : !p || p.total_interactions === 0 ? (
          <Card>
            <CardContent className="pt-6 text-base text-muted-foreground">
              No learning activity yet. Open a glossary term or practice an example error —
              everything you do here is counted.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Practice examples</CardDescription>
                <CardTitle className="text-2xl">
                  {p.examples_completed.length}
                  <span className="text-base font-normal text-muted-foreground">
                    {' '}/ {p.examples_total}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Progress
                  value={p.examples_total > 0 ? (p.examples_completed.length / p.examples_total) * 100 : 0}
                  aria-label={`${p.examples_completed.length} of ${p.examples_total} examples completed`}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Glossary terms explored</CardDescription>
                <CardTitle className="text-2xl">
                  {p.glossary_terms_viewed.length}
                  <span className="text-base font-normal text-muted-foreground">
                    {' '}/ {p.glossary_size}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Progress
                  value={p.glossary_size > 0 ? (p.glossary_terms_viewed.length / p.glossary_size) * 100 : 0}
                  aria-label={`${p.glossary_terms_viewed.length} of ${p.glossary_size} glossary terms viewed`}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Error categories seen</CardDescription>
                <CardTitle className="text-2xl">{Object.keys(p.categories_seen).length}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {Object.keys(p.categories_seen).length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Analyze an error to start collecting categories.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {Object.keys(p.categories_seen).map((cat) => (
                      <Badge key={cat} variant="neutral" className="capitalize">
                        {cat}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
            <Card className="sm:col-span-2 lg:col-span-3">
              <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-6 text-base text-muted-foreground">
                <span>
                  <span className="font-semibold text-foreground">{p.total_interactions}</span>{' '}
                  recorded interactions
                </span>
                {(p.counts_by_kind['hint_revealed'] ?? 0) > 0 && (
                  <span className="flex items-center gap-1">
                    <Lightbulb className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                    {p.counts_by_kind['hint_revealed']} hints revealed
                  </span>
                )}
                {(p.counts_by_kind['analyzed'] ?? 0) > 0 && (
                  <span className="flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
                    {p.counts_by_kind['analyzed']} analyses run
                  </span>
                )}
                {p.guided &&
                  (p.guided.guided_started > 0 ||
                    p.guided.guided_attempt_submitted > 0 ||
                    p.guided.guided_skipped > 0 ||
                    p.guided.guided_solution_revealed > 0) && (
                    <span className="flex items-center gap-1">
                      <GraduationCap className="h-3.5 w-3.5 text-primary" aria-hidden />
                      Guided sessions: {p.guided.guided_started} · attempts:{' '}
                      {p.guided.guided_attempt_submitted} · fixes revealed:{' '}
                      {p.guided.guided_solution_revealed + p.guided.guided_skipped}
                    </span>
                  )}
                {p.modes_used.length > 0 && (
                  <span>
                    Modes tried:{' '}
                    {p.modes_used.map((m) => (
                      <span key={m} className="capitalize">
                        {m}{' '}
                      </span>
                    ))}
                  </span>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </section>

      {/* Category lessons */}
      <section aria-label="Error category lessons">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
          <Layers className="h-5 w-5 text-primary" aria-hidden />
          Error categories explained
        </h2>
        {categories.isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <Accordion type="single" collapsible className="rounded-lg border bg-card px-4">
            {(categories.data?.categories ?? []).map((lesson) => (
              <AccordionItem key={lesson.category} value={lesson.category} className="border-b last:border-b-0">
                <AccordionTrigger className="capitalize hover:no-underline">
                  <span className="flex items-center gap-2">
                    {lesson.label}
                    {p?.categories_seen[lesson.category] ? (
                      <Badge variant="success" className="text-[10px]">
                        seen ×{p.categories_seen[lesson.category]}
                      </Badge>
                    ) : null}
                  </span>
                </AccordionTrigger>
                <AccordionContent className="space-y-4 pb-5">
                  <div>
                    <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      What this kind of error means
                    </h4>
                    <p className="text-base leading-relaxed">{lesson.what_happened}</p>
                  </div>
                  <div className="rounded-md bg-primary/5 p-3">
                    <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-primary">
                      Concept: {lesson.concept.replace(/-/g, ' ')}
                    </h4>
                    <p className="text-base leading-relaxed">{lesson.concept_text}</p>
                  </div>
                  <div>
                    <h4 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                      Prevention
                    </h4>
                    <ul className="space-y-1">
                      {lesson.prevention.map((item, i) => (
                        <li key={i} className="flex gap-2 text-base leading-relaxed">
                          <span aria-hidden>•</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {lesson.hints.length > 0 && (
                    <div>
                      <h4 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        <Lightbulb className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                        Debugging hints
                      </h4>
                      <ul className="space-y-1">
                        {lesson.hints.map((hint, i) => (
                          <li key={i} className="flex gap-2 text-base leading-relaxed text-muted-foreground">
                            <span aria-hidden>•</span>
                            <span>{hint}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        )}
      </section>
    </div>
  )
}
