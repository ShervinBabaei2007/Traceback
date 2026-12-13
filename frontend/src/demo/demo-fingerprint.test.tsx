import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { DemoFingerprint } from './demo-fingerprint'
import { DEMO_FINGERPRINT_DEMO } from './data.generated'

/**
 * Two layers of checks:
 * 1. Data integrity of the build-time fingerprint demo — the two "same
 *    error" logs must really share a fingerprint and the different error
 *    must really differ (these values came from the real fingerprinter).
 * 2. The component renders the match / no-match story correctly.
 */
describe('DEMO_FINGERPRINT_DEMO data', () => {
  it('groups two different-environment logs under one fingerprint', () => {
    const [a, b] = DEMO_FINGERPRINT_DEMO.same_group
    expect(a.fingerprint).toBeTruthy()
    expect(a.fingerprint).toBe(b.fingerprint)
  })

  it('gives a genuinely different error a different fingerprint', () => {
    const [a] = DEMO_FINGERPRINT_DEMO.same_group
    expect(DEMO_FINGERPRINT_DEMO.different.fingerprint).not.toBe(a.fingerprint)
  })
})

describe('DemoFingerprint', () => {
  it('shows the matching fingerprints with match badges', () => {
    const [a] = DEMO_FINGERPRINT_DEMO.same_group
    render(<DemoFingerprint />)

    const fingerprints = screen.getAllByText(a.fingerprint)
    expect(fingerprints).toHaveLength(2) // both machines show the same value
    expect(screen.getAllByText('match')).toHaveLength(2)
  })

  it('marks the different error as no match', () => {
    render(<DemoFingerprint />)
    expect(screen.getByText(DEMO_FINGERPRINT_DEMO.different.fingerprint)).toBeInTheDocument()
    expect(screen.getAllByText('no match')).toHaveLength(1)
  })

  it('explains that the fingerprints are real, not hand-written', () => {
    render(<DemoFingerprint />)
    expect(screen.getByText(/real fingerprinter/i)).toBeInTheDocument()
  })
})
