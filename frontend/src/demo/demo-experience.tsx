import { useState } from 'react'
import { ArrowRight, FileWarning, Github, Puzzle, ScanSearch } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CodeBlock } from '@/components/ui/code-block'
import { CategoryBadge, SeverityBadge } from '@/components/badges'
import { cn } from '@/lib/utils'
import type { ErrorEvent } from '@/lib/types'
import { DEMO_EXAMPLES, DEMO_NOTE, type DemoExample } from './data.generated'
import { DemoAnalysis } from './demo-analysis'
import { DemoExercise } from './demo-exercise'
import { DemoFingerprint } from './demo-fingerprint'
import { EXTENSION_URL, INSTALL_URL, REPO_URL } from './demo-links'

const languageLabels: Record<string, string> = {
  python: 'Python',
  javascript: 'JavaScript',
}

/**
 * The interactive demo: pick a worked example, read the raw log, inspect what
 * the parser produced, study the pre-generated analysis, and practice with
 * progressive hints and before/after code. All data is static and labeled as
 * demo content; no backend or AI server is involved.
 */
export function DemoExperience() {
  const [selectedId, setSelectedId] = useState(DEMO_EXAMPLES[0].id)
  const selected = DEMO_EXAMPLES.find((e) => e.id === selectedId) ?? DEMO_EXAMPLES[0]

  const languages = [...new Set(DEMO_EXAMPLES.map((e) => e.language))]

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Interactive demo</h1>
        <p className="mt-1 max-w-3xl text-muted-foreground">{DEMO_NOTE}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        {/* Example picker */}
        <aside aria-label="Example errors">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Examples
          </h2>
          <div className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {languages.map((lang) => (
              <div key={lang} className="contents lg:block">
                <p className="hidden px-1 pb-1 pt-3 text-xs font-semibold text-muted-foreground first:pt-0 lg:block">
                  {languageLabels[lang] ?? lang}
                </p>
                {DEMO_EXAMPLES.filter((e) => e.language === lang).map((example) => (
                  <button
                    key={example.id}
                    type="button"
                    onClick={() => setSelectedId(example.id)}
                    aria-pressed={example.id === selected.id}
                    className={cn(
                      'shrink-0 rounded-lg border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:w-full',
                      example.id === selected.id
                        ? 'border-primary bg-primary/5 font-medium'
                        : 'hover:bg-accent',
                    )}
                  >
                    <span className="block leading-snug">{example.title}</span>
                    <span className="mt-1 block">
                      <CategoryBadge category={example.category} />
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </aside>

        {/* Selected example detail */}
        <div className="min-w-0 space-y-6">
          <DemoExampleDetail example={selected} />
        </div>
      </div>

      <DemoFingerprint />

      {/* CTA */}
      <Card className="border-primary/30 bg-primary/5">
        <CardHeader>
          <CardTitle className="text-base">Run this on your own errors</CardTitle>
          <CardDescription>
            The demo shows pre-generated samples. The real Traceback app parses your logs live,
            groups duplicates across your history, and explains errors with your choice of local
            AI — all on your machine.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <a href={INSTALL_URL} rel="noopener noreferrer" className={cn(buttonVariants({ size: 'sm' }))}>
            Installation guide
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </a>
          <a
            href={EXTENSION_URL}
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
          >
            <Puzzle className="h-3.5 w-3.5" aria-hidden />
            VS Code extension
          </a>
          <a
            href={REPO_URL}
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
          >
            <Github className="h-3.5 w-3.5" aria-hidden />
            GitHub
          </a>
        </CardContent>
      </Card>
    </div>
  )
}

function DemoExampleDetail({ example }: { example: DemoExample }) {
  return (
    <>
      {/* Raw log */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileWarning className="h-4 w-4 text-primary" aria-hidden />
            The error log
          </CardTitle>
          <CardDescription>
            This is what a user would paste into Traceback (or select in VS Code).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CodeBlock code={example.log.trimEnd()} language={example.language} />
        </CardContent>
      </Card>

      {/* Parsed structure */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ScanSearch className="h-4 w-4 text-primary" aria-hidden />
            What Traceback sees
          </CardTitle>
          <CardDescription>
            Parsing, categorization, and fingerprinting run deterministically — no AI involved.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Exception type">
              <code className="font-mono text-sm">{example.exception_type ?? '—'}</code>
            </Field>
            <Field label="Severity">
              {/* Demo severity values match the app's ErrorEvent severity union. */}
              <SeverityBadge severity={example.severity as ErrorEvent['severity']} />
            </Field>
            <Field label="Category">
              <CategoryBadge category={example.category} />
            </Field>
            <Field label="Fingerprint">
              <code className="font-mono text-sm">{example.fingerprint}</code>
            </Field>
          </div>
          {example.message && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Message
              </p>
              <p className="rounded-md bg-muted/40 px-3 py-2 font-mono text-sm">{example.message.trim()}</p>
            </div>
          )}
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Stack frames ({example.frames.length})
            </p>
            <ol className="space-y-1.5">
              {example.frames.map((frame, i) => (
                <li key={i} className="rounded-md border px-3 py-2 text-sm">
                  <span className="font-mono text-xs text-muted-foreground">#{i} </span>
                  <span className="font-mono text-xs">
                    {frame.file ?? '?'}
                    {frame.function ? ` in ${frame.function}` : ''}
                    {frame.line != null ? `:${frame.line}` : ''}
                  </span>
                  {frame.raw.trim() && (
                    <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                      {frame.raw.trim()}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </CardContent>
      </Card>

      {/* Pre-generated analysis (keyed per example so the guided session resets) */}
      <DemoAnalysis key={example.id} analysis={example.baseline_analysis} />

      {/* Guided exercise (remounts per example so progress resets) */}
      <DemoExercise key={example.id} example={example} />
    </>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="flex items-center">{children}</div>
    </div>
  )
}
