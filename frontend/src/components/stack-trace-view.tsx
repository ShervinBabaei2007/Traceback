import { FileCode2 } from 'lucide-react'
import type { Frame } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CodeBlock } from './ui/code-block'

interface StackTraceViewProps {
  rawLog: string
  frames: Frame[]
  affectedFiles?: string[]
}

/** Stack trace viewer: parsed frames list + syntax-highlighted raw log. */
export function StackTraceView({ rawLog, frames, affectedFiles = [] }: StackTraceViewProps) {
  return (
    <div className="space-y-5">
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
                  'flex items-start gap-3 border-b px-4 py-3 font-mono text-xs last:border-b-0',
                  i === 0 && 'bg-destructive/5',
                )}
              >
                <span className="w-5 shrink-0 select-none text-right leading-5 text-muted-foreground">
                  {i}
                </span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 leading-5">
                    {frame.file ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-foreground">
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="break-all">{frame.file}</span>
                        {frame.line != null && (
                          <span className="shrink-0 text-muted-foreground">:{frame.line}</span>
                        )}
                        {frame.column != null && (
                          <span className="shrink-0 text-muted-foreground">:{frame.column}</span>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">native / unknown</span>
                    )}
                    {frame.function && (
                      <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] leading-4 text-muted-foreground">
                        {frame.function}
                      </span>
                    )}
                  </div>
                  {frame.raw && (
                    <p
                      className="whitespace-pre-wrap break-all pl-5 leading-5 text-muted-foreground"
                      title={frame.raw}
                    >
                      {frame.raw}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {frames.length > 12 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Showing the first 12 of {frames.length} frames.
            </p>
          )}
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
                className="break-all rounded bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground"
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
        <CodeBlock code={rawLog} language="text" className="[&_pre]:max-h-80 [&_pre]:overflow-y-auto [&_pre]:whitespace-pre-wrap" />
      </div>
    </div>
  )
}
