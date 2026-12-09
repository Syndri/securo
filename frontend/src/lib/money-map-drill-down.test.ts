import { describe, expect, it } from 'vitest'

import { moneyMapDrillDownFilter } from '@/lib/money-map-drill-down'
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
