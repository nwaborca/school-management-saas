const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'];

export interface GeminiCallOptions {
  apiKey: string;
  prompt: string;
  jsonMode?: boolean;
  maxOutputTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

export async function callGemini({
  apiKey,
  prompt,
  jsonMode = false,
  maxOutputTokens = 8192,
  temperature = 0.7,
  timeoutMs = 20000,
}: GeminiCallOptions): Promise<{ text: string | null; error: string }> {
  let lastError = '';

  const generationConfig: Record<string, any> = { maxOutputTokens, temperature };
  if (jsonMode) {
    generationConfig.responseMimeType = 'application/json';
  }

  for (const model of GEMINI_MODELS) {
    const endpoints = [
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    ];
    if (apiKey.startsWith('AQ.')) {
      endpoints.push(
        `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`
      );
    }

    for (const url of endpoints) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig,
          }),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          lastError = `Gemini (${model}) HTTP ${res.status}: ${errText.slice(0, 180)}`;
          if (res.status === 400 || res.status === 403 || res.status === 404 || res.status === 429 || res.status === 503) {
            continue;
          }
          continue;
        }

        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          return { text, error: '' };
        }
        lastError = `Gemini (${model}) returned empty content`;
      } catch (err: any) {
        lastError = `Gemini (${model}) error: ${err?.message || 'timeout/network'}`;
      } finally {
        clearTimeout(timeoutId);
      }
    }
  }

  return { text: null, error: lastError || 'Gemini request failed' };
}
