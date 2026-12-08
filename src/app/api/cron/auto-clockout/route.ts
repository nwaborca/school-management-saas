import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { autoCloseOpenAttendance } from '@/lib/autoClockout';

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.get('authorization');
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: openRows, error } = await supabase
      .from('staff_attendance')
      .select('*')
      .is('clock_out_time', null);

    if (error) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 500 }
      );
    }

    const updated = await autoCloseOpenAttendance(supabase, openRows || [], 'staff_attendance');
    const closedCount = updated.filter((r) => Boolean(r.clock_out_time)).length;

    const { data: openStudentRows } = await supabase
      .from('student_attendance')
      .select('*')
      .is('clock_out_time', null);

    const updatedStudents = await autoCloseOpenAttendance(
      supabase,
      openStudentRows || [],
      'student_attendance'
    );
    const closedStudentCount = updatedStudents.filter((r) => Boolean(r.clock_out_time)).length;

    return NextResponse.json({
      success: true,
      checked: (openRows || []).length + (openStudentRows || []).length,
      autoClosed: closedCount + closedStudentCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Cron execution failed' },
      { status: 500 }
    );
  }
}
