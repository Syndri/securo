import { describe, expect, it } from 'vitest'

import { moneyMapDrillDownFilter, moneyMapPeriodLabel } from '@/lib/money-map-drill-down'
import type { MoneyMapSelection } from '@/components/reports/CashflowSankey'

const groceries: MoneyMapSelection = {
  id: 'ex-groceries-0', label: 'Groceries', group: 'expenses', categoryIds: ['groceries'], uncategorized: false,
}
const window = { from: '2026-12-01', to: '2026-12-09' }

describe('moneyMapDrillDownFilter', () => {
  it('lists a preset month through its end, projections included, as the map counts it', () => {
    expect(moneyMapDrillDownFilter(groceries, window, { includeForecasts: true })).toMatchObject({
      title: 'Groceries', category_ids: ['groceries'], type: 'debit',
      from: '2026-12-01', to: '2026-12-31', realizedOnly: false, ownShare: true,
    })
  })

  it('lists only actuals in a custom range', () => {
    expect(moneyMapDrillDownFilter(groceries, window, { includeForecasts: false })).toMatchObject({
      to: '2026-12-09', realizedOnly: true,
    })
  })

  it('reads income as credits and investments as posted transfer-like debits', () => {
    expect(moneyMapDrillDownFilter({ ...groceries, group: 'income' }, window, { includeForecasts: true }))
      .toMatchObject({ type: 'credit' })
    expect(moneyMapDrillDownFilter({ ...groceries, group: 'investments' }, window, { includeForecasts: true }))
      .toMatchObject({ type: 'debit', investments: true, realizedOnly: true, to: '2026-12-09' })
  })

  it('asks for uncategorized rows and counts full amounts when scoped to accounts', () => {
    const filter = moneyMapDrillDownFilter(
      { ...groceries, categoryIds: [], uncategorized: true }, window,
      { includeForecasts: true, accountIds: ['checking'] },
    )
    expect(filter).toMatchObject({ uncategorized: true, account_ids: ['checking'], ownShare: false })
    expect(filter.category_ids).toBeUndefined()
  })

  it('ends a February window on its last day', () => {
    expect(moneyMapDrillDownFilter(groceries, { from: '2028-02-01', to: '2028-02-10' }, { includeForecasts: true }).to)
      .toBe('2028-02-29')
  })
})

describe('moneyMapPeriodLabel', () => {
  it('names a single month', () => {
    expect(moneyMapPeriodLabel(window, true, 'en-US')).toBe('December 2026')
  })

  it('names the first and last days of a longer window', () => {
    // Intl puts thin spaces around the dash.
    const plain = (text: string) => text.replace(/\s/g, ' ')
    expect(plain(moneyMapPeriodLabel({ from: '2026-01-01', to: '2026-12-09' }, true, 'en-US'))).toBe('Jan 1 – Dec 31, 2026')
    expect(plain(moneyMapPeriodLabel({ from: '2026-01-01', to: '2026-12-09' }, false, 'en-US'))).toBe('Jan 1 – Dec 9, 2026')
  })
})

describe('moneyMapDrillDownFilter title and projections', () => {
  it('titles the list with its period and lists every month of projections', () => {
    expect(moneyMapDrillDownFilter(groceries, window, { includeForecasts: true, periodLabel: 'December 2026' }))
      .toMatchObject({ title: 'Groceries · December 2026', projectionsEveryMonth: true })
    expect(moneyMapDrillDownFilter(groceries, window, { includeForecasts: false }).projectionsEveryMonth).toBeUndefined()
  })
})
