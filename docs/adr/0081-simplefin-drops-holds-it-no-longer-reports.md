# 0081. SimpleFIN drops the holds it no longer reports

- Status: Accepted (Syndri fork)
- Date: 2026-12-11
- Extends: the Enable Banking hold expiry in `backend/app/services/connection_service.py` (`_expire_cancelled_holds`)

## Context

A card hold reaches SimpleFIN as a pending entry, and the purchase books a day or three later as a new entry: a different id, often a different amount (a tip, fuel, a grocery substitution) and a masked description ("Walmart2000157…" becomes "WalmartXXXX…"). The sync's twin match needs the same amount or id, so the hold was never folded into its booking, and only Enable Banking connections deleted a pending row that left the feed. On SimpleFIN every expired hold stayed pending for good, counted beside the charge it became: a month's groceries showed nearly twice what was spent.

## Decision

- **A SimpleFIN feed is evidence.** Every SimpleFIN sync re-reads the provider's routine window (`SIMPLEFIN_DEFAULT_HISTORY_DAYS`, 45 days) with pending entries included, so a synced pending row dated inside that window, less two days for the provider's UTC boundaries (`_SIMPLEFIN_SURE_FEED_DAYS`), that the feed no longer returns has booked under another id or been dropped.
- **Same rule as Enable Banking.** Such a row goes through `_expire_cancelled_holds` once it is past the settle window (`_EB_CANCELLED_HOLD_DAYS`), so a booking and its hold both show for a few days at most. A fetch the provider marked incomplete or truncated expires nothing, and a row the user hid, paired, edited, attached a file to, split or linked to a recurring rule is kept (`_holds_user_work`, `_rows_with_links`).
- `_expire_cancelled_holds` gains `settle`, so SimpleFIN waits out the window without claiming holds the way Enable Banking bookings do.

## Consequences

- Rows older than the window are left alone; holds that went stale before this change need a one-off cleanup.
- A bank that keeps an authorization pending for longer than the window but stops listing it would lose the row early; none has been seen.

## Enforced by

- `backend/tests/test_connection_service.py` (`test_sync_connection_simplefin_*`, `test_simplefin_sure_feed_days_follows_the_provider_window`)
