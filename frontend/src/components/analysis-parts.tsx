import { CircleDashed } from 'lucide-react'

/**
 * Small presentational building blocks shared by the AI analysis panel and
 * the static demo analysis view. No data fetching or app-state coupling here.
 */

/** One numbered question section. */
export function Question({
  icon: Icon,
  question,
  children,
}: {
  icon: typeof CircleDashed
  question: string
  children: React.ReactNode
}) {
  return (
    <section className="rounded-lg border bg-card p-4">
      <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        {question}
      </h4>
      <div className="text-sm leading-relaxed text-foreground/90">{children}</div>
    </section>
  )
}

export function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2">
          <CircleDashed className="mt-1 h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

export function NumberedList({ items }: { items: string[] }) {
  return (
    <ol className="space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2">
          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono text-[10px] font-semibold text-primary">
            {i + 1}
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ol>
  )
}
