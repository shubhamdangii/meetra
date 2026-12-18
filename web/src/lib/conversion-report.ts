export type ConversionRow = {city:string; source:string; visits:number; signups:number; requests:number; confirmed:number; paid:number};
export const CONVERSION_FIELDS = ["visits","signups","requests","confirmed","paid"] as const;
export function conversionTotals(rows: readonly ConversionRow[]) {
  const totals = {visits:0, signups:0, requests:0, confirmed:0, paid:0};
  for (const row of rows) for (const field of CONVERSION_FIELDS) {
    const n = Number(row[field]);
    if (Number.isFinite(n) && n >= 0) totals[field] += n;
  }
  return totals;
}
export function conversionCityTotals(rows: readonly ConversionRow[]) {
  const groups = new Map<string, ConversionRow[]>();
  for (const row of rows) groups.set(row.city, [...(groups.get(row.city) ?? []), row]);
  return [...groups].map(([city, group]) => ({city,source:"all",...conversionTotals(group)})).sort((a,b) => b.visits-a.visits || a.city.localeCompare(b.city));
}
