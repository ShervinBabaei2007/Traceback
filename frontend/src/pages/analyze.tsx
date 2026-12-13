import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight, ClipboardPaste, FileUp, Loader2, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

const MAX_CHARS = 500_000

export function AnalyzePage() {
  const [text, setText] = useState('')
  const [sourceCode, setSourceCode] = useState('')
  const [showSource, setShowSource] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: async ({
      text: t,
      filename,
      source,
    }: {
      text: string
      filename?: string
      source?: string
    }) => {
      if (filename) {
        const file = new File([t], filename, { type: 'text/plain' })
        return api.uploadEvent(file)
      }
      return api.createEvent(t, undefined, source)
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['stats'] })
      navigate(`/groups/${data.event.fingerprint}`)
    },
  })

  const submitPaste = () => {
    const trimmed = text.trim()
    if (!trimmed) return
    mutation.mutate({ text: trimmed, source: sourceCode.trim() || undefined })
  }

  const handleFile = (file: File) => {
    setFileError(null)
    if (file.size > 5 * 1024 * 1024) {
      setFileError('File too large (max 5 MB).')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const content = String(reader.result ?? '')
      if (!content.trim()) {
        setFileError('File is empty or could not be read as text.')
        return
      }
      mutation.mutate({ text: content, filename: file.name })
    }
    reader.onerror = () => setFileError('File is empty or could not be read as text.')
    reader.readAsText(file)
  }

  const overLimit = text.length > MAX_CHARS

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Analyze errors</h1>
        <p className="text-sm text-muted-foreground">
          Paste a stack trace or upload a log file. Parsing, fingerprinting, and categorization
          happen locally; AI analysis is opt-in on the group page.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardPaste className="h-4 w-4" aria-hidden /> Paste log text
          </CardTitle>
          <CardDescription>
            Supports Python tracebacks, JavaScript/TypeScript stack traces, and Node.js errors.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'Traceback (most recent call last):\n  File "app/api.py", line 42, in handler\n    ...\nValueError: invalid literal for int() with base 10: \'abc\''}
            className="min-h-[220px] resize-y font-mono text-xs"
            aria-label="Log text input"
            disabled={mutation.isPending}
          />
          <div>
            <button
              type="button"
              onClick={() => setShowSource((s) => !s)}
              className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1 py-0.5"
              aria-expanded={showSource}
            >
              {showSource ? (
                <ChevronDown className="h-4 w-4" aria-hidden />
              ) : (
                <ChevronRight className="h-4 w-4" aria-hidden />
              )}
              Add the source code that caused this (optional)
            </button>
            {showSource && (
              <div className="mt-2 space-y-1.5">
                <Textarea
                  value={sourceCode}
                  onChange={(e) => setSourceCode(e.target.value)}
                  placeholder={'# Paste the relevant function or file here\n...'}
                  className="min-h-[140px] resize-y font-mono text-xs"
                  aria-label="Source code that caused the error (optional)"
                  disabled={mutation.isPending}
                />
                <p className="text-xs text-muted-foreground">
                  With your code attached, the AI can point at the exact problem instead of
                  guessing from the log alone. Source code is stored locally and only shared
                  with the AI model when you run an analysis.
                </p>
              </div>
            )}
          </div>
          <div className="flex items-center justify-between">
            <span
              className={cn(
                'text-xs',
                overLimit ? 'font-medium text-destructive' : 'text-muted-foreground',
              )}
            >
              {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} characters
              {overLimit && ' — too long, trim your input'}
            </span>
            <Button onClick={submitPaste} disabled={!text.trim() || overLimit || mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Analyze
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          const file = e.dataTransfer.files?.[0]
          if (file) handleFile(file)
        }}
        className={cn('cursor-pointer transition-colors', dragOver && 'border-primary bg-primary/5')}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click()
        }}
        aria-label="Upload log file"
      >
        <CardContent className="flex flex-col items-center gap-2 pt-6 text-center">
          <FileUp className="h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium">Drop a log file here, or click to browse</p>
          <p className="text-xs text-muted-foreground">.log, .txt — up to 5 MB</p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".log,.txt,text/plain"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) handleFile(file)
              e.target.value = ''
            }}
          />
        </CardContent>
      </Card>

      {(mutation.isError || fileError) && (
        <Card className="border-destructive/40">
          <CardContent className="flex items-center gap-2 pt-6 text-sm text-destructive">
            <XCircle className="h-4 w-4 shrink-0" aria-hidden />
            {fileError ?? mutation.error?.message}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
