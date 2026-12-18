type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

/** Values accepted by the currency formatter. */
type CurrencyInput = number | string | null | undefined;

function formatCurrency(value: CurrencyInput): string {
  return (Number(value) || 0).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  });
}

export function formatMarkupLine(
  label: string,
  amount: number | string | null | undefined,
  pct: number | string | null | undefined,
  t: TranslateFn | null = null,
  isFixed = false,
): string {
  const normalizedPct = Number(pct ?? 0) || 0;
  const normalizedAmount = Number(amount) || 0;

  if (isFixed) {
    return `${label}: ${formatCurrency(normalizedAmount)}`;
  }

  const basisText = t
    ? t('product.markup.percentBasis', { pct: normalizedPct })
    : `${normalizedPct}% of the total direct cost (line items + mobilization + misc) before markups are applied`;

  return `${label}: ${formatCurrency(normalizedAmount)} (${basisText})`;
}

export function formatMarkupBasisNote(t: TranslateFn | null = null): string {
  return t
    ? t('product.markup.markupBasisNote')
    : 'Overhead, contingency and profit are each calculated against the total direct cost — line items (material + labor) + mobilization + misc — not compounded on each other or on the final total.';
}
