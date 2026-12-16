import { describe, expect, it } from 'vitest';
import { DEFAULT_DESIGN } from '../src/lib/model';
import { type KeyValue, normalizeProject, PROJECTS_KEY, readProjects, upsertProject, writeProjects } from '../src/lib/projects';
import { applyStyle, readStyles, STYLE_FIELDS, styleFrom, writeStyles } from '../src/lib/styles';

const kv = (): KeyValue & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};

describe('saved posters', () => {
  it('round-trips through storage and fills missing fields', () => {
    const s = kv();
    const p = normalizeProject({ id: 'a', album: { title: 'Discovery', artist: 'Daft Punk' } as never });
    expect(p.album.tracks).toEqual([]);
    expect(p.design).toEqual(DEFAULT_DESIGN);
    writeProjects(s, [p]);
    expect(readProjects(s)).toEqual([p]);
  });

  it('survives corrupt storage', () => {
    const s = kv();
    s.setItem(PROJECTS_KEY, '{not json');
    expect(readProjects(s)).toEqual([]);
    s.setItem(PROJECTS_KEY, JSON.stringify([{ nope: 1 }, { id: 'x' }]));
    expect(readProjects(s).map((p) => p.id)).toEqual(['x']);
  });

  it('upsert replaces in place and appends new ones', () => {
    const a = normalizeProject({ id: 'a' });
    const b = normalizeProject({ id: 'b' });
    const a2 = { ...a, updatedAt: 1 };
    expect(upsertProject([a, b], a2).map((p) => p.updatedAt)).toEqual([1, b.updatedAt]);
    expect(upsertProject([a], b).map((p) => p.id)).toEqual(['a', 'b']);
  });
});

describe('series styles', () => {
  it('captures and re-applies template, font, size, margins and title options', () => {
    const d = { ...DEFAULT_DESIGN, templateId: 'dark', fontPairId: 'bebas', sizeId: 'custom', customWidthCm: 42, bleedMm: 5, removeFeat: true };
    const style = styleFrom(d, 'Living room', 's1');
    for (const k of STYLE_FIELDS) expect(style[k]).toEqual(d[k]);
    const applied = applyStyle(DEFAULT_DESIGN, style);
    expect(applied).toEqual(d);
  });

  it('round-trips through storage', () => {
    const s = kv();
    const st = styleFrom(DEFAULT_DESIGN, 'A', 'id1');
    writeStyles(s, [st]);
    expect(readStyles(s)).toEqual([st]);
  });
});

describe('ready-made styles', () => {
  it('has one per layout plus Spotify variants, all with unique ready: ids', async () => {
    const { READY_STYLES, isReadyStyle } = await import('../src/lib/styles');
    const { LAYOUTS } = await import('../src/config/layouts');
    const ids = READY_STYLES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(isReadyStyle)).toBe(true);
    for (const l of LAYOUTS) expect(READY_STYLES.some((s) => s.layoutId === l.id)).toBe(true);
    expect(READY_STYLES.filter((s) => s.layoutId === 'spotify').map((s) => s.sfBackground)).toEqual(['blur', 'full', 'fade', 'solid']);
  });

  it('changes the look but never the paper size or margins', async () => {
    const { READY_STYLES, applyStyle } = await import('../src/lib/styles');
    const { DEFAULT_DESIGN } = await import('../src/lib/model');
    const mine = { ...DEFAULT_DESIGN, sizeId: 'a4', customWidthCm: 21, customHeightCm: 29.7, bleedMm: 5, safeMm: 15, advisory: true };
    const out = applyStyle(mine, READY_STYLES.find((s) => s.id === 'ready:spotify-full')!);
    expect(out.layoutId).toBe('spotify');
    expect(out.sfBackground).toBe('full');
    expect([out.sizeId, out.customWidthCm, out.customHeightCm, out.bleedMm, out.safeMm, out.advisory]).toEqual(['a4', 21, 29.7, 5, 15, true]);
  });
});
