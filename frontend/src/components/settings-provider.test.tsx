import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SettingsProvider, useSettings } from './settings-provider'

/**
 * Tests for the settings provider: defaults applied to the document,
 * persistence to localStorage, legacy theme migration, and resilience
 * against corrupted stored settings.
 */

function SettingsProbe() {
  const settings = useSettings()
  return (
    <div>
      <span data-testid="resolved-theme">{settings.resolvedTheme}</span>
      <span data-testid="text-size">{settings.textSize}</span>
      <button onClick={() => settings.setTextSize('small')}>Set small</button>
      <button onClick={() => settings.setTheme('dark')}>Set dark</button>
      <button onClick={() => settings.setReduceMotion(true)}>Reduce motion</button>
      <button onClick={() => settings.reset()}>Reset</button>
    </div>
  )
}

function renderProbe() {
  return render(
    <SettingsProvider>
      <SettingsProbe />
    </SettingsProvider>,
  )
}

describe('SettingsProvider', () => {
  it('applies sensible defaults to the document on first load', () => {
    renderProbe()
    const root = document.documentElement
    // Defaults: large text (18px), comfortable density, no reduce-motion.
    expect(root.style.fontSize).toBe('18px')
    expect(root.dataset.density).toBe('comfortable')
    expect(root.classList.contains('reduce-motion')).toBe(false)
    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('light')
  })

  it('persists changes to localStorage and updates the document', async () => {
    const user = userEvent.setup()
    renderProbe()

    await user.click(screen.getByRole('button', { name: 'Set small' }))

    expect(document.documentElement.style.fontSize).toBe('15px')
    expect(screen.getByTestId('text-size')).toHaveTextContent('small')
    const stored = JSON.parse(localStorage.getItem('traceback-settings') ?? '{}')
    expect(stored.textSize).toBe('small')
  })

  it('toggles the dark class when the theme is set to dark', async () => {
    const user = userEvent.setup()
    renderProbe()

    await user.click(screen.getByRole('button', { name: 'Set dark' }))

    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('dark')
  })

  it('toggles the reduce-motion class', async () => {
    const user = userEvent.setup()
    renderProbe()

    await user.click(screen.getByRole('button', { name: 'Reduce motion' }))

    expect(document.documentElement.classList.contains('reduce-motion')).toBe(true)
  })

  it('migrates a legacy theme-only setting when the new key has no theme', () => {
    localStorage.setItem('traceback-settings', JSON.stringify({ textSize: 'medium' }))
    localStorage.setItem('traceback-theme', 'dark')
    renderProbe()

    // The legacy 'traceback-theme' key is honoured for the theme field only.
    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('dark')
    expect(screen.getByTestId('text-size')).toHaveTextContent('medium')
  })

  it('falls back to defaults when stored settings are corrupted', () => {
    localStorage.setItem('traceback-settings', '{not valid json')
    renderProbe()

    expect(screen.getByTestId('text-size')).toHaveTextContent('large')
    expect(document.documentElement.style.fontSize).toBe('18px')
  })

  it('reset() restores defaults and rewrites storage', async () => {
    const user = userEvent.setup()
    renderProbe()

    await user.click(screen.getByRole('button', { name: 'Set dark' }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))

    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('light')
    const stored = JSON.parse(localStorage.getItem('traceback-settings') ?? '{}')
    expect(stored).toMatchObject({ theme: 'system', textSize: 'large' })
  })
})
