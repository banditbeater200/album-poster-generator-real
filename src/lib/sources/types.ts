export interface SearchResult {
  source: 'itunes' | 'musicbrainz';
  id: string;
  title: string;
  artist: string;
  year?: string;
  trackCount?: number;
  type?: string;
  /** a single, not an album or EP */
  single?: boolean;
  thumbUrl?: string;
}
