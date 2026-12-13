import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { DemoAnalysis } from './demo-analysis'
import { DEMO_EXAMPLES } from './data.generated'

/**
 * The demo analysis mirrors the live panel's layout. These tests use a real
 * generated example (no mocked content) and focus on the illustrative
 * code-example section: it must be present, clearly labelled as generic
 * teaching material, and never implied to be the user's own file.
 */
const example = DEMO_EXAMPLES[0]

describe('DemoAnalysis', () => {
  it('renders the six questions from generated demo data', () => {
    render(<DemoAnalysis analysis={example.baseline_analysis} />)

    expect(screen.getByText(/What happened\?/i)).toBeInTheDocument()
    expect(screen.getByText(/Where does it happen\?/i)).toBeInTheDocument()
    expect(screen.getByText(/Why did it happen\?/i)).toBeInTheDocument()
    expect(screen.getByText(/How do I fix it\?/i)).toBeInTheDocument()
    expect(screen.getByText(/What concept should I learn\?/i)).toBeInTheDocument()
    expect(screen.getByText(/How can I prevent it next time\?/i)).toBeInTheDocument()
  })

  it('shows the illustrative code example with an explicit disclaimer', () => {
    render(<DemoAnalysis analysis={example.baseline_analysis} />)

    expect(example.baseline_analysis.code_example).toBeTruthy()
    expect(screen.getByText(/What might the fix look like\?/i)).toBeInTheDocument()
    expect(
      screen.getByText(/Illustrative example only — generic teaching code, not your actual file/i)
    ).toBeInTheDocument()
    // The snippet itself is rendered (plain <pre> fallback in tests).
    expect(screen.getByText(/guard the operation, not the symptom/i)).toBeInTheDocument()
  })
})
