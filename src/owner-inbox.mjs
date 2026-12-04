export function filterOwnerBookings(bookings, { status = 'all', query = '', date = '' } = {}) {
  const needle = query.trim().toLocaleLowerCase('ru');
  return bookings.filter(booking => {
    let matches = status === 'all' || booking.status === status;
    if (status === 'unread') matches = booking.unreadMessages > 0;
    if (status === 'closed') matches = ['cancelled', 'rejected', 'expired'].includes(booking.status);
    return matches && (!date || booking.date === date) &&
      `${booking.name} ${booking.phone} ${booking.locationName}`.toLocaleLowerCase('ru').includes(needle);
  });
}
