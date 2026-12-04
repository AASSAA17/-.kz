export const COMPARE_LIMIT = 3;

export function comparisonIds(value) {
  const ids = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return [...new Set(ids.filter((id) => typeof id === "string" && /^[a-z0-9-]{1,60}$/.test(id)))].slice(0, COMPARE_LIMIT);
}

export function comparisonSettings(search, today, lastDate) {
  const params = new URLSearchParams(search);
  const date = params.get("date") || "";
  const parsed = new Date(`${date}T00:00:00Z`);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today && date <= lastDate &&
    Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  const integer = (key, min, max, fallback) => {
    const raw = params.get(key) || "";
    const n = Number(raw);
    return /^\d+$/.test(raw) && Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
  };
  return {
    date: validDate ? date : "",
    duration: integer("duration", 1, 8, 2),
    crew: integer("crew", 1, 25, 4),
    budget: integer("budget", 0, 9999999, 0),
  };
}

export function compareLocations(locations, { duration, crew, budget }) {
  const items = locations.map((location) => {
    const total = location.price * duration;
    return {
      ...location,
      total,
      perPerson: Math.ceil(total / crew),
      fitsCrew: location.capacity >= crew,
      fitsBudget: !budget || total <= budget,
    };
  });
  const eligible = items.filter((item) => item.fitsCrew && item.fitsBudget);
  const lowestTotal = eligible.length ? Math.min(...eligible.map((item) => item.total)) : null;
  return items.map((item) => ({ ...item, bestPrice: item.fitsCrew && item.fitsBudget && item.total === lowestTotal }));
}
