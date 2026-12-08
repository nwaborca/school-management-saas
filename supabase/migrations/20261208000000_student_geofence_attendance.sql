-- GPS-Geofenced Student Clock-In & Clock-Out Module (Tutorial Centers & Coaching Academies)

-- 1. Backfill existing schools safely so existing keys are preserved and student_attendance defaults to false
UPDATE public.schools
SET enabled_modules = COALESCE(enabled_modules, '{}'::jsonb)
  || jsonb_build_object(
    'student_attendance',
    COALESCE((enabled_modules->>'student_attendance')::boolean, false)
  );

-- 2. Update default on public.schools.enabled_modules for newly registered schools
ALTER TABLE public.schools
  ALTER COLUMN enabled_modules SET DEFAULT '{
    "auto_grading_results": true,
    "nursery_commentary": true,
    "fee_tracking": true,
    "staff_qr_attendance": true,
    "safe_pickup_gate": true,
    "student_attendance": false
  }'::jsonb;

-- 3. Create public.student_attendance table
CREATE TABLE IF NOT EXISTS public.student_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  clock_in_time TIMESTAMPTZ NOT NULL,
  clock_out_time TIMESTAMPTZ NULL,
  clock_in_lat DOUBLE PRECISION NULL,
  clock_in_lng DOUBLE PRECISION NULL,
  distance_meters DOUBLE PRECISION NULL,
  status TEXT NOT NULL DEFAULT 'Present',
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_attendance_school_date
  ON public.student_attendance (school_id, attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_student_attendance_student_date
  ON public.student_attendance (student_id, attendance_date DESC);

ALTER TABLE public.student_attendance ENABLE ROW LEVEL SECURITY;
