import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const examStandard = body.exam_standard || 'WAEC';
    const subject = body.subject || 'General';
    const topic = body.topic || 'General';
    const count = Math.min(Math.max(Number(body.count) || 5, 1), 60);

    const buildPrompt = (batchSize: number) => `Generate ${batchSize} unique multiple-choice questions for ${examStandard} ${subject} on the topic "${topic}".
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
        const combined = results.flat();
        if (combined.length > 0) {
          return NextResponse.json({ questions: combined.slice(0, count), source: 'gemini' });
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
