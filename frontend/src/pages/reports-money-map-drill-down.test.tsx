import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'

import ReportsPage from '@/pages/reports'
import { renderWithProviders, t } from '@/test/utils'
import type { ReportResponse } from '@/types'

const api = vi.hoisted(() => ({
  reports: { netWorth: vi.fn(), incomeExpenses: vi.fn(), cashFlow: vi.fn(), dataRange: vi.fn(), plugin: vi.fn() },
  info: { get: vi.fn() },
  plugins: { installed: vi.fn() },
  timezones: { list: vi.fn().mockResolvedValue({ timezones: [], default: null }) },
  uiLayouts: {
    get: async () => ({ dashboard: null, reports: [{ id: 'money_map' }] }),
    save: async () => {},
    reset: async () => {},
  },
}))

vi.mock('@/lib/api', () => ({
  reports: api.reports, timezones: api.timezones, uiLayouts: api.uiLayouts, info: api.info, plugins: api.plugins,
}))
vi.mock('@/hooks/use-display-locale', () => ({ useDisplayLocale: () => 'en-US', useDateLocale: () => 'en-US' }))
vi.mock('@/contexts/auth-context', () => ({ useAuth: () => ({ user: { preferences: { currency_display: 'USD' } } }) }))
vi.mock('@/contexts/collection-filter-context', () => ({
  useCollectionFilter: () => ({ activeAccountIds: null, activeWalletIds: null }),
}))

// The list itself is covered by its own tests; here only the filter the page hands it.
vi.mock('@/components/reports/MoneyMapTransactions', () => ({
  MoneyMapTransactions: ({ filter, onClose }: { filter: unknown; onClose: () => void }) =>
    filter ? (
      <div>
        <pre data-testid="money-map-filter">{JSON.stringify(filter)}</pre>
        <button type="button" onClick={onClose}>Close list</button>
      </div>
    ) : null,
}))

function report(): ReportResponse {
  return {
    summary: { primary_value: 1000, change_amount: 0, change_percent: 0, breakdowns: [] },
    trend: [{ date: '2026-09-01', value: 1000, breakdowns: {}, change: null }],
    meta: { type: 'income_expenses', series_keys: [], currency: 'USD', interval: 'monthly' },
    composition: [
      { key: 'salary', label: 'Salary', value: 3000, color: '#000', group: 'income' },
      { key: 'groceries', label: 'Groceries', value: 400, color: '#000', group: 'expenses' },
    ],
    category_trend: [],
  }
}

const original = HTMLElement.prototype.getBoundingClientRect
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 12, 12))
  HTMLElement.prototype.getBoundingClientRect = function () {
    return DOMRect.fromRect({ width: 1200, height: 400 })
  }
  api.reports.incomeExpenses.mockResolvedValue(report())
  api.reports.dataRange.mockResolvedValue({ min_date: null, max_date: null })
  api.info.get.mockResolvedValue({ features: { plugins: false } })
  api.plugins.installed.mockResolvedValue([])
})

afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = original
  vi.useRealTimers()
})

describe('Money Map drill-down', () => {
  it('lists the clicked category for the period shown, and closes again', async () => {
    const { user } = renderWithProviders(<ReportsPage />)
    expect(await screen.findByText(t('reports.moneyMapClickHint'))).toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Show transactions for Groceries' }))

    const filter = JSON.parse(screen.getByTestId('money-map-filter').textContent!)
    expect(filter).toMatchObject({ title: expect.stringMatching(/^Groceries · Sep 1, 2025/), category_ids: ['groceries'], type: 'debit', from: expect.any(String) })
    expect(filter.to >= filter.from).toBe(true)
    expect(screen.getByRole('button', { name: 'Show transactions for Groceries' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Close list' }))
    await waitFor(() => expect(screen.queryByTestId('money-map-filter')).not.toBeInTheDocument())
  })

  it('clears the list when the period changes', async () => {
    const { user } = renderWithProviders(<ReportsPage />)
    await user.click(await screen.findByRole('button', { name: 'Show transactions for Groceries' }))
    expect(screen.getByTestId('money-map-filter')).toBeInTheDocument()

    const bar = screen.getByTestId('reports-range-bar')
    const other = within(bar).getAllByRole('button').find((b) => !b.className.includes('bg-primary'))!
    await user.click(other)
    await waitFor(() => expect(screen.queryByTestId('money-map-filter')).not.toBeInTheDocument())
  })
})
