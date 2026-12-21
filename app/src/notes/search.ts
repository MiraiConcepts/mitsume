/** Where a word was found in a line: from, and up to but not including. */
export type Span = [start: number, end: number];

/** A line that was found, cut short around the first word if it is long. */
export type Found = { line: string; spans: Span[] };

/** As many lines of one note as are listed. */
const MOST_LINES = 3;
/** What is kept of a long line before the first word found in it. */
const LEAD = 24;
/** A line is cut off after this: a row shows no more of it. */
const MOST = 160;

/** The words asked for: lower case, each one once. */
export const wordsOf = (query: string): string[] => [
  ...new Set(query.toLowerCase().split(/\s+/).filter(Boolean)),
];

/** Every place any of the words is in the line, in order, none overlapping. */
function spansIn(line: string, words: readonly string[]): Span[] {
  const lower = line.toLowerCase();
  // Lower case of a few letters is longer: then the places would be off.
  if (lower.length !== line.length) return [];
  const all: Span[] = [];
  for (const word of words) {
    let at = lower.indexOf(word);
    while (at >= 0) {
      all.push([at, at + word.length]);
      at = lower.indexOf(word, at + word.length);
    }
  }
  all.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const spans: Span[] = [];
  for (const span of all) {
    const last = spans.at(-1);
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else spans.push([...span]);
  }
  return spans;
}

/** The line from a little before its first word, so that word is seen. */
function cut(line: string, spans: Span[]): Found {
  const first = spans[0]?.[0] ?? 0;
  let from = 0;
  if (first > LEAD) {
    const space = line.lastIndexOf(' ', first - 1);
    from = space >= first - LEAD ? space + 1 : first - LEAD;
  }
  const shown = line.slice(from, from + MOST);
  const lead = from > 0 ? '…' : '';
  const shift = lead.length - from;
  return {
    line: lead + shown + (from + MOST < line.length ? '…' : ''),
    spans: spans
      .filter(([start]) => start < from + MOST)
      .map(
        ([start, end]): Span => [
          start + shift,
          Math.min(end, from + MOST) + shift,
        ]
      ),
  };
}

/**
 * Looks for the words in one note. All of them have to be in it, in any order
 * and any case; what comes back are its lines with at least one of them, the
 * first few. Nothing if a word is missing, or none were asked for.
 */
export function findIn(text: string, words: readonly string[]): Found[] {
  if (words.length === 0) return [];
  const lower = text.toLowerCase();
  if (!words.every((word) => lower.includes(word))) return [];
  const found: Found[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const spans = spansIn(line, words);
    if (spans.length === 0) continue;
    found.push(cut(line, spans));
    if (found.length === MOST_LINES) break;
  }
  return found;
}
