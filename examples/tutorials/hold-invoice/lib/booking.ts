// Replace these examples with the response from your booking service.
export const bookings = [
  { label: 'Seat available', seatsLeft: 1 },
  { label: 'Sold out', seatsLeft: 0 },
];

export function canIssueTicket(seatsLeft: number) {
  return Number.isInteger(seatsLeft) && seatsLeft > 0;
}
