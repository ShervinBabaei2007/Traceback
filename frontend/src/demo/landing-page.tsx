import {
  ArrowRight,
  BookOpen,
  Bug,
  Fingerprint,
  Github,
  GraduationCap,
  Lightbulb,
  MonitorSmartphone,
  Puzzle,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { EXTENSION_URL, INSTALL_URL, REPO_URL } from './demo-links'

const features = [
  {
    icon: Sparkles,
    title: 'Plain-English explanations',
    text: 'Every error is explained through six beginner questions: what happened, where, why, how to fix it, what to learn, and how to prevent it.',
  },
  {
    icon: Lightbulb,
    title: 'Progressive hints',
    text: 'Stuck? Reveal hints one at a time instead of getting the answer immediately — debugging is a skill, and hints build it.',
  },
  {
    icon: Fingerprint,
    title: 'Duplicate detection',
    text: 'Deterministic fingerprinting groups the same error across runs, machines, and shifted line numbers, so you fix each problem once.',
  },
  {
    icon: ShieldCheck,
    title: 'Local AI, private by design',
    text: 'AI analysis runs against a local server (PolyStrata, Ollama, LM Studio). Your code and logs never leave your machine.',
  },
  {
    icon: Puzzle,
    title: 'VS Code extension',
    text: 'Select an error in the editor or the Problems panel and analyze it without leaving VS Code — with safe navigation to the failing line.',
  },
  {
    icon: GraduationCap,
    title: 'Learning built in',
    text: 'Glossary, concept lessons, worked examples with before/after code, and practice exercises turn every error into a lesson.',
  },
]

const steps = [
  {
    icon: Terminal,
    title: '1. Show Traceback the error',
    text: 'Paste a stack trace, upload a log file, or select code in VS Code. Python tracebacks, JavaScript/TypeScript stacks, and Node.js errors are supported.',
  },
  {
    icon: Fingerprint,
    title: '2. Traceback parses and groups it',
    text: 'The error is parsed into frames, categorized, and fingerprinted. Identical errors across your history are grouped automatically.',
  },
  {
    icon: Sparkles,
    title: '3. Get a lesson, not just a message',
    text: 'Read a plain-English explanation, work through hints, compare before/after code, and learn the concept behind the error.',
  },
]

export function LandingPage() {
  return (
    <div className="space-y-16">
      {/* Hero */}
      <section className="pt-8 text-center sm:pt-14" aria-labelledby="hero-heading">
        <Badge variant="secondary" className="mb-4">
          Open source · MIT · Local-first
        </Badge>
        <h1
          id="hero-heading"
          className="mx-auto max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl"
        >
          Stop guessing what error messages mean.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">
          Traceback turns stack traces into plain-English explanations, progressive hints, and
          concrete fix plans — built for beginner CS students, with a local AI that keeps your
          code private.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link to="/demo" className={cn(buttonVariants({ size: 'lg' }))}>
            Try the interactive demo
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          <a
            href={REPO_URL}
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}
          >
            <Github className="h-4 w-4" aria-hidden />
            View on GitHub
          </a>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          The demo below is static: pre-generated analyses from the real pipeline. No install, no
          AI server, no data collection.
        </p>
      </section>

      {/* Features */}
      <section aria-labelledby="features-heading">
        <h2 id="features-heading" className="text-2xl font-semibold tracking-tight">
          What makes Traceback different
        </h2>
        <p className="mt-1 text-muted-foreground">
          A debugging assistant that teaches instead of just translating.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <Card key={f.title}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <f.icon className="h-4 w-4 text-primary" aria-hidden />
                  {f.title}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription className="text-sm leading-relaxed">{f.text}</CardDescription>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section aria-labelledby="how-heading">
        <h2 id="how-heading" className="text-2xl font-semibold tracking-tight">
          How it works
        </h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {steps.map((s) => (
            <Card key={s.title}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <s.icon className="h-4 w-4 text-primary" aria-hidden />
                  {s.title}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription className="text-sm leading-relaxed">{s.text}</CardDescription>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Privacy */}
      <section aria-labelledby="privacy-heading">
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-5 w-5 text-primary" aria-hidden />
              <span id="privacy-heading">Your errors stay yours</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm leading-relaxed text-foreground/90">
            <p>
              Traceback is local-first by design. Parsing, fingerprinting, and categorization run
              entirely on your machine. AI analysis is opt-in and talks only to a local inference
              server you control — PolyStrata, Ollama, LM Studio, or any OpenAI-compatible
              endpoint.
            </p>
            <p>
              If the AI server is offline, Traceback falls back to a deterministic baseline
              analysis built from its curated knowledge base — so it always explains something
              useful, and never phones home.
            </p>
            <p className="text-muted-foreground">
              This public demo is fully static: sample analyses were generated at build time by
              the real pipeline (no AI server involved), and the page makes no network requests.
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Get started */}
      <section aria-labelledby="getstarted-heading">
        <h2 id="getstarted-heading" className="text-2xl font-semibold tracking-tight">
          Get started
        </h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MonitorSmartphone className="h-4 w-4 text-primary" aria-hidden />
                Try the demo
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <CardDescription className="text-sm leading-relaxed">
                Explore worked Python and JavaScript examples, guided exercises, and the
                fingerprinting demo — right here, no install required.
              </CardDescription>
              <Link to="/demo" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
                Open the interactive demo
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BookOpen className="h-4 w-4 text-primary" aria-hidden />
                Install Traceback
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <CardDescription className="text-sm leading-relaxed">
                One-command setup for the web app, or run backend and frontend separately. Works
                on Linux, macOS, and Windows.
              </CardDescription>
              <a
                href={INSTALL_URL}
                rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
              >
                Installation guide
              </a>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Puzzle className="h-4 w-4 text-primary" aria-hidden />
                VS Code extension
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <CardDescription className="text-sm leading-relaxed">
                Analyze selections and Problems-panel errors from the sidebar, with safe
                file/line navigation. Install the packaged VSIX locally.
              </CardDescription>
              <a
                href={EXTENSION_URL}
                rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
              >
                <Bug className="h-3.5 w-3.5" aria-hidden />
                Extension source & instructions
              </a>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  )
}
