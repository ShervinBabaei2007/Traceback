import { useEffect, useRef, useState } from 'react'
import { createHighlighterCore, type HighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import python from '@shikijs/langs/python'
import javascript from '@shikijs/langs/javascript'
import typescript from '@shikijs/langs/typescript'
import json from '@shikijs/langs/json'
import bash from '@shikijs/langs/bash'
import vitesseLight from '@shikijs/themes/vitesse-light'
import vitesseDark from '@shikijs/themes/vitesse-dark'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

let highlighterPromise: Promise<HighlighterCore> | null = null

/**
 * Lazily create one shared Shiki highlighter.
 *
 * Uses shiki/core plus individually imported languages and themes so the
 * bundle only carries the grammars we actually render (python, js/ts, json,
 * bash) instead of the full ~200-language bundle.
 */
function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighterCore({
      engine: createJavaScriptRegexEngine(),
      langs: [python, javascript, typescript, json, bash],
      themes: [vitesseLight, vitesseDark],
    }).catch((err) => {
      // Reset so a later render can retry instead of caching the failure.
      highlighterPromise = null
      throw err
    })
  }
  return highlighterPromise
}

interface CodeBlockProps {
  code: string
  language?: string
  label?: string
  className?: string
}

/**
 * Syntax-highlighted read-only code block with a copy button.
 * Falls back to plain <pre> text while Shiki loads or if highlighting fails.
 */
export function CodeBlock({ code, language = 'text', label, className }: CodeBlockProps) {
  const [html, setHtml] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    getHighlighter()
      .then((hl) => {
        if (cancelled) return
        // Unknown languages (e.g. raw "text" logs) fall back to plain <pre>.
        if (!hl.getLoadedLanguages().includes(language)) {
          setHtml(null)
          return
        }
        try {
          const out = hl.codeToHtml(code, {
            lang: language,
            themes: { light: 'vitesse-light', dark: 'vitesse-dark' },
          })
          setHtml(out)
        } catch {
          setHtml(null) // plain-text fallback
        }
      })
      .catch(() => {
        if (!cancelled) setHtml(null)
      })
    return () => {
      cancelled = true
    }
  }, [code, language])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Could not copy to clipboard')
    }
  }

  return (
    <div className={cn('group relative overflow-hidden rounded-md border', className)}>
      {label && (
        <div className="flex items-center justify-between border-b bg-muted/50 px-3 py-1.5">
          <span className="text-sm font-medium text-muted-foreground">{label}</span>
          <button
            onClick={copy}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={copied ? 'Copied' : 'Copy code'}
          >
            {copied ? (
              <Check className="h-3 w-3 text-emerald-600" aria-hidden />
            ) : (
              <Copy className="h-3 w-3" aria-hidden />
            )}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
      {html ? (
        <div
          ref={containerRef}
          className="shiki-wrapper overflow-x-auto text-sm [&_pre]:p-4 [&_pre]:leading-relaxed"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <pre className="overflow-x-auto bg-muted/40 p-4 font-mono text-sm leading-relaxed">
          <code>{code}</code>
        </pre>
      )}
      {!label && (
        <button
          onClick={copy}
          className="absolute right-2 top-2 rounded bg-background/80 p-1.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100"
          aria-label={copied ? 'Copied' : 'Copy code'}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden />
          )}
        </button>
      )}
    </div>
  )
}
