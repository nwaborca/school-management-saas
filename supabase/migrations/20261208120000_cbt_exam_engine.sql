-- Phase 1: Aegis Computer-Based Testing (CBT) Exam Engine
-- Tables: cbt_exams, cbt_questions, cbt_attempts

CREATE TABLE IF NOT EXISTS public.cbt_exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  created_by UUID,
  title TEXT NOT NULL,
  exam_mode TEXT NOT NULL CHECK (exam_mode IN ('single_subject', 'multi_subject')) DEFAULT 'single_subject',
  exam_standard TEXT NOT NULL DEFAULT 'SCHOOL',
  class_level TEXT NOT NULL,
  subject TEXT NOT NULL,
  subjects_config JSONB DEFAULT '[]'::jsonb,
  term TEXT NOT NULL DEFAULT '1st Term',
  assessment_slot TEXT CHECK (assessment_slot IN ('none', 'ca1', 'ca2', 'exam')) DEFAULT 'none',
  duration_minutes INTEGER NOT NULL DEFAULT 45,
  total_marks NUMERIC NOT NULL DEFAULT 100,
  shuffle_questions BOOLEAN DEFAULT true,
  show_review_after_submit BOOLEAN DEFAULT true,
  status TEXT CHECK (status IN ('draft', 'published', 'closed')) DEFAULT 'draft',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cbt_exams_school_id ON public.cbt_exams(school_id);
CREATE INDEX IF NOT EXISTS idx_cbt_exams_class_level ON public.cbt_exams(school_id, class_level, status);

CREATE TABLE IF NOT EXISTS public.cbt_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.cbt_exams(id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  question_text TEXT NOT NULL,
  option_a TEXT NOT NULL,
  option_b TEXT NOT NULL,
  option_c TEXT NOT NULL,
  option_d TEXT NOT NULL,
  correct_option TEXT NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
  explanation TEXT,
  marks NUMERIC NOT NULL DEFAULT 1,
  sort_order INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_cbt_questions_exam_id ON public.cbt_questions(exam_id);
CREATE INDEX IF NOT EXISTS idx_cbt_questions_school_id ON public.cbt_questions(school_id);

CREATE TABLE IF NOT EXISTS public.cbt_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.cbt_exams(id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  answers JSONB DEFAULT '{}'::jsonb,
  subject_scores JSONB DEFAULT '{}'::jsonb,
  score NUMERIC DEFAULT 0,
  total_marks NUMERIC DEFAULT 100,
  tab_switches INTEGER DEFAULT 0,
  status TEXT CHECK (status IN ('in_progress', 'submitted', 'timed_out')) DEFAULT 'in_progress',
  started_at TIMESTAMPTZ DEFAULT now(),
  submitted_at TIMESTAMPTZ,
  UNIQUE (exam_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_cbt_attempts_exam_id ON public.cbt_attempts(exam_id);
CREATE INDEX IF NOT EXISTS idx_cbt_attempts_student_id ON public.cbt_attempts(student_id);

ALTER TABLE public.cbt_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all for service role on cbt_exams" ON public.cbt_exams;
CREATE POLICY "Allow all for service role on cbt_exams" ON public.cbt_exams FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all for service role on cbt_questions" ON public.cbt_questions;
CREATE POLICY "Allow all for service role on cbt_questions" ON public.cbt_questions FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all for service role on cbt_attempts" ON public.cbt_attempts;
CREATE POLICY "Allow all for service role on cbt_attempts" ON public.cbt_attempts FOR ALL USING (true) WITH CHECK (true);
