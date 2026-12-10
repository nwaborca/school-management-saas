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

function normalizeSubjectName(raw: string): string {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return 'General';
  if (s.includes('english') && !s.includes('literature')) return 'Use of English';
  if (s.includes('literature')) return 'Literature in English';
  if (s === 'maths' || s.includes('mathematics')) return 'Mathematics';
  if (s === 'crk' || s === 'crs' || s.includes('christian')) return 'CRS';
  if (s === 'irk' || s === 'irs' || s.includes('islamic')) return 'IRS';
  if (s.includes('agric')) return 'Agricultural Science';
  if (s.includes('accounting')) return 'Financial Accounting';
  return raw.trim();
}

export async function GET() {
  try {
    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from('platform_question_bank')
      .select('exam_standard, subject');

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const byStandard: Record<string, Record<string, number>> = {};
    const bySubject: Record<string, number> = {};

    (data || []).forEach((row: any) => {
      const std = row.exam_standard || 'WAEC';
      const subj = normalizeSubjectName(row.subject || 'General');
      if (!byStandard[std]) byStandard[std] = {};
      byStandard[std][subj] = (byStandard[std][subj] || 0) + 1;
      bySubject[subj] = (bySubject[subj] || 0) + 1;
    });

    return NextResponse.json({
      total: (data || []).length,
      by_standard: byStandard,
      by_subject: bySubject,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = getAdminSupabase();
    const body = await req.json();
    const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
    const defaultStandard = String(body.default_exam_standard || 'JAMB').toUpperCase();
    const defaultSubject = normalizeSubjectName(String(body.default_subject || 'General'));

    if (rawQuestions.length === 0) {
      return NextResponse.json({ error: 'questions array is required' }, { status: 400 });
    }

    const normalizedMap = new Map<string, any>();
    for (const item of rawQuestions) {
      const qText = String(item.question_text || item.question || item.text || '').trim();
      const opts = item.options || item.option || {};
      const optA = String(item.option_a ?? item.a ?? opts.a ?? opts.A ?? '').trim();
      const optB = String(item.option_b ?? item.b ?? opts.b ?? opts.B ?? '').trim();
      const optC = String(item.option_c ?? item.c ?? opts.c ?? opts.C ?? '').trim();
      const optD = String(item.option_d ?? item.d ?? opts.d ?? opts.D ?? '').trim();
      const rawAns = String(item.correct_option ?? item.answer ?? item.correct_answer ?? item.ans ?? 'A')
        .trim()
        .charAt(0)
        .toUpperCase();

      if (!qText || !optA || !optB || !optC || !optD || !['A', 'B', 'C', 'D'].includes(rawAns)) {
        continue;
      }

      if (!normalizedMap.has(qText)) {
        normalizedMap.set(qText, {
          exam_standard: String(item.exam_standard || item.examType || defaultStandard).toUpperCase(),
          subject: normalizeSubjectName(String(item.subject || defaultSubject)),
          exam_year: String(item.exam_year || item.examyear || item.year || '2024'),
          topic: String(item.topic || 'Past Question'),
          difficulty: 'medium',
          question_text: qText,
          option_a: optA,
          option_b: optB,
          option_c: optC,
          option_d: optD,
          correct_option: rawAns,
          explanation: item.explanation || item.solution || null,
        });
      }
    }

    const uniqueRows = Array.from(normalizedMap.values());
    if (uniqueRows.length === 0) {
      return NextResponse.json({ error: 'No valid multiple-choice questions found in payload' }, { status: 400 });
    }

    // Deduplicate against existing platform_question_bank in chunks of 200
    let inserted = 0;
    for (let i = 0; i < uniqueRows.length; i += 200) {
      const chunk = uniqueRows.slice(i, i + 200);
      const texts = chunk.map((c) => c.question_text);
      const { data: existing } = await supabase
        .from('platform_question_bank')
        .select('question_text')
        .in('question_text', texts);
      const existingSet = new Set((existing || []).map((r: any) => r.question_text));
      const toInsert = chunk.filter((c) => !existingSet.has(c.question_text));
      if (toInsert.length > 0) {
        const { error: insErr } = await supabase.from('platform_question_bank').insert(toInsert);
        if (!insErr) inserted += toInsert.length;
      }
    }

    return NextResponse.json({
      success: true,
      received: rawQuestions.length,
      valid: uniqueRows.length,
      inserted,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
