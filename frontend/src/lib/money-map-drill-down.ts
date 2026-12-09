import type { DrillDownFilter } from '@/components/transaction-drill-down'
import { monthLabel } from '@/lib/month-utils'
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
  options: { includeForecasts: boolean; accountIds?: string[]; periodLabel?: string },
): DrillDownFilter {
  const investments = selection.group === 'investments'
  const realizedOnly = investments || !options.includeForecasts
  return {
    title: options.periodLabel ? `${selection.label} · ${options.periodLabel}` : selection.label,
    ...(selection.uncategorized
      ? { uncategorized: true, sharedAsUncategorized: !options.accountIds }
      : { category_ids: selection.categoryIds }),
    type: selection.group === 'income' ? 'credit' : 'debit',
    account_ids: options.accountIds,
    from: window.from,
    to: realizedOnly ? window.to : monthEnd(window.to),
    realizedOnly,
    projectionsEveryMonth: !realizedOnly || undefined,
    investments: investments || undefined,
    // Unscoped, the map counts only the user's own part of a split expense.
    ownShare: !options.accountIds?.length,
    ownShareCredits: !options.accountIds?.length,
  }
}

/**
 * The period a Money Map list covers, for its title: the month when it is
 * one ("December 2026"), otherwise its first and last days.
 */
export function moneyMapPeriodLabel(
  window: { from: string; to: string },
  includeForecasts: boolean,
  locale: string,
): string {
  const to = includeForecasts ? monthEnd(window.to) : window.to
  if (window.from.slice(0, 7) === to.slice(0, 7)) {
    const label = monthLabel(window.from.slice(0, 7), locale)
    return label.charAt(0).toUpperCase() + label.slice(1)
  }
  const day = (iso: string) => new Date(`${iso}T00:00:00`)
  const format = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' })
  return format.formatRange(day(window.from), day(to))
}
