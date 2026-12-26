// Pure song helpers: Apple's public song search (no key needed) and its response. No network here.

export type Song = { id: number; title: string; artist: string; art: string; preview: string; link: string };

/** `locale` is what Azure listens for; `start` is searched when the learner has not typed anything. */
export const LANGUAGES = [
  { title: 'Hindi', locale: 'hi-IN', start: 'Arijit Singh' },
  { title: 'English', locale: 'en-US', start: 'Ed Sheeran' },
];
export type Language = (typeof LANGUAGES)[number];

export const searchUrl = (query: string) =>
  `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&country=IN&media=music&entity=song&limit=15`;

/** Songs without a preview are dropped: there would be nothing to hear. */
export const parseSongs = (json: any): Song[] =>
  (Array.isArray(json?.results) ? json.results : [])
    .filter((r: any) => r?.trackId && r.trackName && r.previewUrl)
    .map((r: any) => ({
      id: r.trackId,
      title: String(r.trackName),
      artist: String(r.artistName ?? ''),
      art: String(r.artworkUrl100 ?? ''),
      preview: String(r.previewUrl),
      link: String(r.trackViewUrl ?? ''),
    }));
