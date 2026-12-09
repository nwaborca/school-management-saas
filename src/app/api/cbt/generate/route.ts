import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const examStandard = body.exam_standard || 'WAEC';
    const subject = body.subject || 'General';
    const topic = body.topic || 'General';
    const count = Math.min(Math.max(Number(body.count) || 5, 1), 100);

    const buildPrompt = (batchSize: number) => `Generate ${batchSize} unique, exam-standard multiple-choice questions for ${examStandard} ${subject} on the topic "${topic}".
Every question MUST include a clear, step-by-step "explanation" explaining why the correct option is right.
Return ONLY a valid JSON array of objects, each with keys:
"question_text", "option_a", "option_b", "option_c", "option_d", "correct_option" ("A"|"B"|"C"|"D"), "explanation".`;

    if (!process.env.GEMINI_API_KEY && !process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        {
          error:
            'AI Generator requires GEMINI_API_KEY in Vercel Environment Variables. Add your Google AI Studio key and redeploy.',
        },
        { status: 400 }
      );
    }

    const batchSizes: number[] = [];
    let remaining = count;
    while (remaining > 0) {
      const next = Math.min(20, remaining);
      batchSizes.push(next);
      remaining -= next;
    }

    // 1. Try Gemini API (gemini-4-hydrogen) if configured
    if (process.env.GEMINI_API_KEY) {
      try {
        const results = await Promise.all(
          batchSizes.map(async (batchSize) => {
            const res = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${process.env.GEMINI_API_KEY}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contents: [{ parts: [{ text: buildPrompt(batchSize) }] }],
                  generationConfig: { responseMimeType: 'application/json' },
                }),
              }
            );
            if (!res.ok) return [];
            const json = await res.json();
            const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!text) return [];
            const parsed = JSON.parse(text);
            return Array.isArray(parsed) ? parsed : [];
          })
        );
        const combined = results.flat().slice(0, count);
        if (combined.length > 0) {
          // Auto-cache generated questions into platform_question_bank
          try {
            const supabase = getAdminSupabase();
            if (supabase) {
              const texts = combined.map((q: any) => q.question_text).filter(Boolean);
              const { data: existing } = await supabase
                .from('platform_question_bank')
                .select('question_text')
                .in('question_text', texts);
              const existingSet = new Set((existing || []).map((r: any) => r.question_text));
              const toInsert = combined
                .filter((q: any) => q.question_text && !existingSet.has(q.question_text))
                .map((q: any) => ({
                  exam_standard: examStandard,
                  subject: subject.trim(),
                  exam_year: String(new Date().getFullYear()),
                  topic: topic.trim(),
                  difficulty: 'medium',
                  question_text: q.question_text,
                  option_a: String(q.option_a || ''),
                  option_b: String(q.option_b || ''),
                  option_c: String(q.option_c || ''),
                  option_d: String(q.option_d || ''),
                  correct_option: ['A', 'B', 'C', 'D'].includes(String(q.correct_option).toUpperCase())
                    ? String(q.correct_option).toUpperCase()
                    : 'A',
                  explanation: q.explanation || null,
                }));
              if (toInsert.length > 0) {
                await supabase.from('platform_question_bank').insert(toInsert);
              }
            }
          } catch {}
          return NextResponse.json({ questions: combined, source: 'gemini' });
        }
      } catch {}
    }

    // 2. Try OpenAI API if configured
    if (process.env.OPENAI_API_KEY) {
      try {
        const results = await Promise.all(
          batchSizes.map(async (batchSize) => {
            const res = await fetch('https://api.openai.com/v1/chat/completions', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
              },
              body: JSON.stringify({
                model: 'gpt-4o-mini',
                messages: [{ role: 'user', content: buildPrompt(batchSize) }],
                temperature: 0.4,
              }),
            });
            if (!res.ok) return [];
            const json = await res.json();
            const text = json?.choices?.[0]?.message?.content;
            if (!text) return [];
            const cleaned = text.replace(/```json|```/g, '').trim();
            const parsed = JSON.parse(cleaned);
            return Array.isArray(parsed) ? parsed : [];
          })
        );
        const combined = results.flat();
        if (combined.length > 0) {
          return NextResponse.json({ questions: combined.slice(0, count), source: 'openai' });
        }
      } catch {}
    }

    return NextResponse.json(
      { error: 'AI question generation failed. Verify GEMINI_API_KEY is valid and try again.' },
      { status: 502 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
