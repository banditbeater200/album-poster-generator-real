import { describe, expect, it } from 'vitest';
import { cleanTitle, exportFileName, formatReleaseDate, labelFromCopyright, parseDuration, removeFeat } from '../src/lib/text';
import { fileNameFor } from '../src/lib/poster';
import { DEFAULT_DESIGN, EMPTY_ALBUM } from '../src/lib/model';

describe('clean titles', () => {
  it.each([
    ['Abbey Road (Remastered 2019)', 'Abbey Road'],
    ['Rumours (Super Deluxe)', 'Rumours'],
    ['Let It Be - Remastered 2009', 'Let It Be'],
    ['Nevermind - Deluxe Edition', 'Nevermind'],
    ['OK Computer [Collector’s Edition]', 'OK Computer'],
    ['Pet Sounds (Mono & Stereo)', 'Pet Sounds'],
    ['Here Comes the Sun - 2019 Mix', 'Here Comes the Sun - 2019 Mix'],
    ['Alive (Live at Wembley)', 'Alive (Live at Wembley)'],
    ['Discovery', 'Discovery'],
    ['(Remastered)', '(Remastered)'],
  ])('%s → %s', (input, out) => expect(cleanTitle(input)).toBe(out));

  it.each([
    ['Get Lucky (feat. Pharrell Williams & Nile Rodgers)', 'Get Lucky'],
    ['Song [ft. Someone]', 'Song'],
    ['Track feat. X', 'Track'],
    ['Featuring Nobody', 'Featuring Nobody'],
  ])('removeFeat %s → %s', (input, out) => expect(removeFeat(input)).toBe(out));

  it('keeps feat. when only cleaning', () => {
    expect(cleanTitle('Get Lucky (feat. Pharrell Williams) [Remastered]')).toBe('Get Lucky (feat. Pharrell Williams)');
  });
});

describe('formatting', () => {
  it('release dates', () => {
    expect(formatReleaseDate('2001-03-12')).toBe('12 March 2001');
    expect(formatReleaseDate('2001-03')).toBe('March 2001');
    expect(formatReleaseDate('2001')).toBe('2001');
  });
  it('durations', () => {
    expect(parseDuration('5:20')).toBe(320000);
    expect(parseDuration('1:02:03')).toBe(3723000);
    expect(parseDuration('abc')).toBeUndefined();
  });
  it('labels from copyright lines', () => {
    expect(labelFromCopyright('℗ 2001 Daft Life Limited')).toBe('Daft Life Limited');
    expect(labelFromCopyright('℗ 2013 Columbia Records, a Division of Sony Music Entertainment')).toBe(
      'Columbia Records, a Division of Sony Music Entertainment',
    );
  });
  it('file names: "Artist - Album - 50x70cm.pdf"', () => {
    expect(exportFileName('Daft Punk', 'Discovery', '50x70cm', 'pdf')).toBe('Daft Punk - Discovery - 50x70cm.pdf');
    expect(exportFileName('AC/DC', 'Back: In Black?', '30x40cm', 'pdf')).toBe('ACDC - Back In Black - 30x40cm.pdf');
    const album = { ...EMPTY_ALBUM, artist: 'Daft Punk', title: 'Discovery (Remastered)' };
    expect(fileNameFor(album, { ...DEFAULT_DESIGN, sizeId: 'A4' }, 'pdf')).toBe('Daft Punk - Discovery - 21x29.7cm.pdf');
    expect(fileNameFor(album, DEFAULT_DESIGN, 'pdf')).toBe('Daft Punk - Discovery - 50x70cm.pdf');
  });
});
