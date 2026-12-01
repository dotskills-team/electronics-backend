/**
 * Shelf ("bin") location codes: RACK-SHELF-BIN, e.g. "A-2-3" =
 * "A র‍্যাক, ২য় তাক, ৩য় খোপ".
 *
 *   rack   one letter A-Z
 *   shelf  1-99
 *   bin    1-99
 *
 * Input is forgiving and always stored in one canonical form, so the same
 * physical place can never be saved two different ways (which would hide
 * products sharing a bin): letters are upper-cased, spaces around the dashes
 * and leading zeros are dropped — "a - 01 - 3" is stored as "A-1-3".
 *
 * The frontend has a copy of this parser (features/product/lib/bin-code.ts)
 * for instant feedback; this one is the authority.
 */
export interface ParsedBinCode {
  /** Canonical form, e.g. "A-2-3". */
  code: string;
  rack: string;
  shelf: number;
  bin: number;
}

const BIN_CODE_PATTERN = /^\s*([A-Za-z])\s*-\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/;

/** Bangla digits typed on a Bangla keyboard ("A-১-২") count as 0-9. */
function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
}

/** Returns null when the text is not a valid code. */
export function parseBinCode(input: string): ParsedBinCode | null {
  const match = BIN_CODE_PATTERN.exec(toAsciiDigits(input));
  if (!match) return null;
  const rack = match[1].toUpperCase();
  const shelf = Number(match[2]);
  const bin = Number(match[3]);
  if (shelf < 1 || bin < 1) return null; // "A-0-1" is not a shelf
  return { code: `${rack}-${shelf}-${bin}`, rack, shelf, bin };
}

/** The message shown for a code that does not follow the rule. */
export function binCodeFormatMessage(input: string): string {
  return `"${input}" is not a valid shelf code — use RACK-SHELF-BIN, e.g. A-1-1 (rack A-Z, shelf 1-99, bin 1-99) / সঠিক নিয়ম: র‍্যাক-তাক-খোপ, যেমন A-1-1`;
}
