import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('Missing Supabase environment variables');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

function inferExamStandard(classLevel: string): string {
  const norm = (classLevel || '').toUpperCase();
  if (norm.includes('PRIMARY') || norm.includes('BASIC')) return 'COMMON_ENTRANCE';
  if (norm.includes('JSS')) return 'BECE';
  return 'JAMB';
}

export async function POST(req: NextRequest) {
  try {
    const supabase = getAdminSupabase();
    const body = await req.json();
    const {
      school_id: schoolId,
      student_id: studentId,
      class_level: classLevel,
      exam_standard: explicitStandard,
      subject,
      question_count: rawCount,
    } = body;

    if (!schoolId || !studentId || !subject) {
      return NextResponse.json({ error: 'school_id, student_id, and subject are required' }, { status: 400 });
    }

    const examStandard = explicitStandard || inferExamStandard(classLevel || '');
    const questionCount = Math.min(Math.max(Number(rawCount) || 15, 5), 30);

    // 1. Query platform_question_bank
    let { data: bankRows } = await supabase
      .from('platform_question_bank')
      .select('*')
      .eq('exam_standard', examStandard)
      .ilike('subject', `%${subject}%`)
      .limit(40);

    let pool = bankRows || [];

    // 2. If fewer than 10 matching questions exist for JAMB/WAEC/NECO, trigger /api/cbt/bank ALOC live fetch
    if (pool.length < 10 && ['JAMB', 'WAEC', 'NECO'].includes(examStandard)) {
      try {
        const origin = req.nextUrl.origin;
        const bankRes = await fetch(
          `${origin}/api/cbt/bank?exam_standard=${encodeURIComponent(examStandard)}&subject=${encodeURIComponent(subject)}&limit=20&force_live=true`,
          { cache: 'no-store' }
        );
        if (bankRes.ok) {
          const bankJson = await bankRes.json();
          if (Array.isArray(bankJson.questions) && bankJson.questions.length > 0) {
            pool = bankJson.questions;
          }
        }
      } catch {}
    }

    if (pool.length === 0) {
      return NextResponse.json(
        { error: `No practice questions found yet for ${examStandard} ${subject}.` },
        { status: 404 }
      );
    }

    // Shuffle and pick up to questionCount
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, questionCount);

    // 3. Create a personal practice exam (assessment_slot = 'none')
    const { data: exam, error: exErr } = await supabase
      .from('cbt_exams')
      .insert({
        school_id: schoolId,
        created_by: studentId,
        title: `${examStandard} ${subject} Practice`,
        exam_mode: 'single_subject',
        exam_standard: examStandard,
        class_level: classLevel || 'Practice',
        subject,
        subjects_config: [{ is_practice: true, student_id: studentId }],
        term: 'Practice',
        assessment_slot: 'none',
        duration_minutes: Math.max(10, shuffled.length),
        total_marks: shuffled.length,
        shuffle_questions: true,
        show_review_after_submit: true,
        status: 'published',
      })
      .select()
      .single();

    if (exErr || !exam) {
      return NextResponse.json({ error: exErr?.message || 'Failed to create practice session' }, { status: 500 });
    }

    const qRows = shuffled.map((q: any, idx: number) => ({
      exam_id: exam.id,
      school_id: schoolId,
      subject: q.subject || subject,
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      correct_option: q.correct_option,
      explanation: q.explanation || null,
      marks: 1,
      sort_order: idx,
    }));

    const { data: insertedQuestions, error: qErr } = await supabase
      .from('cbt_questions')
      .insert(qRows)
      .select();

    if (qErr) {
      return NextResponse.json({ error: qErr.message }, { status: 500 });
    }

    const { data: attempt, error: attErr } = await supabase
      .from('cbt_attempts')
      .insert({
        exam_id: exam.id,
        school_id: schoolId,
        student_id: studentId,
        answers: {},
        subject_scores: {},
        score: 0,
        total_marks: shuffled.length,
        tab_switches: 0,
        status: 'in_progress',
      })
      .select()
      .single();

    if (attErr) {
      return NextResponse.json({ error: attErr.message }, { status: 500 });
    }

    return NextResponse.json({
      exam,
      questions: insertedQuestions || [],
      attempt,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
