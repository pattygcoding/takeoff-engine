/**
 * Core AI-Assisted Import Allowances
 *
 * Advertised per seat, per UTC calendar month. These mirror the enforced entitlement in
 * `subscription_tier_limits.ai_parse_uses_per_seat` (seeded by `sql/008_add_ai_parse_quota.sql`,
 * raised by `sql/010_raise_ai_parse_limits.sql`) and the backend fallback in
 * `core/models/tierLimits.model.ts`. Keep all three in step when a cap changes.
 */

/** AI-assisted spreadsheet imports included per seat each month on the Starter plan. */
export const STARTER_AI_ASSISTS = 50;

/** AI-assisted spreadsheet imports included per seat each month on the Pro plan. */
export const PRO_AI_ASSISTS = 150;

/** AI-assisted spreadsheet imports included per seat each month on the Enterprise plan. */
export const ENTERPRISE_AI_ASSISTS = 400;
