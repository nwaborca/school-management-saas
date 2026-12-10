import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const maxDuration = 60;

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
    const useVaultFirst = body.use_vault_first !== false;
    const allowAiFallback = body.allow_ai_fallback !== false;
    const vaultOnly = Boolean(body.vault_only);
    const excludeTexts: string[] = Array.isArray(body.exclude_texts) ? body.exclude_texts.slice(0, 60) : [];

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

    // 0. Vault-first lookup when requested
    let cached: any[] = [];
    if (useVaultFirst) {
      try {
        const supabase = getAdminSupabase();
        if (supabase) {
          const aliases = getSubjectAliases(subject);
          const orFilter = aliases.map((a) => `subject.ilike.%${a}%`).join(',');
          const { data: bankRows } = await supabase
            .from('platform_question_bank')
            .select('question_text, option_a, option_b, option_c, option_d, correct_option, explanation')
            .ilike('exam_standard', examStandard)
            .or(orFilter)
            .limit(Math.max(count * 3, 120));
          if (bankRows && bankRows.length > 0) {
            const excludeSet = new Set(excludeTexts.map((t) => t.trim().toLowerCase()));
            const filtered = excludeSet.size > 0
              ? bankRows.filter((r: any) => !excludeSet.has(String(r.question_text || '').slice(0, 80).trim().toLowerCase()))
              : bankRows;
            cached = [...filtered].sort(() => Math.random() - 0.5).slice(0, count);
          }
        }
      } catch {}
    }

    if (vaultOnly || !allowAiFallback) {
      return NextResponse.json({ questions: cached, source: 'vault' });
    }

    const needed = Math.max(0, count - cached.length);
    if (needed === 0 && cached.length > 0) {
      return NextResponse.json({ questions: cached, source: 'vault' });
    }

    const excludeNote =
      excludeTexts.length > 0
        ? `\nDo NOT repeat or paraphrase any of these already-generated questions:\n- ${excludeTexts.join('\n- ')}`
        : '';

    const buildPrompt = (batchSize: number) => `Generate ${batchSize} unique, exam-standard multiple-choice questions for ${examStandard} ${subject} on the topic "${topic}".${excludeNote}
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
    let remaining = needed;
    while (remaining > 0) {
      const next = Math.min(15, remaining);
      batchSizes.push(next);
      remaining -= next;
    }

    const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
    let lastGeminiError = '';

    const extractJsonArray = (raw: string): any[] => {
      const start = raw.indexOf('[');
      const end = raw.lastIndexOf(']');
      const slice = start !== -1 && end > start ? raw.slice(start, end + 1) : raw;
      const parsed = JSON.parse(slice);
      return Array.isArray(parsed) ? parsed : [];
    };

    const fetchGeminiChunk = async (batchSize: number): Promise<any[]> => {
      for (const model of GEMINI_MODELS) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 20000);
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                contents: [{ parts: [{ text: buildPrompt(batchSize) }] }],
                generationConfig: {
                  responseMimeType: 'application/json',
                  maxOutputTokens: 8192,
                  temperature: 0.7,
                },
              }),
            }
          );
          if (!res.ok) {
            const errText = await res.text().catch(() => '');
            lastGeminiError = `Gemini (${model}) HTTP ${res.status}: ${errText.slice(0, 160)}`;
            continue;
          }
          const json = await res.json();
          const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (!text) {
            lastGeminiError = `Gemini (${model}) returned empty content`;
            continue;
          }
          const parsed = extractJsonArray(text);
          if (parsed.length > 0) return parsed;
          lastGeminiError = `Gemini (${model}) returned 0 parsed items`;
        } catch (err: any) {
          lastGeminiError = `Gemini (${model}) error: ${err?.message || 'timeout/network'}`;
        } finally {
          clearTimeout(timeoutId);
        }
      }
      return [];
    };

    // 1. Try Gemini API if configured
    if (process.env.GEMINI_API_KEY) {
      try {
        const results = await Promise.all(batchSizes.map((batchSize) => fetchGeminiChunk(batchSize)));
        const generated = results.flat().slice(0, needed);
        const combined = [...cached, ...generated].slice(0, count);
        if (combined.length > 0) {
          // Auto-cache newly generated questions into platform_question_bank
          if (generated.length > 0) {
            try {
              const supabase = getAdminSupabase();
              if (supabase) {
                const texts = generated.map((q: any) => q.question_text).filter(Boolean);
                const { data: existing } = await supabase
                  .from('platform_question_bank')
                  .select('question_text')
                  .in('question_text', texts);
                const existingSet = new Set((existing || []).map((r: any) => r.question_text));
                const toInsert = generated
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
          }
          return NextResponse.json({
            questions: combined,
            source: cached.length > 0 ? 'vault+gemini' : 'gemini',
          });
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
      {
        error: lastGeminiError || 'AI question generation failed. Verify GEMINI_API_KEY is valid and try again.',
        questions: [],
      },
      { status: 502 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
