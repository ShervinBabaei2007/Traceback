import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

describe('DemoAnalysis guided mode', () => {
  const user = userEvent.setup()

  it('offers a guided toggle that is off by default with solutions visible', () => {
    render(<DemoAnalysis analysis={example.baseline_analysis} />)

    const toggle = screen.getByRole('button', { name: /guided/i })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    // Off by default: the suggested fix is visible immediately, like before.
    expect(screen.getByText(/How do I fix it\?/i)).toBeInTheDocument()
  })

  it('hides the suggested fix after enabling guided mode', async () => {
    render(<DemoAnalysis analysis={example.baseline_analysis} />)

    await user.click(screen.getByRole('button', { name: /guided/i }))

    expect(screen.getByText(/Guided debugging/i)).toBeInTheDocument()
    expect(screen.queryByText(/How do I fix it\?/i)).toBeNull()
    expect(screen.queryByText(/What concept should I learn\?/i)).toBeNull()
    // The explanation questions stay visible.
    expect(screen.getByText(/What happened\?/i)).toBeInTheDocument()
    expect(screen.getByText(/Why did it happen\?/i)).toBeInTheDocument()
  })

  it('reveals the fix after an attempt is submitted and compared', async () => {
    render(<DemoAnalysis analysis={example.baseline_analysis} />)
    await user.click(screen.getByRole('button', { name: /guided/i }))

    const attemptBox = screen.getByLabelText(/Your attempted solution/i)
    await user.type(attemptBox, 'I would check the divisor before dividing')

    const submit = screen.getByRole('button', { name: /I.ve tried a fix/i })
    expect(submit).toBeEnabled()
    await user.click(submit)

    // The attempt is echoed back; the fix stays hidden until compare.
    expect(screen.getByText(/I would check the divisor before dividing/i)).toBeInTheDocument()
    expect(screen.queryByText(/How do I fix it\?/i)).toBeNull()

    await user.click(screen.getByRole('button', { name: /Compare with the suggested fix/i }))
    expect(screen.getByText(/How do I fix it\?/i)).toBeInTheDocument()
  })

  it('lets a stuck student skip straight to the fix', async () => {
    render(<DemoAnalysis analysis={example.baseline_analysis} />)
    await user.click(screen.getByRole('button', { name: /guided/i }))

    await user.click(screen.getByRole('button', { name: /Stuck\? Just show me the fix/i }))

    expect(screen.getByText(/How do I fix it\?/i)).toBeInTheDocument()
    expect(screen.getByText(/No problem — the suggested fix is below/i)).toBeInTheDocument()
  })

  it('says the demo attempt never leaves the page', async () => {
    render(<DemoAnalysis analysis={example.baseline_analysis} />)
    await user.click(screen.getByRole('button', { name: /guided/i }))

    expect(
      screen.getByText(/this attempt never leaves the page/i)
    ).toBeInTheDocument()
  })
})
