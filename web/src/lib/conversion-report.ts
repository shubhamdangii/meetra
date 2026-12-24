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


export type AudiencePeriod = "today"|"yesterday"|"7"|"30";
export type AudienceTotals = {unique_visitors:number; returning_visitors:number; visits:number; page_views:number};
export type AudienceGroup = AudienceTotals & {city:string;source:string};
export type AudienceEvent = {
  event_ref:string; title:string; city:string; event_date:string;
  unique_visitors:number; page_views:number; joiners:number; requests:number; confirmed:number;
  paid:number; creators:number; confirmed_seats:number;
};
export type AudienceReport = {totals:AudienceTotals;groups:AudienceGroup[];events:AudienceEvent[];signups:number};
export const AUDIENCE_METRICS = [
  ["unique_visitors","Unique visitors"],["visits","Visits"],["returning_visitors","Returning visitors"],["page_views","Page views"]
] as const;
export function audienceRows(groups:AudienceGroup[], view:"city"|"source") {
  return groups.filter(g=>view==="city"?g.source==="all":g.source!=="all");
}
export function requestViewRatio(requests:number, visitors:number) {
  return visitors>0 ? (100*requests/visitors).toFixed(1)+"%" : "N/A";
}
