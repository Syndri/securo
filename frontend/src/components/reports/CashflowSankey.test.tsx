import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'

import { CashflowSankey } from '@/components/reports/CashflowSankey'
import { renderWithProviders } from '@/test/utils'
import type { ReportCompositionItem } from '@/types'

function item(group: string, key: string, label: string, value: number): ReportCompositionItem {
  return { group, key, label, value, color: '#000000' }
}

function render(composition: ReportCompositionItem[]) {
  renderWithProviders(<CashflowSankey composition={composition} currency="USD" locale="en-US" />)
}

// The chart only lays out with a measured width, which jsdom never has, so
// these tests read the accessible table the component renders from the same
// nodes.
describe('CashflowSankey investment withdrawals (#1418)', () => {
  it('draws a withdrawal as a source, so spending it is no deficit', () => {
    render([
      item('income', 'salary', 'Salary', 1000),
      item('withdrawals', 'invest', 'Investments', 500),
      item('expenses', 'rent', 'Rent', 1400),
    ])

    expect(screen.getByText('Investment withdrawals')).toBeInTheDocument()
    expect(screen.queryByText('Deficit')).not.toBeInTheDocument()
    expect(screen.getByText('Surplus')).toBeInTheDocument()
  })

  it('folds every withdrawal category into one node', () => {
    render([
      item('income', 'salary', 'Salary', 1000),
      item('withdrawals', 'stocks', 'Stocks', 200),
      item('withdrawals', 'bonds', 'Bonds', 300),
      item('expenses', 'rent', 'Rent', 900),
    ])

    expect(screen.getAllByText('Investment withdrawals')).toHaveLength(1)
    expect(screen.queryByText('Stocks')).not.toBeInTheDocument()
    expect(screen.queryByText('Bonds')).not.toBeInTheDocument()
  })

  it('still shows a deficit the withdrawals do not cover', () => {
    render([
      item('income', 'salary', 'Salary', 1000),
      item('withdrawals', 'invest', 'Investments', 100),
      item('expenses', 'rent', 'Rent', 1400),
    ])

    expect(screen.getByText('Deficit')).toBeInTheDocument()
  })

  it('charts a month with only a withdrawal', () => {
    render([item('withdrawals', 'invest', 'Investments', 100)])

    expect(screen.queryByText('No data available for this period')).not.toBeInTheDocument()
    expect(screen.getByText('Investment withdrawals')).toBeInTheDocument()
  })
})

describe('CashflowSankey accessible table (#252)', () => {
  it('clips the table with a wrapper, so it cannot widen the page on a phone', () => {
    render([
      item('income', 'salary', 'Salary', 1000),
      item('expenses', 'rent', 'Rent', 900),
    ])

    const table = screen.getByRole('table')
    // `overflow` does not clip a table box: with `sr-only` on the table itself
    // the cells kept their natural width and the Reports page measured 504px
    // on a 390px screen. The wrapper is what keeps it off the layout.
    expect(table).not.toHaveClass('sr-only')
    expect(table.parentElement).toHaveClass('sr-only')
  })
})

describe('CashflowSankey labels of small categories', () => {
  it('keeps every label beside its own node, not on the Surplus bar', () => {
    // A measured width, so the chart lays out in jsdom.
    const original = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      return DOMRect.fromRect({ width: 1400, height: 400 })
    }
    try {
      // The month from the report: a big surplus under many expenses, the
      // last two only a few pixels tall at the chart's scale.
      const { container } = renderWithProviders(
        <CashflowSankey
          composition={[
            item('income', 'salary', 'Salary & Income', 4400),
            item('income', 'medical-in', 'Medical', 93.1),
            item('expenses', 'housing', 'Housing', 800),
            item('expenses', 'medical', 'Medical', 553.1),
            item('expenses', 'subs', 'Subscriptions', 249.9),
            item('expenses', 'mobile', 'Mobile', 83),
            item('expenses', 'work', 'Work', 68),
            item('expenses', 'internet', 'Internet', 60.7),
            item('expenses', 'food', 'Food & Dining', 58.1),
            item('expenses', 'groceries', 'Groceries', 42.6),
            item('expenses', 'shopping', 'Shopping', 6.3),
          ]}
          currency="USD"
          locale="en-US"
        />,
      )

      for (const name of ['Groceries', 'Shopping', 'Food & Dining']) {
        const title = Array.from(container.querySelectorAll('rect > title'))
          .find((t) => t.textContent?.startsWith(`${name}:`))
        const rect = title!.parentElement!
        const top = Number(rect.getAttribute('y'))
        const bottom = top + Number(rect.getAttribute('height'))
        const text = rect.parentElement!.querySelector('text')!
        const labelY = Number(text.getAttribute('y'))
        // The label's first line sits within a line of its own node.
        expect(labelY).toBeGreaterThanOrEqual(top - 13)
        expect(labelY).toBeLessThanOrEqual(bottom + 13)
      }
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original
    }
  })
})
