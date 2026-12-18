// Presentation only. Database RLS and RPCs continue to enforce city permissions.
export function hostApplicationCityScope(
  isMain: boolean,
  assignedCities: readonly string[],
  allCities: readonly string[],
  selectedCity: string,
) {
  const options = [...new Set(isMain ? allCities : assignedCities)];
  const selected = isMain || options.includes(selectedCity) ? selectedCity : "all";
  const singleCity = !isMain && options.length === 1 ? options[0] : null;
  const effectiveCity = singleCity ?? selected;
  return {
    options, effectiveCity, singleCity,
    showSelector: isMain || options.length > 1,
    matches: (city: string) => (isMain || options.includes(city))
      && (effectiveCity === "all" || effectiveCity === city),
  };
}

export type ApplicationFact = readonly [label: string, value: string | number | null | undefined];
export function visibleApplicationFacts(facts: readonly ApplicationFact[], isMain: boolean) {
  // Retain all provided legacy details, but don't show placeholder-only rows to City Admins.
  return isMain ? facts : facts.filter(([, value]) =>
    value != null && (typeof value !== "string" || value.trim().length > 0));
}

export function cityInterestView(isCityAdmin: boolean, view: "plans" | "ideas") {
  const ideasOnly = isCityAdmin && view === "ideas";
  return {
    showEventControls: !ideasOnly,
    showEventMetrics: !ideasOnly,
    searchPlaceholder: ideasOnly ? "Search ideas…" : "Plan or area…",
  };
}
