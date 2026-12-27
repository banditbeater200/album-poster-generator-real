import { useEffect, useRef } from 'react';
import { facesOf, FONT_PAIRS } from '../config/fonts';
import { fontRegistry, loadFaces } from '../lib/fonts';

/** The font choices, each shown in its own font. A font is downloaded when its row comes into view. */
export function FontList({ value, onPick }: { value: string; onPick: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const rows = [...(box.current?.children ?? [])] as HTMLElement[];
    const load = (row: HTMLElement) => {
      const pair = FONT_PAIRS.find((f) => f.id === row.dataset.font);
      // a failed download only means the row keeps the standard font
      if (pair) loadFaces(fontRegistry, facesOf(pair)).catch(() => undefined);
    };
    if (typeof IntersectionObserver === 'undefined') {
      rows.forEach(load);
      return;
    }
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        seen.unobserve(e.target);
        load(e.target as HTMLElement);
      }
    });
    rows.forEach((r) => seen.observe(r));
    return () => seen.disconnect();
  }, []);
  return (
    <div className="fonts" ref={box}>
      {FONT_PAIRS.map((f) => (
        <button
          key={f.id}
          type="button"
          data-font={f.id}
          className={`font-opt ${value === f.id ? 'on' : ''}`}
          aria-pressed={value === f.id}
          onClick={() => onPick(f.id)}
        >
          <span style={{ fontFamily: `"${f.title}", system-ui` }} className="font-title">
            Discovery
          </span>
          <span style={{ fontFamily: `"${f.body}", system-ui` }} className="font-body">
            {f.label}
          </span>
        </button>
      ))}
    </div>
  );
}
