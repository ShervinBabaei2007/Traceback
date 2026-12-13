import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AnalyzePage } from './analyze'

/**
 * Tests for the analyze page's user-visible behaviour: input validation,
 * the submit → API → navigate flow, server errors, and file-upload guards.
 * fetch is stubbed; no backend is contacted.
 */

const SAMPLE_LOG = [
  'Traceback (most recent call last):',
  '  File "app/api.py", line 42, in handler',
  "    value = int(raw)",
  "ValueError: invalid literal for int() with base 10: 'abc'",
].join('\n')

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname}</div>
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/analyze']}>
        <Routes>
          <Route path="/analyze" element={<AnalyzePage />} />
          <Route path="/groups/:fingerprint" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return {
    ...result,
    textarea: screen.getByLabelText('Log text input'),
    analyzeButton: screen.getByRole('button', { name: /^Analyze$/ }),
    fileInput: result.container.querySelector<HTMLInputElement>('input[type="file"]')!,
  }
}

function stubFetch(impl: (url: string, init?: RequestInit) => { ok: boolean; status: number; json: () => Promise<unknown> }) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString()
    return impl(url, init)
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

describe('AnalyzePage', () => {
  it('disables Analyze until there is text, and shows the character budget', () => {
    renderPage()
    expect(screen.getByText('0 / 500,000 characters')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Analyze$/ })).toBeDisabled()
  })

  it('submits the pasted log and navigates to the group page', async () => {
    const user = userEvent.setup()
    const mock = stubFetch(() => ({
      ok: true,
      status: 201,
      json: async () => ({ event: { id: 1, fingerprint: 'fp-abc123' }, duplicate_of_existing: false }),
    }))
    const { textarea, analyzeButton } = renderPage()

    await user.clear(textarea)
    await user.paste(SAMPLE_LOG)
    await user.click(analyzeButton)

    // The trimmed log is POSTed to the events endpoint.
    expect(mock).toHaveBeenCalledTimes(1)
    const [url, init] = mock.mock.calls[0]
    expect(url).toBe('/api/events')
    expect(JSON.parse(String(init?.body))).toMatchObject({ text: SAMPLE_LOG, source_code: null })

    // Success navigates to the duplicate-aware group page.
    expect(await screen.findByTestId('location')).toHaveTextContent('/groups/fp-abc123')
  })

  it('shows the backend error message when the request fails', async () => {
    const user = userEvent.setup()
    stubFetch(() => ({
      ok: false,
      status: 500,
      json: async () => ({ detail: 'Something went wrong on the server.' }),
    }))
    const { textarea, analyzeButton } = renderPage()

    await user.clear(textarea)
    await user.paste(SAMPLE_LOG)
    await user.click(analyzeButton)

    expect(await screen.findByText('Something went wrong on the server.')).toBeInTheDocument()
  })

  it('keeps the optional source-code field collapsed until requested', async () => {
    const user = userEvent.setup()
    renderPage()

    const toggle = screen.getByRole('button', { name: /Add the source code that caused this/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText(/Source code that caused the error/i)).toBeNull()

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText(/Source code that caused the error/i)).toBeInTheDocument()
  })

  it('rejects files larger than 5 MB before reading them', () => {
    const { fileInput } = renderPage()
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.log', { type: 'text/plain' })
    fireEvent.change(fileInput, { target: { files: [big] } })
    expect(screen.getByText('File too large (max 5 MB).')).toBeInTheDocument()
  })

  it('rejects an empty file with a helpful message', async () => {
    const { fileInput } = renderPage()
    const empty = new File([''], 'empty.log', { type: 'text/plain' })
    fireEvent.change(fileInput, { target: { files: [empty] } })

    expect(await screen.findByText('File is empty or could not be read as text.')).toBeInTheDocument()
  })
})
