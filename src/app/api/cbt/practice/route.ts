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
      topic: rawTopic,
      weak_topics: weakTopics,
      question_count: rawCount,
    } = body;

    if (!schoolId || !studentId || !subject) {
      return NextResponse.json({ error: 'school_id, student_id, and subject are required' }, { status: 400 });
    }

    const examStandard = explicitStandard || inferExamStandard(classLevel || '');
    const questionCount = Math.min(Math.max(Number(rawCount) || 15, 5), 60);
    const topicFilter = typeof rawTopic === 'string' && rawTopic.trim() ? rawTopic.trim() : '';
    const isWeaknessDrill = Array.isArray(weakTopics) && weakTopics.length > 0;

    // 1. Query platform_question_bank first with subject alias normalization (skip cache if targeted AI Weakness Drill)
    const getSubjectAliases = (raw: string): string[] => {
      const s = raw.trim().toLowerCase();
      if (s.includes('english') && !s.includes('literature')) return ['Use of English', 'English', 'English Language'];
      if (s.includes('literature')) return ['Literature in English', 'Literature'];
      if (s === 'maths' || s.includes('mathematics')) return ['Mathematics', 'Maths'];
      if (s === 'crk' || s === 'crs' || s.includes('christian')) return ['CRS', 'CRK', 'Christian Religious Studies'];
      if (s === 'irk' || s === 'irs' || s.includes('islamic')) return ['IRS', 'IRK', 'Islamic Religious Studies'];
      if (s.includes('agric')) return ['Agricultural Science', 'Agric', 'Agriculture'];
      if (s.includes('accounting')) return ['Financial Accounting', 'Accounting'];
      return [raw.trim()];
    };

    let pool: any[] = [];
    if (!isWeaknessDrill) {
      const aliases = getSubjectAliases(subject);
      const orFilter = aliases.map((a) => `subject.ilike.%${a}%`).join(',');
      let bankQuery = supabase
        .from('platform_question_bank')
        .select('*')
        .ilike('exam_standard', examStandard)
        .or(orFilter);

      if (topicFilter) {
        bankQuery = bankQuery.ilike('topic', `%${topicFilter}%`);
      }

      const { data: bankRows } = await bankQuery.limit(Math.max(questionCount * 2, 120));
      pool = bankRows || [];
    }

    // 2. If fewer than questionCount matching questions exist, fill the gap with gemini-4-hydrogen
    const gap = Math.max(0, questionCount - pool.length);
    if (gap > 0 && process.env.GEMINI_API_KEY) {
      try {
        const batchSizes: number[] = [];
        let rem = gap;
        while (rem > 0) {
          const next = Math.min(20, rem);
          batchSizes.push(next);
          rem -= next;
        }

        const focusTopic = isWeaknessDrill
          ? `these weak areas: ${weakTopics.slice(0, 6).join('; ')}`
          : topicFilter
          ? `the topic "${topicFilter}"`
          : `core ${examStandard} ${subject} syllabus topics`;

        const generatedBatches = await Promise.all(
          batchSizes.map(async (batchSize) => {
            const prompt = `Generate ${batchSize} unique, exam-standard multiple-choice questions for ${examStandard} ${subject} focusing on ${focusTopic}.
Every question MUST include a clear, step-by-step "explanation" explaining why the correct option is right.
Return ONLY a valid JSON array of objects, each with keys:
"question_text", "option_a", "option_b", "option_c", "option_d", "correct_option" ("A"|"B"|"C"|"D"), "explanation".`;

            const res = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contents: [{ parts: [{ text: prompt }] }],
                  generationConfig: { responseMimeType: 'application/json' },
                }),
              }
            );
            if (!res.ok) return [];
            const json = await res.json().catch(() => null);
            const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!text) return [];
            const parsed = JSON.parse(text);
            return Array.isArray(parsed) ? parsed : [];
          })
        );

        const normalized: any[] = [];
        const seenTexts = new Set(pool.map((p: any) => p.question_text));
        for (const item of generatedBatches.flat()) {
          if (!item?.question_text || seenTexts.has(item.question_text)) continue;
          seenTexts.add(item.question_text);
          const correct = String(item.correct_option || 'A').trim().charAt(0).toUpperCase();
          normalized.push({
            exam_standard: examStandard,
            subject: subject.trim(),
            exam_year: String(new Date().getFullYear()),
            topic: topicFilter || (isWeaknessDrill ? 'Weakness Drill' : 'AI Practice'),
            difficulty: 'medium',
            question_text: String(item.question_text),
            option_a: String(item.option_a || ''),
            option_b: String(item.option_b || ''),
            option_c: String(item.option_c || ''),
            option_d: String(item.option_d || ''),
            correct_option: ['A', 'B', 'C', 'D'].includes(correct) ? correct : 'A',
            explanation: item.explanation || null,
          });
        }

        if (normalized.length > 0) {
          const texts = normalized.map((n) => n.question_text);
          const { data: existingRows } = await supabase
            .from('platform_question_bank')
            .select('question_text')
            .in('question_text', texts);
          const existingSet = new Set((existingRows || []).map((r: any) => r.question_text));
          const toInsert = normalized.filter((n) => !existingSet.has(n.question_text));
          if (toInsert.length > 0) {
            await supabase.from('platform_question_bank').insert(toInsert);
          }
          pool = [...pool, ...normalized];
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
