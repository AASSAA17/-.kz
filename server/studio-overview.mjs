const HOUR = 3600000;
const DAY = 24 * HOUR;
const studioDate = (time) => new Date(time + 5 * HOUR).toISOString().slice(0, 10);

export function studioDays(date, count = 7) {
  const first = Date.parse(`${date}T00:00:00+05:00`);
  return Array.from({ length: count }, (_, index) => studioDate(first + index * DAY));
}

export function buildStudioOverview({ catalog, days, records, now, windows = [] }) {
  const metrics = { capacityHours: 0, confirmedHours: 0, pendingHours: 0, blockedHours: 0, freeHours: 0, elapsedFreeHours: 0, confirmedValue: 0 };
  const grouped = Map.groupBy(records, (row) => `${row.location_id}/${row.date}`);
  const locations = catalog.map((loc) => ({
    id: loc.id,
    name: loc.name,
    schedule: days.map((date) => ({
      date,
      slots: Array.from({ length: 12 }, (_, index) => {
        const time = `${String(index + 9).padStart(2, "0")}:00`;
        const end = `${String(index + 10).padStart(2, "0")}:00`;
        const record = (grouped.get(`${loc.id}/${date}`) || []).find((row) => row.start_time < end && row.end_time > time);
        const opened = loc.demo !== false || loc.status === 'published' && windows.some(w => w.location_id === loc.id && w.date === date && w.start_time <= time && w.end_time >= end);
        if (!opened && !record) return { time, end, state: 'closed' };
        metrics.capacityHours++;
        const past = Date.parse(`${date}T${time}:00+05:00`) <= now;
        const state = record ? record.kind === "block" ? "blocked" : record.status : past ? "past" : "free";
        metrics[{ confirmed: "confirmedHours", pending: "pendingHours", blocked: "blockedHours", past: "elapsedFreeHours", free: "freeHours" }[state]]++;
        return { time, end, state, ...(record ? { entityId: record.id } : {}) };
      }),
    })),
  }));
  for (const row of records) if (row.kind === "booking" && row.status === "confirmed") metrics.confirmedValue += Number(row.total_price);
  const rentable = metrics.capacityHours - metrics.blockedHours;
  metrics.occupancy = rentable ? Math.round((metrics.confirmedHours + metrics.pendingHours) / rentable * 1000) / 10 : null;
  const upcoming = records.filter((row) => row.kind === "booking" && Date.parse(`${row.date}T${row.start_time}:00+05:00`) > now)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time) || a.id.localeCompare(b.id))
    .slice(0, 6).map((row) => ({ id: row.id, locationId: row.location_id, date: row.date, startTime: row.start_time, endTime: row.end_time, status: row.status, total: Number(row.total_price) }));
  return { days, metrics, locations, upcoming, checkedAt: new Date(now).toISOString() };
}
