import { Check, Fingerprint, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CodeBlock } from '@/components/ui/code-block'
import { DEMO_FINGERPRINT_DEMO } from './data.generated'

/**
 * Demonstrates deterministic error fingerprinting with real build-time data:
 * two logs of the same error (different machines, different line numbers)
 * produce the SAME fingerprint and would be grouped; a genuinely different
 * error produces a different one. The fingerprints here were computed by the
 * actual fingerprinter when the demo data was generated — nothing is faked.
 */
export function DemoFingerprint() {
  const { same_group: sameGroup, different } = DEMO_FINGERPRINT_DEMO
  const [a, b] = sameGroup

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Fingerprint className="h-4 w-4 text-primary" aria-hidden />
          How duplicate detection works
        </CardTitle>
        <CardDescription>
          Traceback computes a short, stable fingerprint for every error. Same error → same
          fingerprint → automatically grouped, even across different machines and line numbers.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Same error, different environments */}
        <div>
          <h4 className="mb-1 flex items-center gap-2 text-sm font-semibold">
            <Check className="h-4 w-4 text-emerald-600" aria-hidden />
            Same error on two machines → one group
          </h4>
          <p className="mb-3 text-sm text-muted-foreground">
            These two logs come from different operating systems and different line numbers —
            yet the fingerprints match, so Traceback treats them as the same problem.
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-2">
              <CodeBlock code={a.log.trimEnd()} language="python" label="Machine A (Linux)" />
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Fingerprint:</span>
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{a.fingerprint}</code>
                <Badge variant="success">match</Badge>
              </div>
            </div>
            <div className="space-y-2">
              <CodeBlock code={b.log.trimEnd()} language="python" label="Machine B (Windows)" />
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Fingerprint:</span>
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{b.fingerprint}</code>
                <Badge variant="success">match</Badge>
              </div>
            </div>
          </div>
        </div>

        {/* Different error */}
        <div>
          <h4 className="mb-1 flex items-center gap-2 text-sm font-semibold">
            <X className="h-4 w-4 text-destructive" aria-hidden />
            Different error → different group
          </h4>
          <p className="mb-3 text-sm text-muted-foreground">
            A different exception type means a different identity — even in the same file and
            function. The fingerprints must not collide.
          </p>
          <div className="space-y-2">
            <CodeBlock code={different.log.trimEnd()} language="python" label="A genuinely different error" />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Fingerprint:</span>
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                {different.fingerprint}
              </code>
              <Badge variant="destructive">no match</Badge>
            </div>
          </div>
        </div>

        {/* Normalization rules */}
        <div className="rounded-lg border border-dashed p-4">
          <h4 className="mb-2 text-sm font-semibold">What makes a fingerprint stable?</h4>
          <ul className="space-y-1.5 text-sm leading-relaxed text-foreground/90">
            <li>Line numbers inside messages are replaced with placeholders — the same error at a shifted line still matches.</li>
            <li>File paths are shortened to their basename — different deploy directories do not split groups.</li>
            <li>Hex addresses, UUIDs, and long digit runs are normalized away.</li>
            <li>The top frame contributes only file basename + function name, never the line number.</li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            The fingerprints above were computed by Traceback&apos;s real fingerprinter when this
            demo data was generated — they are not hand-written.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}
