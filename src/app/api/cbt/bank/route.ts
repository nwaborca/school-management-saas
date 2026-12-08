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
    const forceLive = searchParams.get('force_live') === 'true';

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
    let source: 'aloc_live' | 'vault_cache' = 'vault_cache';
    let alocError: string | null = null;

    // Trigger live ALOC Station v1 / v2 fetch whenever local count < 10 or force_live=true
    const apiKey = process.env.ALOC_API_KEY || process.env.ALOC_ACCESS_TOKEN;
    if (
      (questions.length < 10 || forceLive) &&
      subject &&
      subject !== 'ALL' &&
      ['WAEC', 'NECO', 'JAMB'].includes(examStandard || '')
    ) {
      if (!apiKey) {
        alocError = 'ALOC_API_KEY is not set in server environment variables. Add it in Vercel Settings -> Environment Variables and redeploy.';
      } else {
        try {
          const examTypeMap: Record<string, string> = {
            JAMB: 'jamb',
            WAEC: 'waec',
            NECO: 'neco',
          };
          const examType = examTypeMap[examStandard || 'JAMB'] || 'jamb';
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

          const normalizeAlocItems = (rawItems: any[]) =>
            rawItems
              .map((item: any) => {
                const baseText = item.text || item.question || '';
                const questionText =
                  item.hasPassage && item.section
                    ? `${item.section}\n\n${baseText}`
                    : baseText;
                const opts = item.options || item.option || {};
                const correct = String(item.correct_answer || item.answer || 'A').trim().charAt(0).toUpperCase();
                if (!questionText || !opts.a || !opts.b || !opts.c || !opts.d) return null;
                return {
                  exam_standard: examStandard,
                  subject: subject.trim(),
                  exam_year: String(item.examyear || item.year || examYear || '2024'),
                  topic: item.topic || 'Past Question',
                  difficulty: 'medium',
                  question_text: questionText,
                  option_a: String(opts.a),
                  option_b: String(opts.b),
                  option_c: String(opts.c),
                  option_d: String(opts.d),
                  correct_option: ['A', 'B', 'C', 'D'].includes(correct) ? correct : 'A',
                  explanation: item.explanation || item.solution || null,
                };
              })
              .filter(Boolean);

          // 1. Try ALOC Station v1
          let v1Url = `https://dev.aloc.com.ng/api/v1/questions?subject=${encodeURIComponent(subjectSlug)}&examType=${examType}&limit=20`;
          if (examYear && examYear !== 'ALL' && examYear.toLowerCase() !== 'all') {
            v1Url += `&year=${encodeURIComponent(examYear)}`;
          }

          let normalized: any[] = [];
          let v1ErrMsg = '';
          try {
            const v1Res = await fetch(v1Url, {
              headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
              cache: 'no-store',
            });
            if (v1Res.ok) {
              const v1Json = await v1Res.json();
              const rawItems = Array.isArray(v1Json?.data) ? v1Json.data : v1Json?.data ? [v1Json.data] : [];
              normalized = normalizeAlocItems(rawItems);
              if (normalized.length === 0) v1ErrMsg = 'v1 returned 0 items';
            } else {
              const snippet = (await v1Res.text()).slice(0, 140);
              v1ErrMsg = `v1 HTTP ${v1Res.status}: ${snippet}`;
            }
          } catch (e: any) {
            v1ErrMsg = `v1 error: ${e?.message || 'network error'}`;
          }

          // 2. Fallback to ALOC v2 if v1 failed or returned 0 items
          if (normalized.length === 0) {
            const v2Type = examStandard === 'JAMB' ? 'utme' : examType;
            const v2Url = `https://questions.aloc.com.ng/api/v2/m?subject=${encodeURIComponent(subjectSlug)}&type=${v2Type}`;
            try {
              const v2Res = await fetch(v2Url, {
                headers: { AccessToken: apiKey, Accept: 'application/json' },
                cache: 'no-store',
              });
              if (v2Res.ok) {
                const v2Json = await v2Res.json();
                const rawItems = Array.isArray(v2Json?.data) ? v2Json.data : v2Json?.data ? [v2Json.data] : [];
                normalized = normalizeAlocItems(rawItems);
                if (normalized.length === 0) {
                  alocError = `${v1ErrMsg}; v2 returned 0 items`;
                }
              } else {
                const snippet = (await v2Res.text()).slice(0, 140);
                alocError = `${v1ErrMsg}; v2 HTTP ${v2Res.status}: ${snippet}`;
              }
            } catch (e: any) {
              alocError = `${v1ErrMsg}; v2 error: ${e?.message || 'network error'}`;
            }
          }

          if (normalized.length > 0) {
            const texts = normalized.map((n: any) => n.question_text);
            const { data: existingRows } = await supabase
              .from('platform_question_bank')
              .select('question_text')
              .in('question_text', texts);
            const existingSet = new Set((existingRows || []).map((r: any) => r.question_text));
            const toInsert = normalized.filter((n: any) => !existingSet.has(n.question_text));

            if (toInsert.length > 0) {
              await supabase.from('platform_question_bank').insert(toInsert);
            }

            const localTextSet = new Set(questions.map((q: any) => q.question_text));
            const newForUi = normalized
              .filter((n: any) => !localTextSet.has(n.question_text))
              .map((n: any, idx: number) => ({
                id: `aloc-${Date.now()}-${idx}`,
                ...n,
              }));
            questions = [...questions, ...newForUi];
            source = 'aloc_live';
            alocError = null;
          }
        } catch (e: any) {
          alocError = e?.message || 'ALOC fetch failed';
        }
      }
    }

    return NextResponse.json({ questions, source, aloc_error: alocError });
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
