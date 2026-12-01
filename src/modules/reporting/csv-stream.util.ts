import { Readable } from 'node:stream';

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | boolean | null | undefined;
}

function escapeCsvField(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds a UTF-8-BOM-prefixed CSV stream from a paginated row source, so
 * Excel correctly auto-detects the encoding for Bangla product/customer
 * names (the same UTF-8 requirement Section ৮.৮ already established for
 * Bulk Import, reused here) and the server never buffers the full result
 * set in memory regardless of how wide a date range someone exports.
 *
 * `fetchPage` also receives the last row of the previous batch. Sources over
 * large tables should page from it (keyset: "rows after this one") instead of
 * `skip`: OFFSET makes the database re-read every earlier row for each batch,
 * so a 1-year export of 1 lakh sales took ~4 minutes and grew quadratically.
 */
export function createCsvStream<T>(
  columns: CsvColumn<T>[],
  fetchPage: (skip: number, take: number, last: T | undefined) => Promise<T[]>,
  batchSize = 500,
): Readable {
  let skip = 0;
  let last: T | undefined;
  let headerWritten = false;
  let done = false;

  return new Readable({
    async read() {
      if (done) return;
      try {
        if (!headerWritten) {
          headerWritten = true;
          this.push(
            '﻿' +
              columns.map((c) => escapeCsvField(c.header)).join(',') +
              '\r\n',
          );
          return;
        }
        const batch = await fetchPage(skip, batchSize, last);
        if (batch.length === 0) {
          done = true;
          this.push(null);
          return;
        }
        skip += batch.length;
        last = batch[batch.length - 1];
        const lines = batch
          .map((row) =>
            columns.map((c) => escapeCsvField(c.value(row))).join(','),
          )
          .join('\r\n');
        this.push(lines + '\r\n');
        if (batch.length < batchSize) {
          done = true;
          this.push(null);
        }
      } catch (err) {
        this.destroy(err as Error);
      }
    },
  });
}
