import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { formatMarkupLine, formatMarkupBasisNote } from '../../../src/product/lib/markupFormatting.ts';

/** The English helper copy the engine's standard (non-compounded) markups are displayed with. */
const PERCENT_BASIS = '{{pct}}% of the total direct cost (line items + mobilization + misc) before markups are applied';
const BASIS_NOTE =
  'Overhead, contingency and profit are each calculated against the total direct cost — line items (material + labor) + mobilization + misc — not compounded on each other or on the final total.';

describe('Markup formatting helper', () => {
  const mockT = (key: string, params: Record<string, string | number> = {}) => {
    if (key === 'product.markup.percentBasis') {
      return PERCENT_BASIS.replace('{{pct}}', String(params.pct));
    }
    if (key === 'product.markup.markupBasisNote') {
      return BASIS_NOTE;
    }
    return key;
  };

  it('formats a percentage-based markup with the dollar amount and total-direct-cost basis', () => {
    assert.strictEqual(
      formatMarkupLine('Overhead', 1234, 10, mockT),
      'Overhead: $1,234.00 (10% of the total direct cost (line items + mobilization + misc) before markups are applied)'
    );
  });

  it('keeps fixed amounts as plain dollars without percent wording', () => {
    assert.strictEqual(
      formatMarkupLine('Overhead', 500, 10, mockT, true),
      'Overhead: $500.00'
    );
  });

  it('provides the non-compounded total-direct-cost note', () => {
    assert.strictEqual(formatMarkupBasisNote(mockT), BASIS_NOTE);
  });

  it('falls back to the same English copy when no translator is supplied', () => {
    assert.strictEqual(
      formatMarkupLine('Profit', 15270.99, 12, null),
      'Profit: $15,270.99 (12% of the total direct cost (line items + mobilization + misc) before markups are applied)'
    );
    assert.strictEqual(formatMarkupBasisNote(null), BASIS_NOTE);
  });

  it('keeps the displayed en.json copy aligned with the engine math', () => {
    const en = JSON.parse(fs.readFileSync(new URL('../../../src/lang/en.json', import.meta.url), 'utf8'));
    const markup = en.product.markup as { percentBasis: string; markupBasisNote: string };

    assert.strictEqual(markup.percentBasis, PERCENT_BASIS);
    assert.strictEqual(markup.markupBasisNote, BASIS_NOTE);
    // The copy must name every component the engine charges markups against: line items, the
    // mobilization allowance and the miscellaneous fees, on the total direct cost, non-compounded.
    assert.match(markup.percentBasis, /total direct cost/i);
    assert.match(markup.percentBasis, /mobilization/i);
    assert.match(markup.percentBasis, /misc/i);
    assert.match(markup.markupBasisNote, /not compounded/i);
  });
});
