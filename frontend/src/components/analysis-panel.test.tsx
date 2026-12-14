import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AnalysisPanel } from './analysis-panel'
import type { Analysis } from '@/lib/types'

/**
 * Tests for the optional guided learning flow: the suggested fix stays hidden
 * until the student submits an attempt or skips, hints still work one at a
 * time, and every guided interaction is recorded as progress.
 */

const { recordProgressMock } = vi.hoisted(() => ({
  recordProgressMock: vi.fn(
    (_kind: string, _detail?: Record<string, unknown>) => Promise.resolve(),
  ),
}))

vi.mock('@/lib/api', () => ({
  api: {
    recordProgress: recordProgressMock,
    analyzeGroup: vi.fn(),
    getJob: vi.fn(),
  },
}))

const ANALYSIS: Analysis = {
  what_happened: 'The program tried to divide by zero.',
  where_it_happens: 'calculator.py, line 12, in divide',
  why: ['The divisor was zero when divide() was called.'],
  how_to_fix: ['Check the divisor before dividing.', 'Raise a clear error for zero.'],
  code_example: 'if divisor == 0:\n    raise ValueError("divisor must not be zero")',
  concept_to_learn: 'Input validation before arithmetic.',
  how_to_prevent: ['Add a unit test for the zero case.'],
  hints: ['Look at what value the divisor has at runtime.', 'What should happen when it is zero?'],
  source: 'baseline',
}

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <AnalysisPanel fingerprint="fp-1" analysis={ANALYSIS} />
    </QueryClientProvider>,
  )
}

async function enableGuided() {
  await userEvent.click(screen.getByRole('button', { name: /guided/i }))
}

describe('AnalysisPanel guided mode', () => {
  beforeEach(() => {
    recordProgressMock.mockClear()
  })

  it('shows the suggested fix by default (guided off)', () => {
    renderPanel()
    expect(screen.getByText('How do I fix it?')).toBeTruthy()
    expect(screen.getByText('What might the fix look like?')).toBeTruthy()
    expect(screen.queryByLabelText('Guided debugging')).toBeNull()
  })

  it('hides the solution sections and records guided_started when toggled on', async () => {
    renderPanel()
    await enableGuided()

    expect(screen.queryByText('How do I fix it?')).toBeNull()
    expect(screen.queryByText('What might the fix look like?')).toBeNull()
    expect(screen.queryByText('What concept should I learn?')).toBeNull()
    expect(screen.queryByText('How can I prevent it next time?')).toBeNull()
    // Facts stay visible — only the correction is gated.
    expect(screen.getByText('What happened?')).toBeTruthy()

    expect(recordProgressMock).toHaveBeenCalledWith(
      'guided_started',
      expect.objectContaining({ fingerprint: 'fp-1' }),
    )
  })

  it('reveals the solution only after an explicit compare click', async () => {
    renderPanel()
    await enableGuided()

    const attempt = screen.getByLabelText('Your attempted solution')
    await userEvent.type(attempt, 'Check the divisor before dividing.')

    // Submit button is enabled only once something is typed.
    const submit = screen.getByRole('button', { name: /i've tried a fix/i })
    expect(submit.hasAttribute('disabled')).toBe(false)
    await userEvent.click(submit)

    expect(screen.getByText('Your attempt')).toBeTruthy()
    expect(recordProgressMock).toHaveBeenCalledWith(
      'guided_attempt_submitted',
      expect.objectContaining({
        attempt: 'Check the divisor before dividing.',
        chars: 34,
      }),
    )

    // Still hidden until the student explicitly compares.
    expect(screen.queryByText('How do I fix it?')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /compare with the suggested fix/i }))
    expect(screen.getByText('How do I fix it?')).toBeTruthy()
    expect(
      recordProgressMock.mock.calls.some(
        ([kind]) => kind === 'guided_solution_revealed',
      ),
    ).toBe(true)
  })

  it('keeps submit disabled while the attempt is empty', async () => {
    renderPanel()
    await enableGuided()
    expect(
      screen.getByRole('button', { name: /i've tried a fix/i }).hasAttribute('disabled'),
    ).toBe(true)
  })

  it('skip reveals the fix immediately and records guided_skipped', async () => {
    renderPanel()
    await enableGuided()
    await userEvent.click(screen.getByRole('button', { name: /just show me the fix/i }))

    expect(screen.getByText('How do I fix it?')).toBeTruthy()
    expect(recordProgressMock.mock.calls.some(([kind]) => kind === 'guided_skipped')).toBe(true)
    expect(recordProgressMock.mock.calls.some(([kind]) => kind === 'guided_solution_revealed')).toBe(
      false,
    )
  })

  it('hints still reveal one at a time inside guided mode', async () => {
    renderPanel()
    await enableGuided()

    await userEvent.click(screen.getByRole('button', { name: /need a hint/i }))
    expect(
      screen.getByText('Look at what value the divisor has at runtime.'),
    ).toBeTruthy()
    expect(screen.queryByText('What should happen when it is zero?')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /show next hint/i }))
    expect(screen.getByText('What should happen when it is zero?')).toBeTruthy()
    expect(
      recordProgressMock.mock.calls.filter(([kind]) => kind === 'hint_revealed').length,
    ).toBe(2)
  })

  it('turning guided off restores the solution sections', async () => {
    renderPanel()
    await enableGuided()
    await enableGuided() // toggle back off

    expect(screen.getByText('How do I fix it?')).toBeTruthy()
    expect(screen.queryByLabelText('Guided debugging')).toBeNull()
  })
})
