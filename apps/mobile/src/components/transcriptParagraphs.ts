import type { TimedToken, TranscriptSegment } from "../../../../packages/shared-schemas/src";

export type TranscriptViewMode = "paragraph" | "sentence";

export interface ParagraphTokenRef {
  segment: TranscriptSegment;
  token: TimedToken;
  isVolatile: boolean;
  /** Inserts a single visual space only between two space-delimited segments when needed. */
  needsLeadingSpace: boolean;
}

export interface TranscriptParagraph {
  id: string;
  startMs: number;
  endMs: number;
  hasVolatileTail: boolean;
  items: ParagraphTokenRef[];
}

const PAUSE_BREAK_MS = 3500;
const MAX_TOKENS_PER_PARAGRAPH = 72;
const MAX_DURATION_PER_PARAGRAPH_MS = 55000;

const CJK_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

function needsSpaceBetween(prevText: string, nextText: string): boolean {
  if (!prevText || !nextText) return false;
  if (/\s$/.test(prevText) || /^\s/.test(nextText)) return false;
  const lastChar = prevText.slice(-1);
  const firstChar = nextText.slice(0, 1);
  if (CJK_CHAR_RE.test(lastChar) || CJK_CHAR_RE.test(firstChar)) {
    return false;
  }
  return true;
}

/**
 * Groups consecutive TranscriptSegments into readable paragraphs while keeping
 * every TimedToken individually clickable for Tap-to-Seek & USER_LOCKED styling.
 *
 * Breaks into a new paragraph when:
 * - Pause between consecutive segments >= 3.5s (topic change / board writing), OR
 * - Paragraph exceeds ~72 tokens or ~55 seconds (keeps FlashList virtualization snappy at 120fps).
 */
export function groupSegmentsIntoParagraphs(
  segments: readonly TranscriptSegment[],
  volatileSegment?: TranscriptSegment | null
): TranscriptParagraph[] {
  const allSegments: TranscriptSegment[] = volatileSegment
    ? [...segments, volatileSegment]
    : [...segments];

  if (allSegments.length === 0) return [];

  const paragraphs: TranscriptParagraph[] = [];
  let current: TranscriptParagraph | null = null;
  let lastTokenText = "";

  for (const seg of allSegments) {
    if (seg.tokens.length === 0) continue;

    const isVolatile = Boolean(seg.isVolatile);
    const shouldStartNew =
      !current ||
      (!isVolatile && seg.startMs - current.endMs >= PAUSE_BREAK_MS) ||
      (!isVolatile && current.items.length >= MAX_TOKENS_PER_PARAGRAPH) ||
      (!isVolatile && seg.startMs - current.startMs >= MAX_DURATION_PER_PARAGRAPH_MS);

    if (shouldStartNew) {
      current = {
        id: `para-${seg.id}`,
        startMs: seg.startMs,
        endMs: seg.endMs,
        hasVolatileTail: isVolatile,
        items: [],
      };
      paragraphs.push(current);
      lastTokenText = "";
    }

    const target = current!;
    target.endMs = Math.max(target.endMs, seg.endMs);
    if (isVolatile) {
      target.hasVolatileTail = true;
    }

    for (let i = 0; i < seg.tokens.length; i += 1) {
      const token = seg.tokens[i];
      const addSpace = i === 0 && target.items.length > 0 && needsSpaceBetween(lastTokenText, token.text);
      target.items.push({
        segment: seg,
        token,
        isVolatile,
        needsLeadingSpace: addSpace,
      });
      lastTokenText = token.text;
    }
  }

  return paragraphs;
}
