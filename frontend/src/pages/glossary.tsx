import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, Search } from 'lucide-react'
import { api } from '@/lib/api'
import { Input } from '@/components/ui/input'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Skeleton } from '@/components/ui/skeleton'

export function GlossaryPage() {
  const [query, setQuery] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['glossary'],
    queryFn: api.glossary,
    staleTime: Infinity,
  })

  const terms = useMemo(() => {
    const all = data?.terms ?? []
    const q = query.trim().toLowerCase()
    if (!q) return all
    return all.filter(
      (t) =>
        t.term.toLowerCase().includes(q) || t.definition.toLowerCase().includes(q),
    )
  }, [data, query])

  const viewed = useRef<Set<string>>(new Set())

  const markViewed = (term: string) => {
    if (viewed.current.has(term)) return
    viewed.current.add(term)
    api.recordProgress('glossary_viewed', { term }).catch(() => {})
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <BookOpen className="h-6 w-6 text-primary" aria-hidden />
          Glossary
        </h1>
        <p className="text-sm text-muted-foreground">
          Debugging vocabulary in plain language. Search or browse — terms you open are
          counted toward your learning progress.
        </p>
      </div>

      <div className="relative">
        <Search
          className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search terms and definitions…"
          className="pl-9"
          aria-label="Search glossary"
        />
      </div>

      {isLoading ? (
        <div className="space-y-2" role="status" aria-label="Loading glossary">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : terms.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No terms match “{query}”. Try a different word.
        </p>
      ) : (
        <Accordion type="multiple" className="rounded-lg border px-4">
          {terms.map((term) => (
            <AccordionItem
              key={term.term}
              value={term.term}
              className="border-b last:border-b-0"
            >
              <AccordionTrigger
                onClick={() => markViewed(term.term)}
                className="capitalize hover:no-underline"
              >
                {term.term}
              </AccordionTrigger>
              <AccordionContent className="leading-relaxed text-muted-foreground">
                {term.definition}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  )
}
