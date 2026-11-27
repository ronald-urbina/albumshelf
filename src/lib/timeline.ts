// Saved albums by when they were added to the library (Spotify's
// `added_at`). Pure, no React.

/**
 * Most recently added first. Spotify already returns the library in this
 * order; sorting anyway keeps the coverflow right even if it didn't.
 * Stable, so albums saved in the same instant (a bulk add) keep Spotify's
 * order. ISO timestamps in one format compare correctly as strings.
 */
export function sortNewestFirst<T extends { added_at: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) =>
    a.added_at === b.added_at ? 0 : a.added_at < b.added_at ? 1 : -1,
  );
}
