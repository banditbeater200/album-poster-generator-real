import { describe, expect, it } from 'vitest';
import { dpiLevel, effectiveDpi, pixelsFor } from '../src/lib/dpi';

describe('DPI', () => {
  it('is pixels divided by printed inches', () => {
    expect(effectiveDpi(3000, 254)).toBeCloseTo(300); // 254 mm = 10 in
    expect(effectiveDpi(1200, 25.4)).toBeCloseTo(1200);
    expect(effectiveDpi(4000, 385)).toBeCloseTo(263.9, 1);
    expect(effectiveDpi(0, 100)).toBe(0);
  });
  it('levels: green ≥200, yellow 150–199, red <150', () => {
    expect(dpiLevel(200)).toBe('good');
    expect(dpiLevel(199.6)).toBe('good'); // rounds to 200
    expect(dpiLevel(199)).toBe('ok');
    expect(dpiLevel(150)).toBe('ok');
    expect(dpiLevel(149)).toBe('bad');
  });
  it('pixelsFor is the inverse', () => {
    expect(pixelsFor(300, 254)).toBe(3000);
  });
});
