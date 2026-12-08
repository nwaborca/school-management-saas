import { SupabaseClient } from '@supabase/supabase-js';

/**
 * Returns current date (YYYY-MM-DD) and time (HH:MM, 24h) in Africa/Lagos (WAT, UTC+1).
 */
export function getLagosDateTime(now: Date = new Date()): { dateStr: string; timeStr: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = get('hour') === '24' ? '00' : get('hour');
  const timeStr = `${hour}:${get('minute')}`;
  return { dateStr, timeStr };
}

/**
 * Checks if a staff_attendance record's clock_out_time corresponds to 16:00 WAT (4:00 PM).
 */
export function isAutoClosedAt4PM(clockOutTime?: string | null): boolean {
  if (!clockOutTime) return false;
  const d = new Date(clockOutTime);
  if (Number.isNaN(d.getTime())) return false;
  const { timeStr } = getLagosDateTime(d);
  return timeStr === '16:00';
}

/**
 * Auto-closes open staff_attendance rows (clock_out_time IS NULL) where:
 * - attendance date < today in Africa/Lagos, OR
 * - attendance date === today in Africa/Lagos AND Lagos time >= 16:00.
 *
 * Updates Supabase via supabaseAdmin and returns the updated rows array.
 */
export async function autoCloseOpenAttendance(
  supabase: SupabaseClient,
  rows: any[],
  tableName: 'staff_attendance' | 'student_attendance' = 'staff_attendance'
): Promise<any[]> {
  if (!rows || rows.length === 0) return rows;

  const { dateStr: lagosToday, timeStr: lagosTime } = getLagosDateTime();
  const updates: Array<{ id: string; clock_out_time: string }> = [];

  for (const row of rows) {
    if (row.clock_out_time) continue;
    const rawIn = row.clock_in_time || row.date || row.created_at;
    if (!rawIn) continue;

    const inDate = new Date(rawIn);
    if (Number.isNaN(inDate.getTime())) continue;

    const { dateStr: attDate } = getLagosDateTime(inDate);
    const shouldClose =
      attDate < lagosToday || (attDate === lagosToday && lagosTime >= '16:00');

    if (!shouldClose) continue;

    const fourPmIso = new Date(`${attDate}T16:00:00+01:00`).toISOString();
    const resolvedOut = inDate.getTime() > new Date(fourPmIso).getTime()
      ? inDate.toISOString()
      : fourPmIso;

    updates.push({ id: row.id, clock_out_time: resolvedOut });
  }

  if (updates.length === 0) return rows;

  await Promise.all(
    updates.map((u) =>
      supabase
        .from(tableName)
        .update({ clock_out_time: u.clock_out_time })
        .eq('id', u.id)
    )
  );

  const updateMap = new Map(updates.map((u) => [u.id, u.clock_out_time]));
  return rows.map((r) =>
    updateMap.has(r.id) ? { ...r, clock_out_time: updateMap.get(r.id) } : r
  );
}
