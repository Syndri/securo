import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'

import { CashflowSankey } from '@/components/reports/CashflowSankey'
import { renderWithProviders } from '@/test/utils'
import type { ReportCompositionItem } from '@/types'

function item(group: string, key: string, label: string, value: number): ReportCompositionItem {
  return { group, key, label, value, color: '#000000' }
}

// A measured width, so the chart lays out in jsdom.
const original = HTMLElement.prototype.getBoundingClientRect
beforeEach(() => {
  HTMLElement.prototype.getBoundingClientRect = function () {
    return DOMRect.fromRect({ width: 1200, height: 400 })
  }
})
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = original
})

describe('CashflowSankey category selection', () => {
  const composition = [
    item('income', 'salary', 'Salary', 3000),
    item('expenses', 'groceries', 'Groceries', 400),
    item('expenses', 'uncategorized', 'Uncategorized', 50),
    item('investments', 'brokerage', 'Brokerage', 200),
  ]

  it('reports the clicked expense category', () => {
    const onSelect = vi.fn()
    renderWithProviders(
      <CashflowSankey composition={composition} currency="USD" locale="en-US" onSelect={onSelect} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show transactions for Groceries' }))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({
      label: 'Groceries', group: 'expenses', categoryIds: ['groceries'], uncategorized: false,
    }))
  })

  it('reports income, investment and uncategorized nodes with their group', () => {
    const onSelect = vi.fn()
    renderWithProviders(
      <CashflowSankey composition={composition} currency="USD" locale="en-US" onSelect={onSelect} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show transactions for Salary' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show transactions for Brokerage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show transactions for Uncategorized' }))
    expect(onSelect.mock.calls.map(([s]) => [s.group, s.categoryIds, s.uncategorized])).toEqual([
      ['income', ['salary'], false],
      ['investments', ['brokerage'], false],
      ['expenses', [], true],
    ])
  })

  it('clears the selection when the selected node is clicked again, also by keyboard', () => {
    const onSelect = vi.fn()
    const { rerender } = renderWithProviders(
      <CashflowSankey composition={composition} currency="USD" locale="en-US" onSelect={onSelect} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show transactions for Groceries' }))
    const selection = onSelect.mock.calls[0][0]
    rerender(
      <CashflowSankey composition={composition} currency="USD" locale="en-US" onSelect={onSelect} selectedId={selection.id} />,
    )
    const node = screen.getByRole('button', { name: 'Show transactions for Groceries' })
    expect(node).toHaveAttribute('aria-pressed', 'true')
    fireEvent.keyDown(node, { key: 'Enter' })
    expect(onSelect).toHaveBeenLastCalledWith(null)
  })

  it('lists every folded category behind Other', () => {
    const onSelect = vi.fn()
    const many = Array.from({ length: 11 }, (_, i) => item('expenses', `cat-${i}`, `Cat ${i}`, 1000 - i * 10))
    renderWithProviders(
      <CashflowSankey composition={[item('income', 'salary', 'Salary', 20000), ...many]} currency="USD" locale="en-US" onSelect={onSelect} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show transactions for Other' }))
    expect(onSelect.mock.calls[0][0].categoryIds).toEqual(['cat-8', 'cat-9', 'cat-10'])
  })

  it('keeps surplus and the hub out of selection, and nothing is clickable without onSelect', () => {
    const { rerender } = renderWithProviders(
      <CashflowSankey composition={composition} currency="USD" locale="en-US" onSelect={vi.fn()} />,
    )
    expect(screen.queryByRole('button', { name: /Surplus/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cash Flow/i })).not.toBeInTheDocument()
    rerender(<CashflowSankey composition={composition} currency="USD" locale="en-US" />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
