import { describe, expect, it } from 'vitest';
import { parseNumber } from '../src/components/NumberField';
import { resolveTheme } from '../src/lib/theme';

describe('number boxes', () => {
  it('accepts dot and comma decimals', () => {
    expect(parseNumber('3')).toBe(3);
    expect(parseNumber('3.5')).toBe(3.5);
    expect(parseNumber('3,5')).toBe(3.5);
    expect(parseNumber(' 10 ')).toBe(10);
    expect(parseNumber('.5')).toBe(0.5);
  });

  it('treats an empty or half-typed box as "no value yet" instead of forcing a number', () => {
    for (const t of ['', ' ', '.', '-', 'abc', '3mm', '1.2.3']) expect(parseNumber(t)).toBeNull();
  });
});

describe('theme', () => {
  it('auto follows the system, otherwise the choice wins', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});
