import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_FACES } from '../src/config/fonts';
import { FontRegistry } from '../src/lib/fonts';

let registry: FontRegistry | null = null;

/** Loads the real TTF files the app ships, so tests measure exactly what prints. */
export function testFonts(): FontRegistry {
  if (!registry) {
    registry = new FontRegistry();
    for (const face of ALL_FACES) {
      registry.add(face, new Uint8Array(readFileSync(join(__dirname, '..', 'public', 'fonts', `${face}.ttf`))));
    }
  }
  return registry;
}

export function longTracks(n: number): { title: string; durationMs: number }[] {
  const names = [
    'One More Time',
    'The Incredibly Long Song Title That Goes On And On (Extended Club Version)',
    'Interlude',
    'Something About Us Featuring Many Guests And A Very Long Subtitle Indeed',
    'Ω',
    'Harder, Better, Faster, Stronger',
  ];
  return Array.from({ length: n }, (_, i) => ({ title: `${names[i % names.length]} ${i + 1}`, durationMs: 200000 + i * 7000 }));
}
