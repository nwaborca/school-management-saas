export type ArrivalStatus = 'early' | 'bit_late' | 'late';

export interface ArrivalTier {
  arrival_status: ArrivalStatus;
  arrival_message: string;
  badgeLabel: string;
  badgeClass: string;
}

export function getLagosTimeParts(dateInput: string | Date): { hours: number; minutes: number } {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return { hours: 0, minutes: 0 };

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const minutePart = parts.find((p) => p.type === 'minute')?.value ?? '0';
  const hours = Number(hourPart) % 24;
  const minutes = Number(minutePart);
  return { hours, minutes };
}

export function getArrivalTier(dateInput: string | Date = new Date()): ArrivalTier {
  const { hours, minutes } = getLagosTimeParts(dateInput);
  const totalMinutes = hours * 60 + minutes;

  if (totalMinutes < 9 * 60) {
    return {
      arrival_status: 'early',
      arrival_message: "Wow, you're early!",
      badgeLabel: 'Early',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }

  if (totalMinutes <= 9 * 60 + 15) {
    return {
      arrival_status: 'bit_late',
      arrival_message: "You're a bit late",
      badgeLabel: 'A Bit Late',
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }

  return {
    arrival_status: 'late',
    arrival_message: "You're late",
    badgeLabel: 'Late',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  };
}

export function formatLagosTime(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-US', {
    timeZone: 'Africa/Lagos',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function getLagosTodayDateString(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
