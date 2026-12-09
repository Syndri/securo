import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { MoneyMapTransactions } from '@/components/reports/MoneyMapTransactions'
import { WorkspaceContext } from '@/contexts/workspace-context'
import { admin, dashboard, transactions } from '@/lib/api'
import { renderWithProviders } from '@/test/utils'

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({ user: { id: 'me', preferences: { currency_display: 'USD' } } }),
}))

vi.mock('@/lib/api', () => ({
  transactions: { list: vi.fn(), get: vi.fn(), update: vi.fn(), delete: vi.fn(), unlinkTransfer: vi.fn() },
  dashboard: { projectedTransactions: vi.fn() },
  admin: { accountingMode: vi.fn() },
  categories: { list: vi.fn().mockResolvedValue([]) },
  categoryGroups: { list: vi.fn().mockResolvedValue([]) },
  accounts: { list: vi.fn().mockResolvedValue([]) },
}))

// The real dialog is covered by its own tests; here only what it is handed.
vi.mock('@/components/transaction-dialog', () => ({
  TransactionDialog: ({ open, transaction, onSave }: {
    open: boolean
    transaction: { description: string } | null
    onSave: (data: Record<string, unknown>) => void
  }) => open ? (
    <div role="dialog">
      <p>Editing {transaction?.description}</p>
      <button type="button" onClick={() => onSave({ category_id: 'dining' })}>Save</button>
    </div>
  ) : null,
}))

const row = {
  id: 'tx-1', description: 'Corner market', date: '2026-12-05', type: 'debit', amount: 42.6,
  amount_primary: 42.6, currency: 'USD', status: 'posted', category: { name: 'Groceries' }, category_id: 'groceries',
  attachment_count: 0, splits: [], viewer_share: null, is_shared: false, user_id: 'me',
}

const filter = {
  title: 'Groceries', category_ids: ['groceries'], type: 'debit' as const,
  from: '2026-12-01', to: '2026-12-31',
}

function renderList(canWrite = true) {
  const onClose = vi.fn()
  renderWithProviders(
    <WorkspaceContext.Provider value={{ canWrite } as never}>
      <MoneyMapTransactions filter={filter} onClose={onClose} />
    </WorkspaceContext.Provider>,
  )
  return { onClose }
}

describe('MoneyMapTransactions', () => {
  beforeEach(() => {
    vi.mocked(transactions.list).mockResolvedValue({ items: [row], total: 1 } as never)
    vi.mocked(transactions.get).mockResolvedValue(row as never)
    vi.mocked(transactions.update).mockResolvedValue(row as never)
    vi.mocked(dashboard.projectedTransactions).mockResolvedValue([])
    vi.mocked(admin.accountingMode).mockResolvedValue({ mode: 'cash' } as never)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('lists the category in the page, without a backdrop, and stays open on an outside click', async () => {
    const { onClose } = renderList()
    expect(await screen.findByText('Corner market')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Groceries' })).toBeInTheDocument()
    expect(transactions.list).toHaveBeenCalledWith(expect.objectContaining({
      category_ids: ['groceries'], type: 'debit', from: '2026-12-01', to: '2026-12-31', user_pnl_only: true,
    }))
    await new Promise((resolve) => setTimeout(resolve, 150))
    fireEvent.mouseDown(document.body)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTitle('Close'))
    expect(onClose).toHaveBeenCalled()
  })

  it('opens a row in the transaction dialog and saves the change', async () => {
    renderList()
    fireEvent.click(await screen.findByText('Corner market'))
    expect(await screen.findByText('Editing Corner market')).toBeInTheDocument()
    expect(transactions.get).toHaveBeenCalledWith('tx-1')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(transactions.update).toHaveBeenCalledWith('tx-1', { category_id: 'dining' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('does not open rows for a viewer', async () => {
    renderList(false)
    fireEvent.click(await screen.findByText('Corner market'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(transactions.get).not.toHaveBeenCalled()
  })

  it('lists the projections of every month in a longer window', async () => {
    vi.mocked(dashboard.projectedTransactions).mockImplementation(async ({ month }: { month?: string } = {}) => (
      month === '2026-12-01'
        ? [{
          recurring_id: 'weekly-groceries', account_id: 'a', description: 'Weekly groceries', amount: 80,
          amount_primary: 80, currency: 'USD', type: 'debit', date: '2026-12-20', category_id: 'groceries',
          category_name: 'Groceries', category_icon: null, has_category_lines: false,
        }]
        : []
    ) as never)
    renderWithProviders(
      <WorkspaceContext.Provider value={{ canWrite: true } as never}>
        <MoneyMapTransactions
          filter={{ ...filter, from: '2026-10-01', to: '2026-12-31', projectionsEveryMonth: true }}
          onClose={vi.fn()}
        />
      </WorkspaceContext.Provider>,
    )
    expect(await screen.findByText('Weekly groceries')).toBeInTheDocument()
    expect(vi.mocked(dashboard.projectedTransactions).mock.calls.map(([args]) => args?.month)).toEqual([
      '2026-10-01', '2026-11-01', '2026-12-01',
    ])
  })
})
