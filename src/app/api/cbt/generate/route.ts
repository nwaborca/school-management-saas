import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const examStandard = body.exam_standard || 'WAEC';
    const subject = body.subject || 'General';
    const topic = body.topic || 'General';
    const count = Math.min(Math.max(Number(body.count) || 5, 1), 20);

    const prompt = `Generate ${count} multiple-choice questions for ${examStandard} ${subject} on the topic "${topic}".
Return ONLY a valid JSON array of objects, each with keys:
"question_text", "option_a", "option_b", "option_c", "option_d", "correct_option" ("A"|"B"|"C"|"D"), "explanation".`;

    // 1. Try Gemini API if configured
    if (process.env.GEMINI_API_KEY) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: 'application/json' },
            }),
          }
        );
        if (res.ok) {
          const json = await res.json();
          const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed) && parsed.length > 0) {
              return NextResponse.json({ questions: parsed, source: 'gemini' });
            }
          }
        }
      } catch {}
    }

    // 2. Try OpenAI API if configured
    if (process.env.OPENAI_API_KEY) {
      try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.4,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          const text = json?.choices?.[0]?.message?.content;
          if (text) {
            const cleaned = text.replace(/```json|```/g, '').trim();
            const parsed = JSON.parse(cleaned);
            if (Array.isArray(parsed) && parsed.length > 0) {
              return NextResponse.json({ questions: parsed, source: 'openai' });
            }
          }
        }
      } catch {}
    }

    // 3. Clean syllabus-templated fallback when no AI key is configured
    const fallback = Array.from({ length: count }).map((_, i) => ({
      question_text: `[${examStandard} ${subject}] Sample ${topic} question #${i + 1}: Which principle best applies to ${topic}?`,
      option_a: `Primary ${topic} principle`,
      option_b: `Secondary ${topic} law`,
      option_c: `Inverse ${topic} theorem`,
      option_d: `None of the above`,
      correct_option: 'A',
      explanation: `Configure GEMINI_API_KEY or OPENAI_API_KEY in .env.local for live AI-generated ${examStandard} questions.`,
    }));

    return NextResponse.json({ questions: fallback, source: 'template' });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
