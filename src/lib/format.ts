export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

// Spotify-style album length, e.g. "29 min 1 sec" or "1 hr 5 min".
export function formatTotalDuration(durationMs: number): string {
  const totalSeconds = Math.round(durationMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours} hr ${minutes} min`;
  return `${minutes} min ${seconds} sec`;
}

// Spotify-style release date at whatever precision Spotify has it:
// "April 7, 2026", "April 2026" or just "2026". Formatted in UTC so the
// date-only string isn't shifted a day back in western time zones.
export function formatReleaseDate(
  releaseDate: string,
  precision: "year" | "month" | "day" = "day",
): string {
  const [year, month = "1", day = "1"] = releaseDate.split("-");
  if (precision === "year" || !releaseDate.includes("-")) return year;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return date.toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    ...(precision === "day" && { day: "numeric" }),
  });
}

// Leading ©/℗ marks, as symbols or "(C)"/"(P)", which some labels put in
// the text itself and others leave out.
const COPYRIGHT_MARKS = /^(?:\s*(?:[©℗]|\((?:c|p)\)))+\s*/i;

/**
 * The album's copyright lines, each with its ©/℗ symbol. Spotify sends a
 * C (composition) and a P (recording) entry, very often with the same
 * text: those merge into one "© ℗ 2016 XL Recordings" line instead of
 * printing the label twice. Different texts keep a line each.
 */
export function formatCopyrights(
  copyrights: readonly { text: string; type: "C" | "P" }[],
): string[] {
  const symbolsByText = new Map<string, Set<"C" | "P">>();
  for (const { text, type } of copyrights) {
    const bare = text.replace(COPYRIGHT_MARKS, "").trim();
    if (!bare) continue;
    const symbols = symbolsByText.get(bare) ?? new Set<"C" | "P">();
    symbols.add(type);
    symbolsByText.set(bare, symbols);
  }
  return [...symbolsByText].map(([bare, types]) => {
    const symbols = (["C", "P"] as const)
      .filter((type) => types.has(type))
      .map((type) => (type === "P" ? "℗" : "©"));
    return `${symbols.join(" ")} ${bare}`;
  });
}

// The Web API has no "EP" type: EPs come back as album_type "single", so
// the page labeled them "Single". Spotify's own apps tell them apart by its
// published rule (Spotify for Artists): a single is 1–3 tracks, an EP is
// 4–6 tracks, or 1–3 when one of them runs 10 minutes or more. Both stay
// under 30 minutes, which album_type "single" already implies. Track
// durations are optional: without them (still loading) only the count is
// used, and a long-track EP reads "Single" until they arrive.
const EP_MIN_TRACKS = 4;
const EP_LONG_TRACK_MS = 10 * 60 * 1000;

export function formatReleaseType(
  album: { album_type: string; total_tracks: number },
  trackDurationsMs: readonly number[] = [],
): string {
  if (album.album_type === "compilation") return "Compilation";
  if (album.album_type !== "single") return "Album";
  const isEp =
    album.total_tracks >= EP_MIN_TRACKS ||
    trackDurationsMs.some((durationMs) => durationMs >= EP_LONG_TRACK_MS);
  return isEp ? "EP" : "Single";
}
