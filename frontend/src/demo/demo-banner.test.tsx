import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { DemoBanner } from './demo-banner'
import { REPO_URL } from './demo-links'

/**
 * The demo banner is the app's honesty guarantee: every public-demo page must
 * make clear that analyses are pre-generated samples, not live AI inference,
 * and that nothing the visitor does leaves their browser.
 */
describe('DemoBanner', () => {
  it('labels the content as a public demo with pre-generated samples', () => {
    render(<DemoBanner />)
    expect(screen.getByText(/Public demo\./)).toBeInTheDocument()
    expect(screen.getByText(/pre-generated/i)).toBeInTheDocument()
  })

  it('states that nothing is sent anywhere and links to the repo', () => {
    render(<DemoBanner />)
    expect(screen.getByText(/Nothing you do here is sent anywhere/)).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /Run Traceback locally/i })
    expect(link).toHaveAttribute('href', REPO_URL)
  })
})
