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
    const questionCount = Math.min(Math.max(Number(rawCount) || 15, 5), 60);

    // 1. Query platform_question_bank
    const { data: bankRows } = await supabase
      .from('platform_question_bank')
      .select('*')
      .eq('exam_standard', examStandard)
      .ilike('subject', `%${subject}%`)
      .limit(Math.max(questionCount, 60));

    let pool = bankRows || [];

    // 2. If fewer than questionCount matching questions exist for JAMB/WAEC/NECO, fetch directly from ALOC Station v1
    const apiKey = process.env.ALOC_API_KEY || process.env.ALOC_ACCESS_TOKEN;
    if (pool.length < questionCount && ['JAMB', 'WAEC', 'NECO'].includes(examStandard) && apiKey) {
      try {
        const examTypeMap: Record<string, string> = { JAMB: 'jamb', WAEC: 'waec', NECO: 'neco' };
        const examType = examTypeMap[examStandard] || 'jamb';
        const rawSubj = subject.trim().toLowerCase();
        const subjectSlug = rawSubj.includes('english')
          ? rawSubj.includes('literature')
            ? 'literature'
            : 'english'
          : rawSubj.includes('christian')
          ? 'crk'
          : rawSubj.includes('accounting')
          ? 'accounting'
          : rawSubj.includes('agricultural')
          ? 'agriculture'
          : rawSubj;

        const batchCount = Math.min(4, Math.max(1, Math.ceil(questionCount / 15)));
        const v1Url = `https://dev.aloc.com.ng/api/v1/questions?subject=${encodeURIComponent(subjectSlug)}&examType=${examType}&limit=15`;

        const responses = await Promise.all(
          Array.from({ length: batchCount }).map(() =>
            fetch(v1Url, {
              headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
              cache: 'no-store',
            }).catch(() => null)
          )
        );

        const normalized: any[] = [];
        for (const res of responses) {
          if (!res || !res.ok) continue;
          const json = await res.json().catch(() => null);
          const rawItems = Array.isArray(json?.data) ? json.data : json?.data ? [json.data] : [];
          for (const item of rawItems) {
            const baseText = item.text || item.question || '';
            const questionText =
              item.hasPassage && item.section ? `${item.section}\n\n${baseText}` : baseText;
            const opts = item.options || item.option || {};
            const correct = String(item.correct_answer || item.answer || 'A').trim().charAt(0).toUpperCase();
            if (!questionText || !opts.a || !opts.b || !opts.c || !opts.d) continue;
            normalized.push({
              exam_standard: examStandard,
              subject: subject.trim(),
              exam_year: String(item.examyear || item.year || '2024'),
              topic: item.topic || 'Past Question',
              difficulty: 'medium',
              question_text: questionText,
              option_a: String(opts.a),
              option_b: String(opts.b),
              option_c: String(opts.c),
              option_d: String(opts.d),
              correct_option: ['A', 'B', 'C', 'D'].includes(correct) ? correct : 'A',
              explanation: item.explanation || item.solution || null,
            });
          }
        }

        if (normalized.length > 0) {
          const uniqueMap = new Map<string, any>();
          for (const n of normalized) {
            if (!uniqueMap.has(n.question_text)) uniqueMap.set(n.question_text, n);
          }
          const uniqueList = Array.from(uniqueMap.values());
          const texts = uniqueList.map((n) => n.question_text);
          const { data: existingRows } = await supabase
            .from('platform_question_bank')
            .select('question_text')
            .in('question_text', texts);
          const existingSet = new Set((existingRows || []).map((r: any) => r.question_text));
          const toInsert = uniqueList.filter((n) => !existingSet.has(n.question_text));

          if (toInsert.length > 0) {
            await supabase.from('platform_question_bank').insert(toInsert);
          }

          const { data: refreshedRows } = await supabase
            .from('platform_question_bank')
            .select('*')
            .eq('exam_standard', examStandard)
            .ilike('subject', `%${subject}%`)
            .limit(Math.max(questionCount, 60));
          if (refreshedRows && refreshedRows.length > 0) {
            pool = refreshedRows;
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
