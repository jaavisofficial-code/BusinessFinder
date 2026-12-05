import type { Place } from './types';

const HEADER = ['Name', 'Email', 'Website', 'Phone', 'Address', 'Category', 'Rating', 'Reviews', 'Map link'];

const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** Excel runs a cell starting with = + - @ (or tab/CR) as a formula; prefix ' unless it's a plain number. */
function cell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return quote(s);
}

/** ="+17135550100" makes Excel keep the + and leading zeros instead of showing 1.71E+10. */
function phoneCell(phone: string): string {
  return /^\+?[\d\s()-]{3,}$/.test(phone) ? quote(`="${phone}"`) : cell(phone);
}

export function toCsv(places: Place[]): string {
  const rows = places.map((p) =>
    [cell(p.name), cell(p.emails.join('; ')), cell(p.website), phoneCell(p.phone), cell(p.address), cell(p.category), cell(p.rating), cell(p.reviews), cell(p.mapsUrl)].join(','),
  );
  return '\uFEFF' + [HEADER.join(','), ...rows].join('\r\n') + '\r\n';
}
