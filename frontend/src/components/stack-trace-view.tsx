import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism'
import { FileCode2 } from 'lucide-react'
import { useTheme } from './theme-provider'
import type { Frame } from '@/lib/types'
import { cn } from '@/lib/utils'

interface StackTraceViewProps {
  rawLog: string
  frames: Frame[]
  affectedFiles?: string[]
}

/** Stack trace viewer: parsed frames list + syntax-highlighted raw log. */
export function StackTraceView({ rawLog, frames, affectedFiles = [] }: StackTraceViewProps) {
  const { theme } = useTheme()

  return (
    <div className="space-y-4">
      {frames.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Stack frames
          </h4>
          <ol className="overflow-hidden rounded-md border">
            {frames.slice(0, 12).map((frame, i) => (
              <li
                key={i}
                className={cn(
                  'flex items-start gap-3 border-b px-3 py-2 font-mono text-xs last:border-b-0',
                  i === 0 && 'bg-destructive/5',
                )}
              >
                <span className="w-6 shrink-0 pt-0.5 text-right text-muted-foreground">{i}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {frame.file ? (
                      <span className="inline-flex items-center gap-1 text-foreground">
                        <FileCode2 className="h-3 w-3 text-muted-foreground" aria-hidden />
                        {frame.file}
                        {frame.line != null && (
                          <span className="text-muted-foreground">:{frame.line}</span>
                        )}
                        {frame.column != null && (
                          <span className="text-muted-foreground">:{frame.column}</span>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">native / unknown</span>
                    )}
                    {frame.function && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {frame.function}
                      </span>
                    )}
                  </div>
                  {frame.raw && (
                    <p className="mt-0.5 truncate text-muted-foreground" title={frame.raw}>
                      {frame.raw}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {affectedFiles.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Affected files
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {affectedFiles.map((f) => (
              <code
                key={f}
                className="rounded bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground"
              >
                {f}
              </code>
            ))}
          </div>
        </div>
      )}

      <div>
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Raw log
        </h4>
        <div className="overflow-hidden rounded-md border text-xs">
          <SyntaxHighlighter
            language="text"
            style={theme === 'dark' ? oneDark : oneLight}
            customStyle={{
              margin: 0,
              borderRadius: 0,
              maxHeight: 320,
              background: 'transparent',
              fontSize: '12px',
              lineHeight: 1.6,
            }}
            wrapLongLines
          >
            {rawLog}
          </SyntaxHighlighter>
        </div>
      </div>
    </div>
  )
}
