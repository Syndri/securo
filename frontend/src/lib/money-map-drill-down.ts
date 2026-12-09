import type { DrillDownFilter } from '@/components/transaction-drill-down'
import type { MoneyMapSelection } from '@/components/reports/CashflowSankey'

/** Last day of the month an ISO date falls in. */
function monthEnd(iso: string): string {
  const [y, m] = iso.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${iso.slice(0, 7)}-${String(last).padStart(2, '0')}`
}

/**
 * What a Money Map node adds up, as a transaction list filter. The map reads
 * the income and expenses report: posted rows by type within the window and,
 * for the preset periods, the rest of the last month's projections. Custom
 * ranges count actuals only, so their list does too.
 */
export function moneyMapDrillDownFilter(
  selection: MoneyMapSelection,
  window: { from: string; to: string },
  options: { includeForecasts: boolean; accountIds?: string[] },
): DrillDownFilter {
  const investments = selection.group === 'investments'
  const realizedOnly = investments || !options.includeForecasts
  return {
    title: selection.label,
    ...(selection.uncategorized
      ? { uncategorized: true, sharedAsUncategorized: !options.accountIds }
      : { category_ids: selection.categoryIds }),
    type: selection.group === 'income' ? 'credit' : 'debit',
    account_ids: options.accountIds,
    from: window.from,
    to: realizedOnly ? window.to : monthEnd(window.to),
    realizedOnly,
    investments: investments || undefined,
    // Unscoped, the map counts only the user's own part of a split expense.
    ownShare: !options.accountIds?.length,
    ownShareCredits: !options.accountIds?.length,
  }
}
