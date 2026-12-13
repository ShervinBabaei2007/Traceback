import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DemoExercise } from './demo-exercise'
import { DEMO_EXAMPLES } from './data.generated'

/**
 * The guided exercise is the demo's core learning loop: predict → reveal →
 * progressive hints → compare with the fix. These tests walk that loop using
 * a real example from the generated demo data (no mocks of the content).
 */
const example = DEMO_EXAMPLES[0]
const hintCount = example.hints.length

describe('DemoExercise', () => {
  it('starts hidden: nothing is revealed before the learner predicts', () => {
    render(<DemoExercise example={example} />)

    expect(screen.getByRole('button', { name: /Reveal the explanation/i })).toBeInTheDocument()
    expect(screen.queryByText(example.exercise.what_happened)).toBeNull()
    expect(screen.getByText(new RegExp(`Hints \\(0/${hintCount}\\)`))).toBeInTheDocument()
    // The fix comparison is present but collapsed behind its own button.
    expect(screen.getByRole('button', { name: /Show before \/ after code/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Fix steps/i })).toBeNull()
  })

  it('reveals the explanation on demand', async () => {
    const user = userEvent.setup()
    render(<DemoExercise example={example} />)

    await user.click(screen.getByRole('button', { name: /Reveal the explanation/i }))

    expect(screen.getByText(example.exercise.what_happened)).toBeInTheDocument()
    expect(screen.getByText(example.exercise.where)).toBeInTheDocument()
    expect(screen.getByText(example.exercise.why)).toBeInTheDocument()
  })

  it('reveals hints one at a time, never all at once', async () => {
    const user = userEvent.setup()
    render(<DemoExercise example={example} />)

    // First click offers the first hint.
    await user.click(screen.getByRole('button', { name: /Need a hint\?/i }))
    expect(screen.getByText(new RegExp(`Hints \\(1/${hintCount}\\)`))).toBeInTheDocument()
    expect(screen.getByText(example.hints[0])).toBeInTheDocument()
    // Later hints are still hidden.
    if (hintCount > 1) {
      expect(screen.queryByText(example.hints[1])).toBeNull()
    }

    // Each further click reveals exactly one more hint.
    for (let i = 1; i < hintCount; i++) {
      await user.click(screen.getByRole('button', { name: /Show next hint/i }))
      expect(screen.getByText(example.hints[i])).toBeInTheDocument()
    }

    // All hints revealed → the button is replaced by a closing prompt.
    expect(screen.queryByRole('button', { name: /Show next hint/i })).toBeNull()
    expect(screen.getByText(/That's all the hints/i)).toBeInTheDocument()
  })

  it('shows the before/after fix, steps, concept and prevention on demand', async () => {
    const user = userEvent.setup()
    render(<DemoExercise example={example} />)

    await user.click(screen.getByRole('button', { name: /Show before \/ after code/i }))

    expect(screen.getByText('Before — broken')).toBeInTheDocument()
    expect(screen.getByText('After — fixed')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Fix steps/i })).toBeInTheDocument()
    expect(screen.getByText(example.exercise.concept.replace(/-/g, ' '))).toBeInTheDocument()
    expect(screen.getByText(example.exercise.prevention)).toBeInTheDocument()
  })

  it('reset returns the exercise to its initial hidden state', async () => {
    const user = userEvent.setup()
    render(<DemoExercise example={example} />)

    await user.click(screen.getByRole('button', { name: /Reveal the explanation/i }))
    await user.click(screen.getByRole('button', { name: /Need a hint\?/i }))
    await user.click(screen.getByRole('button', { name: /Show before \/ after code/i }))
    await user.click(screen.getByRole('button', { name: /Reset exercise/i }))

    expect(screen.getByRole('button', { name: /Reveal the explanation/i })).toBeInTheDocument()
    expect(screen.queryByText(example.exercise.what_happened)).toBeNull()
    expect(screen.getByText(new RegExp(`Hints \\(0/${hintCount}\\)`))).toBeInTheDocument()
  })
})
