const labels = { pending: "Ожидает подтверждения", confirmed: "Подтверждена", cancelled: "Отменена", rejected: "Отклонена", expired: "Срок заявки истёк" };

export function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function bookingsCsv(bookings) {
  const rows = [["Номер заявки", "Дата съёмки", "Площадка", "Начало (UTC+5)", "Конец (UTC+5)", "Часов", "Статус", "Стоимость аренды, KZT"],
    ...bookings.map((booking) => [booking.id, booking.date, booking.locationName, booking.startTime, booking.endTime, booking.duration, labels[booking.status] || booking.status, booking.totalPrice])];
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
}

export function downloadBookings(bookings) {
  const url = URL.createObjectURL(new Blob([bookingsCsv(bookings)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "semka-bookings.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
