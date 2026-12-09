# 0080. Money Map category drill-down

- Status: Accepted (Syndri fork)
- Date: 2026-12-09

## Context

The Money Map (Reports → Money Map, `frontend/src/components/reports/CashflowSankey.tsx`) showed how much went to each category but not which transactions made it up, so a miscategorized row could only be found on the Transactions page with the same filters entered by hand.

## Decision

- **A category node is a button.** Clicking an income, expense or investment node (or "Other", which stands for every category it folded together) selects it; clicking it again clears it. The hub, surplus, deficit and investment withdrawals are not selectable. The node is keyboard reachable and marked `aria-pressed`.
- **The list sits under the chart, in the page.** `TransactionDrillDown` (`frontend/src/components/transaction-drill-down.tsx`) gains an `inline` variant, a card instead of the slide-over panel, with no backdrop and no close on Escape or an outside click, so it stays while rows are edited. `frontend/src/components/reports/MoneyMapTransactions.tsx` hosts it with the transaction dialog: a row opens the dialog (re-read first, "Save & next" through the list), an uncategorized row can be categorized in place, and every save refreshes the map and the list.
- **The list reads what the node adds up** (`frontend/src/lib/money-map-drill-down.ts`): the node's categories, credits for income and debits for expenses, the period shown and the active collection's accounts. Preset periods also count the rest of the last month's projections, so their list runs to the end of that month and includes projected rows; custom ranges count actuals only. Investment nodes list posted rows in transfer-like categories without paired transfer legs (`investments` on the drill-down filter, which drops `user_pnl_only` and sets `exclude_transfers`).
- **The selection belongs to its period and accounts.** Changing either clears it; a save that refreshes the same report keeps it open.

## Consequences

- No backend change: the list uses the transactions list endpoint the dashboard drill-downs already use.
- The list is titled with its period (the month, or its first and last days). It reads the projections of every month in its window (`projectionsEveryMonth` on the drill-down filter, one request per month); the dashboard's drill-downs keep reading their first month only.
- Pending rows are listed though the map counts posted rows only.

## Enforced by

- `frontend/src/components/reports/CashflowSankey-select.test.tsx`
- `frontend/src/components/reports/MoneyMapTransactions.test.tsx`
- `frontend/src/lib/money-map-drill-down.test.ts`
- `frontend/src/pages/reports-money-map-drill-down.test.tsx`
