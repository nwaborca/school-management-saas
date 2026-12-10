import { NextRequest, NextResponse } from 'next/server';
import { callGemini } from '@/lib/geminiClient';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      question_text: questionText,
      option_a: optionA,
      option_b: optionB,
      option_c: optionC,
      option_d: optionD,
      correct_option: correctOption,
      student_answer: studentAnswer,
      subject,
    } = body;

    if (!questionText || !correctOption) {
      return NextResponse.json({ error: 'question_text and correct_option are required' }, { status: 400 });
    }

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not configured in environment variables.' },
        { status: 400 }
      );
    }

    const prompt = `You are a friendly, patient ${subject || 'Nigerian secondary school'} tutor.
A student got this multiple-choice question wrong:
Question: ${questionText}
A) ${optionA || ''}
B) ${optionB || ''}
C) ${optionC || ''}
D) ${optionD || ''}
Student picked: ${studentAnswer || 'No answer'}
Correct option: ${correctOption}

Explain in simple, encouraging language:
1. Why ${correctOption} is the right answer (step by step).
2. Why the student's choice (${studentAnswer || 'none'}) is a common trap/mistake.
3. One short, concrete worked example so the student remembers it forever.
Keep it concise (under 180 words).`;

    const { text: explanation, error } = await callGemini({
      apiKey: process.env.GEMINI_API_KEY,
      prompt,
      jsonMode: false,
      maxOutputTokens: 1024,
      temperature: 0.6,
    });
    if (!explanation) {
      return NextResponse.json({ error: error || 'Failed to generate tutor explanation.' }, { status: 502 });
    }

    return NextResponse.json({ explanation: explanation.trim() });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
