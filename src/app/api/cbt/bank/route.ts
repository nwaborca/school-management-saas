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

export async function GET(req: NextRequest) {
  try {
    const supabase = getAdminSupabase();
    const { searchParams } = req.nextUrl;
    const examStandard = searchParams.get('exam_standard');
    const subject = searchParams.get('subject');
    const examYear = searchParams.get('exam_year');
    const limit = Math.min(Number(searchParams.get('limit')) || 50, 100);
    const summaryOnly = searchParams.get('summary') === 'true';

    if (summaryOnly) {
      const { data, error } = await supabase
        .from('platform_question_bank')
        .select('exam_standard');
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const counts: Record<string, number> = {};
      (data || []).forEach((row: any) => {
        counts[row.exam_standard] = (counts[row.exam_standard] || 0) + 1;
      });
      return NextResponse.json({ counts, total: (data || []).length });
    }

    let query = supabase
      .from('platform_question_bank')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (examStandard && examStandard !== 'ALL') {
      query = query.eq('exam_standard', examStandard);
    }
    if (subject && subject !== 'ALL') {
      query = query.ilike('subject', `%${subject}%`);
    }
    if (examYear && examYear !== 'ALL') {
      query = query.eq('exam_year', examYear);
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    let questions = data || [];

    // Optional external ALOC Nigerian Past Questions API fallback when ALOC_ACCESS_TOKEN is configured
    if (
      questions.length === 0 &&
      process.env.ALOC_ACCESS_TOKEN &&
      subject &&
      ['WAEC', 'NECO', 'JAMB'].includes(examStandard || '')
    ) {
      try {
        const alocType = examStandard === 'JAMB' ? 'utme' : examStandard?.toLowerCase();
        const alocRes = await fetch(
          `https://questions.aloc.com.ng/api/v2/q?subject=${encodeURIComponent(subject.toLowerCase())}&type=${alocType}`,
          { headers: { AccessToken: process.env.ALOC_ACCESS_TOKEN } }
        );
        if (alocRes.ok) {
          const alocJson = await alocRes.json();
          const item = alocJson?.data;
          if (item && item.question) {
            questions = [
              {
                id: `aloc-${item.id || Date.now()}`,
                exam_standard: examStandard,
                subject,
                exam_year: item.examyear || '2024',
                topic: 'Past Question',
                difficulty: 'medium',
                question_text: item.question,
                option_a: item.option?.a || '',
                option_b: item.option?.b || '',
                option_c: item.option?.c || '',
                option_d: item.option?.d || '',
                correct_option: String(item.answer || 'A').toUpperCase(),
                explanation: item.solution || '',
              },
            ];
          }
        }
      } catch {
        // Silently ignore external ALOC errors
      }
    }

    return NextResponse.json({ questions });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = getAdminSupabase();
    const body = await req.json();
    const { questions } = body;

    if (!Array.isArray(questions) || questions.length === 0) {
      return NextResponse.json({ error: 'questions array is required' }, { status: 400 });
    }

    const rows = questions.map((q: any) => ({
      exam_standard: q.exam_standard || 'WAEC',
      subject: q.subject || 'General',
      exam_year: q.exam_year || '2024',
      topic: q.topic || 'General',
      difficulty: q.difficulty || 'medium',
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      correct_option: String(q.correct_option || 'A').toUpperCase(),
      explanation: q.explanation || null,
    }));

    const { data, error } = await supabase
      .from('platform_question_bank')
      .insert(rows)
      .select();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ inserted: (data || []).length, questions: data });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
