/**
 * A recurring payment into another account (ADR 0901): a fixed card payment
 * from checking is saved as one rule with a `transfer_account_id`.
 */
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { RecurringForm } from '@/pages/recurring'
import { currencies, recurring as recurringApi } from '@/lib/api'
import { renderWithProviders, t } from '@/test/utils'
import type { RecurringTransaction } from '@/types'

vi.mock('@/hooks/use-display-locale', () => ({
  useDateLocale: () => 'en-US',
  useDisplayLocale: () => 'en-US',
  useDisplayLocaleSettled: () => true,
}))

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({ user: { preferences: { currency_display: 'USD' } } }),
}))

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  currencies: { list: vi.fn() },
  recurring: { holidayCalendars: vi.fn() },
}))

const checking = { id: 'acct-checking', name: 'Checking' }
const card = { id: 'acct-card', name: 'Visa' }

function payment(overrides: Partial<RecurringTransaction> = {}): RecurringTransaction {
  return {
    id: 'rec-1', user_id: 'user-1', account_id: checking.id, transfer_account_id: card.id,
    category_id: null, payee_id: null, follow_last_amount: false, description: 'Pay Visa', amount: 500, currency: 'USD', type: 'debit',
    frequency: 'monthly', weekend_adjustment: 'none', day_of_month: 15,
    start_date: '2026-01-15', end_date: null, is_active: true, auto_generate: true,
    next_occurrence: '2026-12-15', amount_primary: null, fx_rate_used: null,
    business_day: null, count_saturdays: false, holiday_calendar: null, grace_days: 0,
    match_keywords: null, amount_tolerance_percent: 0,
    ...overrides,
  }
}

function renderForm(seed: RecurringTransaction | null) {
  const onSave = vi.fn()
  const result = renderWithProviders(
    <RecurringForm
      recurring={seed}
      categories={[]}
      categoryGroups={[]}
      currentCategory={undefined}
      accounts={[checking, card]}
      onSave={onSave}
      onCancel={vi.fn()}
      loading={false}
    />,
  )
  return { ...result, onSave }
}

function transferField() {
  return screen.getByLabelText(t('recurring.transferAccount')) as HTMLSelectElement
}

beforeEach(() => {
  vi.mocked(currencies.list).mockResolvedValue([])
  vi.mocked(recurringApi.holidayCalendars).mockResolvedValue([])
})

describe('RecurringForm pay to account', () => {
  it('seeds the destination and saves it', async () => {
    const { user, onSave } = renderForm(payment())

    expect(transferField()).toHaveValue(card.id)
    await user.click(screen.getByRole('button', { name: t('common.save') }))

    expect(onSave.mock.calls[0][0].transfer_account_id).toBe(card.id)
  })

  it('never offers the source account as its own destination', () => {
    renderForm(payment())

    const offered = Array.from(transferField().options).map((o) => o.value)
    expect(offered).toEqual(['', card.id])
  })

  it('clears the destination when set back to none', async () => {
    const { user, onSave } = renderForm(payment())

    await user.selectOptions(transferField(), '')
    await user.click(screen.getByRole('button', { name: t('common.save') }))

    expect(onSave.mock.calls[0][0].transfer_account_id).toBeNull()
  })

  it('is not offered on a credit', () => {
    renderForm(payment({ type: 'credit', transfer_account_id: null }))

    expect(screen.queryByLabelText(t('recurring.transferAccount'))).toBeNull()
  })
})
