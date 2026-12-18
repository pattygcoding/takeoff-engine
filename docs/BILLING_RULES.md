# Takeoff Engine — Billing Rules

The rules the billing system **must** follow so that every customer is charged exactly for the plan
they are on, never for two plans, never twice for the same change, and never for something they did
not get.

Every rule below is enforced somewhere in `takeoff-engine-backend` (the API is authoritative) and is
covered by tests. Where a rule is policy rather than code (for example the refund window), the source
is named.

---

## 0. Scope and authority

The order of authority, highest first:

1. **Paddle** is the Merchant of Record and the only place money moves. The Paddle **catalog** (price
   IDs → amounts) and the Paddle **subscription** (items, status, billing period) are the truth about
   what a customer is billed.
2. **The API** (`takeoff-engine-backend/src/core`) decides what may be charged, and mirrors Paddle's
   state into `public.users`. Entitlements come from here.
3. **The frontend** (`takeoff-engine/src`) only renders what the API reports. It never decides
   prices, seats, or entitlements, and it never hardcodes an amount.

Hard rules:

- **R-BILL-01** — No plan, seat, or seat-rate price may be hardcoded in application code, tests, or
  fixtures. Amounts come from `GET /api/billing/pricing`, which reads Paddle's price catalog
  (`pricingCatalog.service.ts`). Tests generate their own catalog (`paddleCatalogFixture.ts`).
- **R-BILL-02** — A client-supplied claim about a plan, tier, or seat count (checkout custom data,
  request bodies) is never trusted for entitlements. Only the **billed Paddle line items** grant a
  tier or seats, or a server-signed checkout link identifying *who* bought (never *what*).
- **R-BILL-03** — Exactly **one** plan is billed on a subscription at any moment, on **one** billing
  interval, at quantity **1**. Seat add-ons are separate line items. A subscription must never hold
  two plan lines (R-BILL-40).
- **R-BILL-04** — Money belongs to Paddle. Takeoff Engine never charges a card, stores card data, or
  issues refunds itself; it only asks Paddle to change a subscription.

Price IDs (all eight are required; a missing one makes pricing unavailable, `503 PRICING_UNAVAILABLE`):

| Catalog price | Env var (first non-empty wins) |
| --- | --- |
| Starter monthly | `PADDLE_PRICE_ID_STARTER_MONTHLY`, `PADDLE_PRICE_ID_STARTER` |
| Starter annual | `PADDLE_PRICE_ID_STARTER_ANNUALLY` |
| Pro monthly | `PADDLE_PRICE_ID_PRO_MONTHLY`, `PADDLE_PRICE_ID_PRO` |
| Pro annual | `PADDLE_PRICE_ID_PRO_ANNUALLY` |
| Enterprise monthly | `PADDLE_PRICE_ID_ENTERPRISE_MONTHLY`, `PADDLE_PRICE_ID_ENTERPRISE` |
| Enterprise annual | `PADDLE_PRICE_ID_ENTERPRISE_ANNUALLY` |
| Extra seat monthly | `PADDLE_PRICE_ID_EXTRA_SEAT_MONTHLY`, `PADDLE_PRICE_ID_EXTRA_SEAT`, `PADDLE_PRICE_ID_ENTERPRISE_SEAT` |
| Extra seat annual | `PADDLE_PRICE_ID_EXTRA_SEAT_ANNUALLY` |

---

## 1. What we sell

### 1.1 Plans

| Tier | Included base seats | Extra seats | Team workspace | AI assists / month | Published list price (intent, `buisness-goals/saas/SAAS_PLANS.md`) |
| --- | ---: | --- | --- | ---: | --- |
| Free | 1 | not sold | no | 0 | free, 5 export credits (R-BILL-52) |
| Starter | 1 | **not sold** (single-user licence) | no | 50 | $19/mo, $190/yr |
| Pro | 3 | yes | yes | 150 | $49/mo, $470/yr |
| Enterprise | 8 | yes | yes | 400 | $149/mo (annual price configured in Paddle) |

Actual amounts always come from Paddle's catalog at run time — the list prices above are the product
intent, never a source of truth for a charge.

- **R-BILL-05** — Starter is strictly single-seat: `additionalSeats` is rejected (`400
  ADDITIONAL_SEATS_NOT_ALLOWED`), and a Starter purchase or downgrade is refused while the account
  has any non-owner member, pending invitation, or paid add-on seat (`400`/`400
  SEAT_REDUCTION_BLOCKED`, `requiresSeatRemoval: true`).
- **R-BILL-06** — Only `starter`, `pro`, `enterprise` are purchasable. `free`, legacy `team`, unknown,
  or missing values are rejected (`400 INVALID_TIER` / `INVALID_CHECKOUT_TIER`). `team` is a legacy
  alias of Enterprise in the database and is billed as Enterprise.
- **R-BILL-07** — Billing interval is `monthly` or `annually` (`yearly` accepted as an alias). Any
  other value is rejected (`400 INVALID_BILLING_INTERVAL`). All catalog prices must share one
  currency, and plan and seat totals are always computed in that currency.
- **R-BILL-08** — Extra seats are sold only with Pro and Enterprise, at the seat rate for the
  subscription's interval (monthly seat price on a monthly subscription, annual seat price on an
  annual one). Paddle rejects mixed intervals, so an annual subscription never receives a monthly
  seat line, and vice versa.

### 1.2 What each plan unlocks from a billing perspective

| Capability | Rule |
| --- | --- |
| Paid-plan definition (all gates) | **One** definition, `hasPremiumAccess` / `hasPaidSubscription` in `seatBilling.service.ts`: complimentary access, or a paid tier in **good standing** (`active` or `trialing`; Paddle still bills a trial). A lapsed plan (`past_due`, `paused`, `canceled`) never counts, even while the tier column still shows the old plan. |
| Create a team workspace | `canCreateOrganization`: complimentary access, or tier `pro`/`enterprise`/`team` in good standing. Others get `403 ENTERPRISE_REQUIRED`. |
| Invite / accept members, scale seats | `assertSeatManagementAllowed`: tier `pro`/`enterprise`, or `admin`, or `has_unlimited_bypass`. Others get `400 SEAT_MANAGEMENT_NOT_ALLOWED`. |
| Shareable client proposals | `hasPremiumAccess` (any paid tier in good standing, or complimentary); else `403 PRO_REQUIRED`. |
| Custom rate libraries | Unlimited for `hasPaidSubscription` on `pro`/`enterprise` or complimentary access; Starter in good standing gets 2; everyone else gets 1 (`403 RATE_LIMIT_EXCEEDED`). |
| Export templates open to everyone | `standard_estimate`, `client_proposal`, `executive_presentation`, `client_invoice`, `client_proposal_package` — every authenticated account, including Free. |
| Pro-only export templates | Every other registry entry (`minTier: 'pro'`, `isProOnly: true`). Allowed for complimentary access, or tier `pro`/`enterprise` in good standing. Anyone else gets `403 FORBIDDEN_TIER_FEATURE` and the attempt is written to the admin audit log. |
| Exports | Require a paid plan in good standing, complimentary access, or a remaining Free-plan credit (R-BILL-52). |
| AI mapping assistant | Tier allowance per UTC month; Free is 0 (R-BILL-62). |

---

## 2. Money handling

- **R-BILL-09** — All catalog amounts are integers in the currency's **minor units** (cents). Totals
  are summed in minor units and converted only for display (`catalogAmounts.service.ts`). Paddle
  webhook amounts arrive in minor units and are converted before they appear on a receipt.
- **R-BILL-10** — Catalog entries are validated before use: the price must exist, be `active`, have
  interval `month` or `year` with `frequency: 1`, allow quantity 1 (`minimum <= 1 <= maximum`), and
  carry a valid 3-letter currency with an integer amount. Anything else makes pricing unavailable
  rather than charging a wrong amount.
- **R-BILL-11** — The catalog is cached for 5 minutes (keyed by environment + price IDs, so changing a
  price ID invalidates it) and a cached snapshot is never served within its last 10 seconds, so a
  response cannot expire in flight and be rejected by a browser checking `expiresAt` against its own
  clock. After a failure the API fails fast for 30 seconds, then retries; callers get `503
  PRICING_UNAVAILABLE` with `Retry-After`. A pricing outage never stops an existing subscription from
  working and never produces a `$0` or guessed charge. The frontend treats an unanswered request and
  a `502`/`503`/`504`/`429` answer as transient: prices already on screen stay up and the provider
  re-asks after `Retry-After` (30 seconds otherwise), including automatically after an authoritative
  failure, so a visitor does not have to reload or click Retry to recover.
- **R-BILL-12** — Plan changes and seat changes are priced by Paddle, not by us: the API sends line
  items plus a proration mode and Paddle computes the amount. Displayed prices exist only so the
  customer can understand the charge.
- **R-BILL-13** — Revenue reporting (admin MRR) uses the catalog's **monthly** price for the
  subscribed tier plus the monthly seat rate × `additional_seats`.
- **R-BILL-14** — A plan or seat quantity is a non-negative safe integer. `-1`, `1.5`, `'3'`, `null`,
  `true`, arrays, `1e20`, `{ $gt: 0 }` are rejected before any Paddle call.

---

## 3. First purchase (checkout)

`POST /api/billing/create-checkout` returns Paddle.js parameters; the overlay itself creates the
subscription.

| Rule | Behaviour |
| --- | --- |
| **R-BILL-15** | `plan` (default `pro`), `interval` (default `monthly`), `additionalSeats` (default `0`) are validated per R-BILL-05…08 and R-BILL-14 before anything else. |
| **R-BILL-16** | Complimentary accounts (`role = admin` / `payment_exempt`, or `has_unlimited_bypass = true`) are refused with `400 isExempt: true` — they are never sent to a payment page. |
| **R-BILL-17** | An account with a **live** subscription (`paddle_subscription_id` present and status `active`, `trialing`, `past_due` or `paused`) is refused with `409 SUBSCRIPTION_EXISTS`. Changing plan is a plan change (R-BILL-21), not a second purchase. A scheduled cancellation or a scheduled downgrade still counts as live: Paddle is still billing the customer. |
| **R-BILL-18** | Only an account with **no live subscription** may check out: free accounts and accounts whose subscription has fully ended (`subscription_status = canceled`). |
| **R-BILL-19** | Line items are `[plan price × 1]` plus `[seat price × additionalSeats]` when the plan is Pro/Enterprise and seats > 0. A Starter checkout never contains a seat line. |
| **R-BILL-20** | Checkout carries server-signed `customData` (`userId` + `checkoutSignature` = HMAC-SHA256 of the user id with `CHECKOUT_SIGNING_SECRET`, falling back to the webhook secret). Only this signature lets the webhook attach a new subscription to an account (R-BILL-66). |
| **R-BILL-20a** | The route runs under the owner billing lock and duplicate-submit guard (R-BILL-81), so a double click or two tabs cannot open two checkout sessions. |

---

## 4. Plan changes (upgrade / downgrade / cancel a schedule)

`POST /api/billing/change-plan` moves the **existing** Paddle subscription. Paddle replaces a
subscription's whole item list with the items sent, so the payload contains the target plan **only**.

### 4.1 Guards (in order)

| Condition | Response |
| --- | --- |
| Target is not `starter`/`pro`/`enterprise` | `400 INVALID_TIER` / `INVALID_CHECKOUT_TIER` |
| Complimentary account | `400 isExempt: true` |
| No live subscription | `409 NO_ACTIVE_SUBSCRIPTION` |
| Status not `active`/`trialing` | `402 SUBSCRIPTION_NOT_ACTIVE` |
| `cancels_at_period_end` is true | `409 CANCELLATION_SCHEDULED` (restore first) |
| Same plan and nothing scheduled | `409 PLAN_UNCHANGED` (never re-charged) |
| Downgrade to Starter with members, pending invites, or paid seats | `400 SEAT_REDUCTION_BLOCKED`, `requiresSeatRemoval: true` |
| Paddle client unavailable | `503 BILLING_UNAVAILABLE` |
| Paddle read fails | `502 BILLING_PROVIDER_ERROR` |
| Paddle write fails on an upgrade | `402 PLAN_CHANGE_NOT_BILLED` (nothing applied) |
| Paddle write fails on a downgrade | `502 PLAN_CHANGE_NOT_CONFIRMED` and the previously recorded schedule is restored |


### 4.2 Upgrades (`starter → pro`, `pro → enterprise`, `starter → enterprise`)

- **R-BILL-21** — An upgrade takes effect **immediately**: Paddle is updated with
  `prorationBillingMode: 'prorated_immediately'` and `onPaymentFailure: 'prevent_change'`. Paddle
  credits the unused remainder of the current plan and charges the remainder of the new one, so the
  customer is charged the **difference** — never the full new plan on top of the old one.
- **R-BILL-22** — The item list sent is `[target plan price × 1]` (+ `[seat price × N]` when add-ons
  apply). The old plan is never included: including it would bill the old plan again for the rest of
  the period.
- **R-BILL-23** — The subscription's billing interval is preserved: an annual subscription moves to
  the annual price of the target plan, a monthly one to the monthly price. A plan change never
  changes interval and never creates a second subscription.
- **R-BILL-24** — After Paddle confirms, the account is updated in one write (`applyPlanChange`):
  `subscription_tier`, `seat_limit = baseSeats(target) + additionalSeats`, `additional_seats`,
  scheduled-change fields cleared, and `organizations.max_seats` synced for every owned workspace. If
  the local write fails the response is `500` and Paddle keeps the new plan; the retry is **free**
  because Paddle already bills that plan (R-BILL-84).
- **R-BILL-25** — Upgrades never take seats away: the customer keeps `max(current seat limit,
  occupied seats)`, and seats the new base already includes stop being billed as add-ons. Moving from
  Pro with 2 extra seats to Enterprise leaves **only** the Enterprise line, because 8 included seats
  cover the 5 the customer had.
- **R-BILL-26** — **Upgrading while a downgrade is scheduled**: Paddle already bills the lower plan
  for the next renewal, so the API first restores the plan the customer actually paid for with
  `prorationBillingMode: 'do_not_bill'` (no charge) and only then prorates up to the new plan. The
  proration is therefore computed from the paid-for plan, and the schedule is cleared.
- **R-BILL-27** — Choosing the plan the customer is already on while a downgrade is scheduled
  **cancels the downgrade**: Paddle is moved back to that plan with `do_not_bill` (no charge), the
  schedule is cleared, and the next renewal bills that plan once. Response `changeType:
  'downgrade_canceled'`.

### 4.3 Downgrades (`enterprise → pro`, anything → `starter`)

- **R-BILL-28** — A downgrade **never charges and never credits** now: Paddle is updated with
  `prorationBillingMode: 'do_not_bill'` and the new items, so the lower plan is billed from the next
  renewal. The response is `changeType: 'downgrade_scheduled'` with `effectiveAt` taken from Paddle's
  next billing date (falling back to the current period end, then `subscription_renews_at`).
- **R-BILL-29** — The customer **keeps the current plan and its entitlements until the renewal**. The
  schedule is stored on the account (`scheduled_tier`, `scheduled_additional_seats`,
  `scheduled_change_effective_at`) and Paddle's own `subscription.updated` for the change is deferred
  (R-BILL-72), so the downgrade is not applied early.
- **R-BILL-30** — Downgrades pay add-on seats only for seats that are actually **occupied** (owner +
  active members + pending invitations, pooled across every workspace the owner owns; one person is
  one seat). Unoccupied seats are dropped at the renewal. Starter always ends at 0 add-on seats.
- **R-BILL-31** — A downgrade may be replaced by a deeper downgrade before the renewal (the schedule
  and Paddle's items are re-pointed at the new target; still no charge).
- **R-BILL-32** — The **renewal** that starts the new period applies the downgrade: Paddle bills one
  period of the scheduled plan plus its scheduled seats (one plan, once), and the account moves to
  the new tier and seat limit with the schedule cleared.

### 4.4 Plan-change invariants (the point of all of the above)

- **R-BILL-33** — At every observable moment the subscription bills **exactly one** plan price, at
  quantity 1. A subscription that somehow arrived with two plan lines is healed to one by any plan
  change or seat change (R-BILL-40).
- **R-BILL-34** — Across any sequence of upgrades and downgrades inside one billing period, the total
  collected equals (elapsed share of the starting plan) + (remaining share of the plan the customer is
  on). Sequential upgrades telescope: they never add up to more than the final plan's prorated price
  difference from the starting plan.
- **R-BILL-35** — Every single charge made by a plan change is either **0** (downgrade, schedule
  cancel, restore) or the prorated difference, which is strictly less than the prorated price of the
  plan being moved to. A charge equal to a full prorated plan price on an upgrade is a bug.
- **R-BILL-36** — Repeating the request for a plan already held, replaying Paddle's webhook, or
  retrying a change that failed locally costs **nothing** extra.


---

## 5. Paid seats and team capacity

`POST /api/billing/update-seats` changes the add-on seat count of an existing Pro/Enterprise
subscription.

- **R-BILL-37** — `seat_limit = baseSeatsForTier(tier) + additional_seats`. Base seats come from
  `subscription_tier_limits` (fallback: free 1, starter 1, pro 3, enterprise 8).
- **R-BILL-38** — Only accounts where `assertSeatManagementAllowed` passes (§1.2) and that are in good
  standing may change seats (`402 SUBSCRIPTION_NOT_ACTIVE` otherwise; complimentary accounts are
  exempt from both checks).
- **R-BILL-39** — **Seats cannot be changed while a plan change is scheduled** (`scheduled_tier` set)
  → `409 PLAN_CHANGE_SCHEDULED`. Paddle already holds the lower plan's items, so a seat change would
  bill (and prorate) seats on the plan the customer is not entitled to, and would silently invalidate
  the recorded `scheduled_additional_seats`. The customer cancels the downgrade or waits for it.
- **R-BILL-40** — The replacement item list always carries **exactly one** base plan line (the
  highest-ranked known plan on the subscription, matching `resolvePaddleItems`) plus at most one seat
  line. A subscription carrying a legacy and a current price for the same plan, or two different
  plans, is healed to one plan by this update — never carried forward as two.
- **R-BILL-41** — Adding seats is billed immediately: Paddle is updated with
  `prorationBillingMode: 'prorated_immediately'` and `onPaymentFailure: 'prevent_change'`, and the
  account only receives the new `seat_limit` / `additional_seats` (and its workspaces their
  `max_seats`) **after** Paddle succeeds. A declined payment grants nothing.
- **R-BILL-42** — Reducing seats is refused while the requested total is below the number of
  **occupied** seats (owner + active members + pending invitations, pooled across every owned
  workspace): `400 SEAT_REDUCTION_BLOCKED`. Revoked invitations do not occupy seats. Requesting the
  current value is a `200` no-op that does not call Paddle.
- **R-BILL-43** — A seat change with no billable subscription linked, when mock billing is
  unavailable, is refused (`409 BILLING_SUBSCRIPTION_MISSING`) rather than granting free seats. If
  Paddle succeeds but the local write fails the response is `500`; the subscription webhook reconciles
  the account.
- **R-BILL-44** — Capacity is enforced per workspace against `organizations.max_seats`, synced from
  the owner's `seat_limit`: a pending invitation occupies a seat, a duplicate workspace name is
  refused (`409`), and a workspace can only be deleted when nobody else holds a seat in it (see
  `docs/TEAM_SEATS.md` and `docs/ORGANIZATIONS_SEATS_ROLES.md`).
- **R-BILL-45** — A lapsed owner (`past_due`, `paused`, `canceled`, or no subscription) keeps **only
  their own seat**: `getSeatEntitlement` returns 1 even when `seat_limit` still holds a larger number
  (the Paddle state may not be applied yet). A workspace created in that state gets `max_seats = 1`.

---

## 6. Cancellation, restore and lapse

- **R-BILL-46** — `POST /api/billing/cancel-subscription` cancels at the **end of the paid period**
  (`effectiveFrom: 'next_billing_period'`): the customer keeps the plan and every entitlement until
  `subscription_renews_at`, is not charged again, and receives **no pro-rata refund** for the unused
  part of the period (matches the published Refund Policy). Local state: `cancels_at_period_end =
  true` with reason and timestamp; a cancellation confirmation email is sent.
- **R-BILL-47** — Cancelling twice is idempotent: the repeat returns `200 alreadyCanceled: true` with
  no Paddle call and no second email. A cancellation Paddle does not confirm is **not** recorded
  locally (`502 CANCEL_NOT_CONFIRMED`) — telling a customer they are cancelled while Paddle keeps
  billing them is a blocking bug.
- **R-BILL-48** — While a cancellation is scheduled, plan changes are refused (`409
  CANCELLATION_SCHEDULED`) and the customer can only restore or wait. Seats can still be managed
  while the subscription is active and in good standing.
- **R-BILL-49** — `POST /api/billing/restore-subscription` (a) only undoes a scheduled cancellation on
  an in-good-standing subscription (`409 NOTHING_TO_RESTORE` otherwise — it never revives a `past_due`
  or `canceled` subscription), (b) clears Paddle's scheduled change plus the local
  `cancels_at_period_end` and any scheduled downgrade, and (c) sends the restored email. A restore
  Paddle does not confirm is reported (`502 RESTORE_NOT_CONFIRMED`) and not recorded.
- **R-BILL-50** — Lapse handling comes from Paddle's webhooks: `past_due` and `paused` keep the
  account's tier and seats recorded but suspend seat entitlement (R-BILL-45), block plan changes
  (`402`) and block team invites (`402 OWNER_SUBSCRIPTION_INACTIVE`). `canceled` drops the account to
  Free: tier `free`, `seat_limit = 1`, `additional_seats = 0`, `cancels_at_period_end = false`, no
  bypass, schedule cleared, and owned workspaces' `max_seats` synced to 1.
- **R-BILL-51** — `GET /api/billing/customer-portal` returns Paddle's management URL (payment method
  first, then cancel) for the subscription: `400` when there is no Paddle subscription, `503` when
  Paddle is unavailable, `404` when Paddle has no such URL.


---

## 7. Free plan and trial credits

- **R-BILL-52** — Every new account starts on `subscription_tier = free`, `subscription_status =
  none`, `trial_uses_remaining = 5`, `total_exports_count = 0`. No card is required.
- **R-BILL-53** — **One credit is consumed per recorded export** (`POST /api/takeoffs/record-export`),
  whatever the format; the request is duplicate-submit guarded, and the spend itself is one guarded
  `UPDATE` (`… WHERE trial_uses_remaining > 0 RETURNING …`), so two exports racing each other cannot
  both claim the last credit. Dropping to **exactly 1 remaining** triggers the low-credit email.
- **R-BILL-54** — Accounts with a paid plan in good standing (`active` or `trialing`), `admin`,
  `payment_exempt`, or `has_unlimited_bypass` **never consume credits**; their exports only increment
  `total_exports_count`. When no credit is available the response is `403 TRIAL_EXHAUSTED` with
  `trial_uses_remaining: 0` and the export does not happen.
- **R-BILL-55** — A paid-tier export template is checked **before** a credit is spent, so an
  unauthorised template request (`403 FORBIDDEN_TIER_FEATURE`) never burns a Free-plan credit.
- **R-BILL-56** — A lapsed paid subscriber falls back to the Free-plan rules: exports consume any
  remaining trial credits and then fail with `403 TRIAL_EXHAUSTED` until payment is fixed or the plan
  is changed. Saved projects are never deleted on lapse.

---

## 8. Complimentary access and promo codes

- **R-BILL-57** — `admin`, `payment_exempt`, and `has_unlimited_bypass = true` are **complimentary**:
  they never reach a payment page, never consume trial credits, never spend AI allowance, keep their
  seat limit while not in good standing, and may create workspaces. They are never silently converted
  into paying subscribers.
- **R-BILL-58** — Registration assigns complimentary access only from configuration: bootstrap admin
  emails → `role = admin`, bypass on, tier `pro`, status `active`; whitelisted email domains →
  `role = payment_exempt`, bypass on, tier `pro`, status `active`, with an exemption reason and
  timestamp recorded.
- **R-BILL-59** — `POST /api/billing/redeem-code` grants access or credits, never a discount on a
  Paddle charge: a VIP code sets `has_unlimited_bypass`, `role = payment_exempt`, the tier from the
  code (default `pro`) and `subscription_status = active`; a credit code adds `grant_credits` to
  `trial_uses_remaining` (default 5 when unset). Codes are trimmed and case-insensitive.
- **R-BILL-60** — Redemption is one transaction with the promo row locked: inactive, expired, or
  exhausted (`times_used >= max_uses`) codes are refused, a per-account redemption row makes a second
  redemption (sequential or concurrent) fail as "already redeemed", and `times_used` increments
  exactly once per redemption.
- **R-BILL-61** — A redeemed code is never a licence to stop billing: redeeming on an account that also
  holds a Paddle subscription leaves that subscription untouched — billing stays Paddle's until
  someone cancels it.

---

## 9. AI mapping allowance

- **R-BILL-62** — The allowance is per **user account** per **UTC calendar month**: Starter 50, Pro
  150, Enterprise 400, Free 0 (stored in `subscription_tier_limits.ai_parse_uses_per_seat`). It is
  read from the signed-in user's own tier row and is **not** multiplied by the seats a plan includes,
  so a team member whose own row is `free` has no allowance (see §18).
- **R-BILL-63** — Consumption is atomic (`INSERT … ON CONFLICT … WHERE usage_count < max_uses`), so
  two concurrent assists cannot both pass the limit. Free accounts get `upgrade_required` (allowance
  0); a used-up account gets `quota_exceeded`; a repeatedly-failing account hits `attempt_cap` at
  `2 × max_uses` attempts; an unreadable store fails closed (`unavailable`).
- **R-BILL-64** — A call that produced nothing usable (upstream error, timeout, unusable answer) is
  **refunded**. The attempt is not, so repeated forced failures cannot farm provider spend.
  Complimentary accounts are never blocked, but their usage and per-call cost are still recorded.
- **R-BILL-91** — Provider-cost guardrails sit outside the per-user allowance and apply to **every**
  account, exempt ones included (details in `takeoff-engine-backend/docs/AI_SPEND_AND_TIMEOUT_GUARDRAILS.md`):
  - a **whole-request deadline** (`OPENROUTER_REQUEST_DEADLINE_MS`, default 45 s) and **token budget**
    (`OPENROUTER_MAX_REQUEST_TOKENS`, default 80 000) shared by every provider call of one assist
    (first call, schema repair, sheet-redirect second pass, verification repair). Each call gets
    `min(OPENROUTER_TIMEOUT_MS, remaining deadline)`; a prompt above the pre-flight cap
    (`AI_MAX_PROMPT_TOKENS`, 32 000 est. tokens) is never sent. A request stopped by these guards is
    refunded and answers `504 AI_PARSE_TIMEOUT` (deadline) or `422 AI_PARSE_BUDGET_EXCEEDED` (budget),
    and is recorded with the `budget_exceeded` event outcome (migration 011), not as a timeout;
  - **deployment-wide estimated-spend caps** (`OPENROUTER_DAILY_SPEND_CAP_USD` default 25,
    `OPENROUTER_MONTHLY_SPEND_CAP_USD` default 200, `0` disables) summed from
    `ai_parse_events.cost_usd` over the UTC day and UTC month. A tripped cap refuses **before** quota
    is reserved (`503 AI_PARSE_SPEND_CAP`, nothing charged, no provider call); an unreadable ledger
    fails closed (`503 AI_DISABLED`);
  - a per-call timeout (default 20 s), an 8 192-token output cap, and a 1 MB response-body read cap.
    Timeouts, provider errors and rate-limit responses are **not** retried; only the bounded
    validation-triggered repair calls (one each) are, and each re-checks the request budget first.
    A failed call still costs provider tokens — those stay in `ai_parse_events` and count against the
    spend caps even though the user's assist is refunded.


---

## 10. Webhooks (Paddle → our state)

`POST /api/webhooks/paddle` is the only path that grants entitlements from Paddle's side.

- **R-BILL-65** — Every delivery must pass signature verification (`paddle-signature`, SDK
  `unmarshal`) and the Paddle IP allowlist (loopback is allowed for local runs; an unavailable
  allowlist answers `503` so Paddle retries; a foreign address answers `403`). A rejected delivery
  changes nothing.
- **R-BILL-66** — The target account is resolved by the **stored subscription link** first; only when
  there is none is a **server-signed** checkout `userId` accepted. An unsigned or foreign-signed
  `customData.userId` is ignored. Events that cannot be linked are acknowledged and dropped.
- **R-BILL-67** — Tier and add-on seats come **only** from the subscription's active line items: the
  highest-ranked known plan wins, seat lines are summed, inactive lines are ignored, an unknown
  product never grants a paid tier, and add-on seats on Starter (or with no plan) count as 0.
- **R-BILL-68** — Statuses handled: `active`, `trialing`, `past_due`, `paused`, `canceled` (a
  `subscription.canceled` without a status still cancels). Any other status is logged and ignored.
- **R-BILL-69** — `canceled` clears plan and seats (R-BILL-50). `past_due`/`paused` record the status
  and clear `cancels_at_period_end`. An `active`/`trialing` event with a known plan sets
  `subscription_tier`, `seat_limit = base + add-ons`, `additional_seats`, and clears the
  scheduled-change fields. A subscription event always clears `has_unlimited_bypass`.
- **R-BILL-70** — **Stale events are discarded**, not applied: an event whose `updated_at` is older
  than the last applied Paddle state is ignored. Plan-changing writes made by the API
  (`applyPlanChange`, `scheduleDowngrade`) stamp `paddle_subscription_updated_at` with their own time,
  so a delayed webhook from a change that has since been replaced (for example the upgrade's own
  `subscription.updated` arriving after a downgrade was scheduled) cannot undo it.
- **R-BILL-71** — An event for a **different** subscription cannot overwrite an account whose current
  subscription is still live (`active`/`trialing`/`past_due`/`paused`). Two parallel subscriptions can
  never both grant entitlements.
- **R-BILL-72** — A webhook for a **scheduled downgrade** (`scheduled_tier` equals the plan now billed
  and the event's period start is before the effective date) is **deferred**: the account keeps the
  plan the customer paid for and the schedule survives until the renewal that starts the new period. A
  plan Paddle bills that differs from the schedule (a change made in Paddle's portal) is applied and
  the schedule cleared. A cancellation always ends the subscription, schedule or not.
- **R-BILL-73** — `transaction.completed` only triggers the payment receipt email. It never changes
  tier, seats, or status: a plan change produces a **partial proration transaction**, so entitlements
  must never be derived from transactions. Receipt plan names come from the transaction items.
- **R-BILL-74** — Applying a webhook is idempotent; replaying the same event changes nothing and
  charges nothing. A database failure returns `500` so Paddle retries instead of dropping the change,
  and internal error details are never echoed to the caller.

---

## 11. Stored state and its invariants

`public.users` billing columns: `subscription_tier`, `subscription_status`,
`paddle_subscription_id`, `paddle_customer_id`, `paddle_subscription_updated_at`,
`subscription_renews_at`, `cancels_at_period_end`, `seat_limit`, `additional_seats`,
`has_unlimited_bypass`, `scheduled_tier`, `scheduled_additional_seats`,
`scheduled_change_effective_at`, `trial_uses_remaining`, `total_exports_count`, `role`.

- **R-BILL-75** — `subscription_status` is one of `active`, `trialing`, `past_due`, `paused`,
  `canceled`, `none`. **Good standing** means `active` or `trialing`. **Live** (Paddle still bills it)
  means `active`, `trialing`, `past_due` or `paused` **and** a `paddle_subscription_id`. Every gate —
  credit meter, credit middleware, template gate, workspace creation, proposals, rate libraries — asks
  `hasPremiumAccess` / `hasPaidSubscription`, and the UI mirrors it in
  `src/core/lib/billing/entitlements.ts`; a gate that hand-rolls its own status check is a bug
  (`tests/core/billing/entitlementGates.guard.test.ts` fails on one).
- **R-BILL-76** — `tier` is `free`, `starter`, `pro`, or `enterprise` (`team` legacy = enterprise).
  Whenever the tier is paid and the account is in good standing,
  `seat_limit = baseSeatsForTier(tier) + additional_seats`, and `additional_seats > 0` only for
  Pro/Enterprise.
- **R-BILL-77** — A scheduled change exists only as the triple (`scheduled_tier`,
  `scheduled_additional_seats`, `scheduled_change_effective_at`) and is cleared by any of: an applied
  plan change, a restore, a cancel, the renewal that applies it, or a webhook that supersedes it.
- **R-BILL-78** — `paddle_subscription_id` identifies the one subscription that may bill the account;
  `paddle_customer_id` is passed to Paddle.js as `pwCustomer`.
- **R-BILL-79** — `organizations.max_seats` mirrors the owner's `seat_limit` and is re-synced on every
  seat or plan change and every applied webhook.
- **R-BILL-80** — The frontend's `hasLiveSubscription` (which chooses between "change plan" and
  "checkout") mirrors the API's live definition exactly (R-BILL-75); a mismatched set would send a
  subscriber to a second checkout.


---

## 12. Concurrency, retries and idempotency

- **R-BILL-81** — Every billing mutation that changes Paddle (`change-plan`, `update-seats`,
  `create-checkout`, `cancel-subscription`, `restore-subscription`, `mock-activate`) runs under the
  **owner billing lock** and the duplicate-submit guard: two changes for one account run one after
  the other, and two identical in-flight requests are coalesced into one Paddle call whose result is
  returned to both. `update-seats` takes the lock itself (it opens a database transaction).
- **R-BILL-82** — A request that disconnects while waiting for the lock releases the lock and changes
  nothing.
- **R-BILL-83** — Two different plan clicks arriving at once are serialized: the second is evaluated
  against the state the first produced. Net effect: at most one charge (the upgrade difference) and
  exactly one plan billed at the end.
- **R-BILL-84** — A retry after a failure is safe in both directions: if the local write failed after
  Paddle succeeded, retrying is free (Paddle already holds the target items, so the no-op update
  charges nothing) and completes the account update; if Paddle failed, nothing was applied and no
  schedule is left behind.
- **R-BILL-85** — Ordering between the API and Paddle's webhooks is tolerated in both directions
  (R-BILL-70): the API's own write and the webhook it triggers converge on the same state, and an
  older event cannot win.

---

## 13. Environments, mock billing and test seams

- **R-BILL-86** — Mock billing (`/billing/mock-activate`, `/billing/mock-webhook`) is available only
  when **all** of these hold: `NODE_ENV !== production`, `PADDLE_ENVIRONMENT !== production`, the
  process is not on a deployed host (`RENDER` / `RENDER_EXTERNAL_URL` absent), and `CLIENT_URL` is a
  loopback address. Any production signal disables it (it fails closed).
- **R-BILL-87** — Mock activation never touches Paddle: it records the requested tier and seats
  locally, leaves `paddle_subscription_id` as it was, and never sets `has_unlimited_bypass`.
  Downgrades through it are scheduled, not applied. It must never be used as a billing workaround on
  an account Paddle is charging.
- **R-BILL-88** — Mock webhook simulation requires an admin and the same environment guard; it only
  toggles bypass/tier locally.
- **R-BILL-89** — `POST /api/billing/downgrade-preview` is read-only: for a Starter downgrade it
  reports the blocker (members or paid seats), for Pro it reports the excess seats at the catalog
  seat rate for both intervals. It never calls Paddle and never writes.
- **R-BILL-90** — `paddleConfig` is resolved once from the environment. Changing a price ID is a
  deployment change (the catalog cache is keyed on the IDs), never a runtime toggle.


---

## 14. Edge-case catalogue

Each row is a required behaviour. The rule column points at the reasoning above.

| # | Situation | Required behaviour | Rule |
| ---: | --- | --- | --- |
| 1 | Free account buys a plan | Checkout only; Paddle charges the first period once | R-BILL-15–20 |
| 2 | Double-click on "Buy" | One checkout session; the same parameters returned to both clicks | R-BILL-20a, 81 |
| 3 | Subscriber clicks "Buy" again (other tab, stale UI, deep link) | `409 SUBSCRIPTION_EXISTS`; nothing charged; existing subscription untouched | R-BILL-17 |
| 4 | Subscriber with a scheduled cancellation tries to buy | Still live → `409 SUBSCRIPTION_EXISTS`; restore or wait | R-BILL-17, 48 |
| 5 | Canceled (ended) subscriber buys again | Allowed; new subscription links to the account; the old one stays ended | R-BILL-18 |
| 6 | `past_due` subscriber tries to buy | Still live → refused; update the payment method first | R-BILL-17 |
| 7 | Upgrade | Prorated difference charged now; new plan and seats apply immediately; old plan line removed | R-BILL-21–24 |
| 8 | Upgrade on an annual subscription | Annual price of the target plan; never a monthly line | R-BILL-23 |
| 9 | Upgrade Pro (5 seats) → Enterprise | Only Enterprise is billed; the 2 paid seats stop being billed because 8 are included | R-BILL-25 |
| 10 | Upgrade Starter → Pro | Single Pro line; no seat line unless add-ons were requested | R-BILL-22 |
| 11 | Upgrade with a downgrade pending | Restore the paid-for plan (`do_not_bill`), then prorate; schedule cleared | R-BILL-26 |
| 12 | Choose the plan already held | `409 PLAN_UNCHANGED`, no Paddle call | §4.1 |
| 13 | Choose the plan already held while a downgrade is scheduled | Downgrade canceled, no charge | R-BILL-27 |
| 14 | Downgrade | Nothing charged or credited now; lower plan from the next renewal; current plan kept | R-BILL-28, 29 |
| 15 | Downgrade Enterprise (5 occupied seats) → Pro | Pro + 2 seats scheduled; the 2 are what the team needs | R-BILL-30 |
| 16 | Downgrade to Starter with members or paid seats | Blocked with `SEAT_REDUCTION_BLOCKED` and the count; nothing changes | R-BILL-05 |
| 17 | Downgrade, then a deeper downgrade before the renewal | Schedule re-pointed; still no charge | R-BILL-31 |
| 18 | Downgrade at the renewal date | One charge for the scheduled plan (+ scheduled seats); account moves | R-BILL-32 |
| 19 | Upgrade → downgrade → upgrade in one period | One plan billed at each step; totals equal the elapsed/remaining split | R-BILL-33–35 |
| 20 | Two different plan clicks at once | Serialized; one upgrade charge; one plan billed | R-BILL-83 |
| 21 | Upgrade whose local write fails | `500`; Paddle bills the new plan; the retry is free and completes the account update | R-BILL-24, 84 |
| 22 | Upgrade whose payment is declined | `402 PLAN_CHANGE_NOT_BILLED`; nothing applied; still on the old plan | §4.1 |
| 23 | Downgrade Paddle rejects | `502 PLAN_CHANGE_NOT_CONFIRMED`; the previous schedule is restored | §4.1 |
| 24 | Paddle subscription already bills two plan lines | Any plan change or seat change heals it to one plan | R-BILL-40 |
| 25 | Subscription bills a legacy **and** a current price for the same plan | One line kept (highest ranked); the duplicate stops being billed | R-BILL-40 |
| 26 | Add seats | Prorated charge now; seats granted only after Paddle confirms | R-BILL-41 |
| 27 | Add seats, card declined | `402 SEAT_CHANGE_NOT_BILLED`; no seats granted | R-BILL-41 |
| 28 | Remove seats below occupied seats | `400 SEAT_REDUCTION_BLOCKED`; remove members or revoke invitations first | R-BILL-42 |
| 29 | Remove seats to the identical count | `200` no-op, no Paddle call | R-BILL-42 |
| 30 | Change seats while a downgrade is scheduled | `409 PLAN_CHANGE_SCHEDULED`; Paddle untouched | R-BILL-39 |
| 31 | Change seats while a cancellation is scheduled | Allowed if in good standing (the subscription is still live) | R-BILL-48 |
| 32 | Change seats on a `past_due`/`paused` subscription | `402 SUBSCRIPTION_NOT_ACTIVE` | R-BILL-38 |
| 33 | Change seats on Starter or Free | `400 SEAT_MANAGEMENT_NOT_ALLOWED` | §1.2 |
| 34 | Complimentary account changes seats | Allowed; no Paddle call | R-BILL-38, 57 |
| 35 | Complimentary account opens checkout or changes plan | `400 isExempt: true` | R-BILL-16, 57 |
| 36 | Seat change succeeds in Paddle, DB fails | `500`; the subscription webhook reconciles seats and workspaces | R-BILL-43 |
| 37 | Cancel | Active until period end, no further charge, no pro-rata refund, email sent | R-BILL-46 |
| 38 | Cancel twice | `200 alreadyCanceled`; no Paddle call, no second email | R-BILL-47 |
| 39 | Cancellation Paddle does not confirm | `502`; the cancellation is **not** recorded | R-BILL-47 |
| 40 | Restore a scheduled cancellation | Paddle schedule cleared, flags cleared, email sent | R-BILL-49 |
| 41 | Restore on a `past_due` / `canceled` account | `409 NOTHING_TO_RESTORE` | R-BILL-49 |
| 42 | Plan change while a cancellation is scheduled | `409 CANCELLATION_SCHEDULED` | R-BILL-48 |
| 43 | Renewal payment fails | `past_due`: entitlement drops to 1 seat, invites blocked, plan change blocked | R-BILL-50 |
| 44 | Subscription canceled by Paddle | Tier free, 1 seat, 0 add-ons, schedule cleared, workspace caps synced to 1 | R-BILL-50 |
| 45 | Free-plan export with credits left | One credit consumed; export proceeds | R-BILL-53 |
| 46 | Free-plan export with 0 credits | `403 TRIAL_EXHAUSTED`; export blocked | R-BILL-54 |
| 47 | Credit spent on a Pro-only template | Template check runs first → `403 FORBIDDEN_TIER_FEATURE`, credit untouched | R-BILL-55 |
| 48 | Paid subscriber exports | No credits consumed; the export counter increments | R-BILL-54 |
| 49 | Lapsed subscriber exports | Falls back to remaining credits, then `403 TRIAL_EXHAUSTED` | R-BILL-56 |
| 50 | Promo code redeemed twice (or concurrently) | Refused as already redeemed; nothing granted twice | R-BILL-60 |
| 51 | Promo code expired / inactive / exhausted | Refused with a specific message; nothing changed | R-BILL-60 |
| 52 | VIP code redeemed on a paying account | Access granted locally; the Paddle subscription is untouched | R-BILL-61 |
| 53 | Webhook with a forged signature or from a foreign IP | `400` / `403`; nothing changes | R-BILL-65 |
| 54 | Webhook with browser-edited custom data | Only billed items count; no extra tier or seats | R-BILL-02, 67 |
| 55 | Webhook for an unknown product | No tier/seat change; no default to a paid plan | R-BILL-67 |
| 56 | Webhook for a scheduled downgrade, mid-period | Deferred: the current plan and the schedule survive | R-BILL-72 |
| 57 | Renewal webhook at the period boundary | The scheduled downgrade applies; the schedule is cleared | R-BILL-72 |
| 58 | Plan changed in Paddle's portal | Paddle's billed plan wins; the local schedule is cleared | R-BILL-72 |
| 59 | Webhook replayed by Paddle | Idempotent; no charge, no double grant | R-BILL-74 |
| 60 | Delayed old-plan webhook after a change | Discarded as stale; the newer plan stays | R-BILL-70 |
| 61 | Second subscription's webhook while one is live | Refused; the live subscription keeps the account | R-BILL-71 |
| 62 | `transaction.completed` for a proration | Receipt email only; entitlements unchanged | R-BILL-73 |
| 63 | Webhook DB failure | `500` so Paddle retries; no silent drop | R-BILL-74 |
| 64 | Catalog price deactivated or misconfigured | Pricing `503`; no purchase or change is priced from a guess | R-BILL-10, 11 |
| 65 | AI allowance used up mid-month | `quota_exceeded` until the 1st (UTC) or a plan change raises the allowance | R-BILL-62, 63 |
| 66 | AI call returns unusable output | The use is refunded; the attempt still counts | R-BILL-64 |
| 67 | Free account asks for the AI assistant | `upgrade_required` (allowance is 0) | R-BILL-62 |
| 68 | Production process with mock endpoints called | `403`; mock billing is local-only | R-BILL-86 |
| 69 | Anonymous or cross-account request to a billing endpoint | `401`/`403`; no Paddle call, no state change | §4.1, §12 |
| 70 | Seat count arrives as a string, float, or negative | `400` before any Paddle call | R-BILL-14 |
| 71 | Subscription status is `trialing` | Good standing: plan, seats, credits, Pro templates, workspaces, and plan changes all work; it is still billed | R-BILL-75 |
| 72 | Plan changed in the Paddle portal while an upgrade is in flight | Both converge on one plan; the newest Paddle state wins | R-BILL-70, 85 |
| 73 | Account deletes their profile while owning a paid subscription | Paddle subscription is cancelled and the seat freed; blocked while the workspace has other active members | `docs/ORGANIZATIONS_SEATS_ROLES.md` |
| 74 | A lapsed (`past_due`/`paused`/`canceled`) plan asks for a Pro template, workspace, proposal or unlimited rate libraries | Refused exactly like a Free account (the old tier column grants nothing) | §1.2 |
| 75 | A Starter subscriber creates custom rate libraries | Two are allowed; the third is refused (Starter is not unlimited) | §1.2 |
| 76 | Two exports at once with one credit left | One is allowed and spends the credit; the other is refused (single guarded `UPDATE`) | R-BILL-53 |
| 77 | A legacy `team` subscriber picks Pro | Treated as a downgrade (Team ranks as Enterprise), scheduled for renewal — not an upgrade | R-BILL-40, §18 |
| 78 | A returning subscriber opens `/onboarding` and picks a plan | The picker calls `change-plan`; no checkout is opened | R-BILL-17, §18 |
| 79 | Deployment AI spend reaches the daily or monthly cap | `503 AI_PARSE_SPEND_CAP` before quota is reserved; no provider call; exempt accounts refused too; resets when the UTC day/month rolls over | R-BILL-91 |
| 80 | One assist would exceed the request deadline or token budget | Remaining provider calls are skipped; the assist is refunded; `504 AI_PARSE_TIMEOUT` / `422 AI_PARSE_BUDGET_EXCEEDED`; `budget_exceeded` event row | R-BILL-91, 64 |


---

## 15. Alignment with the published Refund Policy

The Refund Policy (rendered at `/refund`; copy in `src/lang/en.json` → `core.refundPolicy`) states, and
this system implements:

| Policy statement | Implemented by |
| --- | --- |
| Cancel any time; access continues to the end of the paid period; no pro-rata refund | R-BILL-46 (cancel at period end, no credit) |
| 14-day refund guarantee for the **first** purchase only, not for renewals, upgrades, downgrades, or plan changes | Refunds are handled by Paddle support; no code path issues a refund (R-BILL-04) |
| Upgrades: the difference is prorated for the remainder of the period and charged immediately | R-BILL-21, 26 |
| Downgrades: effective at the next billing cycle, no partial refund or credit for the current period | R-BILL-28, 29 |
| Seat limits and feature access adjust immediately when a plan change takes effect | R-BILL-24, 25, 41 |
| Renewals are non-refundable; a declined payment may suspend the subscription | R-BILL-50, 54 |
| One-time purchases and usage beyond plan limits are non-refundable | AI allowance is included per plan; no overage billing exists (R-BILL-62) |

---

## 16. Where each rule lives

| Area | Source | Tests |
| --- | --- | --- |
| Plan-change / seat-change rules, charge maths | `takeoff-engine-backend/src/core/services/seatBilling.service.ts`, `billingSeatPolicy.ts` | `tests/core/billing/planChangeBilling.test.ts` (simulated Paddle + customer ledger), `tests/core/billing/seatBilling.service.test.ts`, `tests/core/routes/billing.planChange.routes.test.ts`, `tests/core/routes/billing.seats.routes.test.ts` |
| Billing routes, guards, locks | `src/core/routes/billing.routes.ts` | same route tests |
| Webhook → account state | `src/core/routes/webhooks.routes.ts`, `seatBilling.service.ts` | `tests/core/routes/webhooks.routes.test.ts` |
| Timestamp / staleness guarantees | `src/core/models/user.model.ts` | `tests/core/billing/planChangeTimestamp.guard.test.ts` |
| Pricing catalog and money maths | `src/core/services/pricingCatalog.service.ts`, `catalogAmounts.service.ts` | `tests/core/billing/pricingCatalog.test.ts`, `catalogAmounts.test.ts` |
| Seats / tier limits | `src/core/models/tierLimits.model.ts`, `organizationSeatCapacity.ts`, `organizationPolicy.ts` | `tests/core/billing/tierLimits.test.ts`, `tests/core/organizations/*`, `tests/core/routes/organizationSeats.routes.test.ts` |
| Trial credits | `src/core/models/user.model.ts` (`consumeUsageCredit`), `usageMetering.ts`, `roleAuth.ts` | `tests/core/billing/trialCredits.test.ts`, `tests/core/security/middlewareAuthAndUsage.test.ts` |
| Paid-plan gates (one definition) | `src/core/services/seatBilling.service.ts` (`hasPaidSubscription`, `hasPremiumAccess`, `canRecordExport`), `organizationPolicy.ts`, `serverTemplateRegistry.ts`, `proposals.routes.ts`, `rates.routes.ts` | `tests/core/billing/accessEntitlements.test.ts`, `tests/core/billing/entitlementGates.guard.test.ts`, `tests/product/documents/documentTemplateAuthorization.test.ts` |
| Read/self-service billing routes | `src/core/routes/billing.routes.ts` (`/subscription-details`, `/customer-portal`, `/redeem-code`) | `tests/core/routes/billing.account.routes.test.ts` |
| Promo codes | `src/core/models/promoCode.model.ts` | `tests/core/billing/promoRedemption.test.ts` |
| AI allowance | `src/product/models/aiParseQuota.model.ts` | `tests/product/ai/aiParseQuota.test.ts` |
| AI spend/timeout guardrails | `src/product/services/aiRequestBudget.ts`, `aiParseAssist.service.ts`, `aiParseQuota.model.ts` (`readAiSpendUsd`, `evaluateSpendCap`) | `tests/product/ai/aiRequestBudget.test.ts`, `tests/product/ai/aiAssistFlow.test.ts` |
| Frontend live-subscription check, paid-plan entitlements and price display | `src/core/lib/billing/entitlements.ts`, `billing.ts`, `components/billing/UpgradeModal.tsx`, `components/billing/PlanOnboardingPage.tsx`, `components/context/PricingContext` | `tests/core/billing/liveSubscription.vitest.ts`, `tests/core/billing/entitlements.vitest.ts`, `tests/core/billing/planOnboardingFlow.vitest.tsx`, `tests/core/billing/frontendBillingAndPayments.test.ts`, `tests/core/billing/catalogPricing.vitest.tsx` |
| End-to-end Paddle sandbox | — | `takeoff-engine/tests/qa/core/billing/planChanges.spec.ts`, `subscriptionCheckout.spec.ts`, `subscriptionCancellation.spec.ts`, `tests/qa/core/teams/seatBilling.spec.ts`, `tests/qa/core/teams/teamBillingChanges.spec.ts` |


---

## 17. Checklist for any billing change

1. Does the change keep **one plan line** on the Paddle subscription, quantity 1, on one interval?
2. Does every charge correspond to the plan the customer is on, prorated to the period — never the
   sum of two plans, never a full price on an upgrade?
3. Are amounts still read from the Paddle catalog (no hardcoded price anywhere, including tests)?
4. Are the guards intact (mode / seat / state / interval validation, live-subscription refusal,
   exemptions, scheduled-change collisions), and is every new failure path a `4xx` that changes
   nothing?
5. Is the Paddle call still made **before** the local write for anything that charges money?
6. Is the mutation still under the owner lock + duplicate-submit guard, and idempotent on retry?
7. Does the webhook still derive entitlements from billed items only and discard stale events?
8. Are `seat_limit`, `additional_seats`, `organizations.max_seats` and the scheduled-change fields
   left consistent afterwards?
9. Has `tests/core/billing/planChangeBilling.test.ts` been extended with the new sequence, and do the
   full suites pass (`npm run typecheck; npm run lint; npm test` in both apps, plus
   `npm run test:unit` in the frontend)?
10. Was `APP_VERSION` bumped per `AGENTS.md`?


---

## 18. Known quirks and open questions

- **AI allowance naming vs behaviour** — `subscription_tier_limits.ai_parse_uses_per_seat` is named
  per seat (migration `010_raise_ai_parse_limits.sql` reads "per seat (= per user)"), but the cap is
  applied to the signed-in user's own row, never multiplied by the seats a plan includes — and a team
  member whose own row is `free` has 0. Decide whether the allowance should follow the workspace
  owner's plan for members, then make the code, this document, and the tests agree (R-BILL-62).
- **Seats while a downgrade is scheduled** — a downgrade records `scheduled_additional_seats`, but
  seat changes are refused while it is scheduled (R-BILL-39), so a team that wants to scale before the
  renewal must cancel the downgrade, scale, then downgrade again.
- **`team` tier alias** — `team` is treated as Enterprise everywhere (`TIER_RANK`, `PAID_TIERS`,
  workspace eligibility, MRR); `normalizeTier` still does not accept `team` as a checkout or
  plan-change *target*, so it stays a read-only legacy value that rewards the same as Enterprise.
- **Export credits require the database pool** — the credit spend is one guarded `UPDATE` through
  `query()` (the same pool `applyPaddleSubscriptionState` and promo redemption use), so an
  environment without `DATABASE_URL` cannot record exports. That is deliberate: a read-then-write
  through the Supabase REST client would let two exports claim the same last credit.
- **One definition of "paid right now"** — `hasPremiumAccess` / `hasPaidSubscription` (API) and
  `hasFullAccess` / `hasPaidPlan` / `hasTierAccess` (UI) are the only places that decide it; the
  gate guard test fails if a route or component reintroduces its own status comparison.
- **Onboarding picker for returning subscribers** — `/onboarding` now sends a live subscriber
  through `change-plan`; any other screen that offers plans must do the same (use `planActionFor` /
  `hasLiveSubscription`) or it will hit `409 SUBSCRIPTION_EXISTS`.
- **Proration rounding** — Paddle computes the amount. The simulation tests round prorated values to
  the currency's minor unit, so a 1-unit rounding difference between simulated and reported amounts
  is expected and asserted with a tolerance of 1 (`PLANBILL-001`).
- **Price changes** — the API caches the catalog for 5 minutes and Paddle applies new prices to new
  billing periods; a mid-cycle price change does not change what a customer was charged for the period
  they already paid for.

