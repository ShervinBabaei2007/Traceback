import { REPO_URL } from './demo-links'

/**
 * Persistent honesty banner: the public demo shows pre-generated sample
 * analyses, never live AI inference. Kept visible on every demo page.
 */
export function DemoBanner() {
  return (
    <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs leading-relaxed text-amber-800 dark:text-amber-300">
      <strong className="font-semibold">Public demo.</strong> Analyses below are pre-generated
      samples from the real Traceback pipeline (deterministic baseline — no AI server, no live
      inference). Nothing you do here is sent anywhere.{' '}
      <a
        href={REPO_URL}
        className="font-medium underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-100"
      >
        Run Traceback locally
      </a>
    </div>
  )
}
