export interface SearchResult {
  source: 'itunes' | 'musicbrainz';
  id: string;
  title: string;
  artist: string;
  year?: string;
  trackCount?: number;
  type?: string;
  thumbUrl?: string;
}
