// Only use the stage-only payment-target RPC; never infer a payee from public event data.
export function stagingBollytechUpiUri(target: unknown, bookingId: number): string | null {
  if (!target || typeof target !== "object" || !Number.isSafeInteger(bookingId) || bookingId <= 0) return null;
  const { vpa, paise } = target as { vpa?: unknown; paise?: unknown };
  if (paise !== 100 || typeof vpa !== "string" || !/^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+$/.test(vpa) || vpa.endsWith(".")) return null;
  return "upi://pay?" + Object.entries({ pa: vpa, pn: "Minglos", am: "1.00", cu: "INR", tr: "STAGEBOLLY" + bookingId, tn: "BollyTech staging test booking " + bookingId }).map(([key,value]) => key+"="+encodeURIComponent(value)).join("&");
}
