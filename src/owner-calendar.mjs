import { moveBookingDate, validBookingDate } from './booking-flow.mjs';

export const calendarHours = Array.from({ length: 12 }, (_, i) => String(i + 9).padStart(2, '0') + ':00');
export const calendarStates = { free: 'Свободно', confirmed: 'Подтверждено', pending: 'Ждёт ответа', blocked: 'Блокировка', closed: 'Закрыто', elapsed: 'Прошло' };
export function calendarDate(search, today, last) {
  const value = new URLSearchParams(search).get('calendar');
  return validBookingDate(value, today, last) ? value : today;
}
export function ownerWeek({ locationId, date, windows, bookings, blocks, now = Date.now() }) {
  const weekday = new Date(date + 'T12:00:00Z').getUTCDay();
  const monday = moveBookingDate(date, -((weekday + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const day = moveBookingDate(monday, i);
    const shift = windows.find(w => w.location_id === locationId && w.date === day);
    const active = bookings.filter(b => b.locationId === locationId && b.date === day && (b.status === 'confirmed' || b.status === 'pending' && Date.parse(b.expiresAt) > now));
    const blocked = blocks.filter(b => b.locationId === locationId && b.date === day);
    const slots = calendarHours.map(time => {
      const booking = active.find(b => b.startTime <= time && b.endTime > time);
      let state = 'closed';
      if (booking) state = booking.status;
      else if (shift && shift.start_time <= time && shift.end_time > time) {
        state = blocked.some(b => b.startTime <= time && b.endTime > time) ? 'blocked' : 'free';
        if (state === 'free' && Date.parse(`${day}T${time}:00+05:00`) <= now) state = 'elapsed';
      }
      return { time, state };
    });
    return { date: day, shift, slots, freeHours: slots.filter(s => s.state === 'free').length,
      events: [...active.map(b => ({ ...b, kind: b.status, title: b.name })), ...blocked.map(b => ({ ...b, kind: 'blocked', title: b.reason }))].sort((a,b) => a.startTime.localeCompare(b.startTime) || a.id.localeCompare(b.id)) };
  });
}
