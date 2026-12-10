import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });

function normalizeSubject(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'General';
  if (s.includes('english') && !s.includes('literature')) return 'Use of English';
  if (s.includes('literature')) return 'Literature in English';
  if (s === 'maths' || s.includes('mathematics')) return 'Mathematics';
  if (s === 'crk' || s === 'crs' || s.includes('christian')) return 'CRS';
  if (s === 'irk' || s === 'irs' || s.includes('islamic')) return 'IRS';
  if (s.includes('agric')) return 'Agricultural Science';
  if (s.includes('accounting')) return 'Financial Accounting';
  if (s.includes('physics')) return 'Physics';
  if (s.includes('chemistry')) return 'Chemistry';
  if (s.includes('biology')) return 'Biology';
  if (s.includes('economics')) return 'Economics';
  if (s.includes('government')) return 'Government';
  if (s.includes('commerce')) return 'Commerce';
  if (s.includes('geography')) return 'Geography';
  return String(raw).trim();
}

function normalizeItems(items, defaultStandard = 'JAMB', defaultSubject = 'General') {
  const out = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const qText = String(item.question_text || item.question || item.text || '').trim();
    const opts = item.options || item.option || {};
    const optA = String(item.option_a ?? item.a ?? opts.a ?? opts.A ?? '').trim();
    const optB = String(item.option_b ?? item.b ?? opts.b ?? opts.B ?? '').trim();
    const optC = String(item.option_c ?? item.c ?? opts.c ?? opts.C ?? '').trim();
    const optD = String(item.option_d ?? item.d ?? opts.d ?? opts.D ?? '').trim();
    const ans = String(item.correct_option ?? item.answer ?? item.correct_answer ?? item.ans ?? 'A')
      .trim()
      .charAt(0)
      .toUpperCase();

    if (!qText || !optA || !optB || !optC || !optD || !['A', 'B', 'C', 'D'].includes(ans)) continue;

    out.push({
      exam_standard: String(item.exam_standard || item.examType || defaultStandard).toUpperCase(),
      subject: normalizeSubject(item.subject || defaultSubject),
      exam_year: String(item.exam_year || item.examyear || item.year || '2024'),
      topic: String(item.topic || 'Past Question'),
      difficulty: 'medium',
      question_text: qText,
      option_a: optA,
      option_b: optB,
      option_c: optC,
      option_d: optD,
      correct_option: ans,
      explanation: item.explanation || item.solution || null,
    });
  }
  return out;
}

async function fetchJsonSafe(url) {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(url, {
      headers: { 'User-Agent': 'school-management-saas-vault-seeder', Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(t);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function main() {
  console.log('Searching GitHub & Hugging Face for open-source JAMB/WAEC past questions...');
  const collected = new Map();

  // 1. GitHub Repositories Search
  const ghSearch = await fetchJsonSafe(
    'https://api.github.com/search/repositories?q=jamb+past+questions+json+OR+waec+past+questions+json&sort=stars&per_page=10'
  );
  const repos = ghSearch?.items || [];
  console.log(`Found ${repos.length} GitHub repositories.`);

  for (const repo of repos.slice(0, 6)) {
    const branch = repo.default_branch || 'main';
    const tree = await fetchJsonSafe(`https://api.github.com/repos/${repo.full_name}/git/trees/${branch}?recursive=1`);
    const jsonFiles = (tree?.tree || [])
      .filter((f) => f.type === 'blob' && f.path.toLowerCase().endsWith('.json') && (f.size || 0) < 2_500_000)
      .slice(0, 8);

    for (const file of jsonFiles) {
      const rawUrl = `https://raw.githubusercontent.com/${repo.full_name}/${branch}/${file.path}`;
      const data = await fetchJsonSafe(rawUrl);
      const arr = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.questions) ? data.questions : [];
      if (arr.length === 0) continue;

      const lowerPath = file.path.toLowerCase();
      const std = lowerPath.includes('waec') ? 'WAEC' : lowerPath.includes('neco') ? 'NECO' : 'JAMB';
      const baseName = path.basename(file.path, '.json').replace(/[-_]/g, ' ');
      const normalized = normalizeItems(arr, std, baseName);
      for (const q of normalized) {
        if (!collected.has(q.question_text)) collected.set(q.question_text, q);
      }
    }
  }

  // 2. Hugging Face Datasets Search
  for (const term of ['jamb', 'waec']) {
    const hfList = await fetchJsonSafe(`https://huggingface.co/api/datasets?search=${term}&limit=10`);
    if (!Array.isArray(hfList)) continue;
    for (const ds of hfList.slice(0, 4)) {
      const dsInfo = await fetchJsonSafe(`https://huggingface.co/api/datasets/${ds.id}`);
      const siblings = (dsInfo?.siblings || []).filter((s) => s.rfilename?.toLowerCase().endsWith('.json')).slice(0, 3);
      for (const sib of siblings) {
        const rawUrl = `https://huggingface.co/datasets/${ds.id}/resolve/main/${sib.rfilename}`;
        const data = await fetchJsonSafe(rawUrl);
        const arr = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
        if (arr.length === 0) continue;
        const normalized = normalizeItems(arr, term.toUpperCase(), 'General');
        for (const q of normalized) {
          if (!collected.has(q.question_text)) collected.set(q.question_text, q);
        }
      }
    }
  }

  const allUnique = Array.from(collected.values());
  console.log(`Total unique valid MCQs parsed: ${allUnique.length}`);

  let inserted = 0;
  const perSubject = {};

  for (let i = 0; i < allUnique.length; i += 200) {
    const chunk = allUnique.slice(i, i + 200);
    const texts = chunk.map((c) => c.question_text);
    const { data: existing } = await supabase
      .from('platform_question_bank')
      .select('question_text')
      .in('question_text', texts);
    const existingSet = new Set((existing || []).map((r) => r.question_text));
    const toInsert = chunk.filter((c) => !existingSet.has(c.question_text));
    if (toInsert.length > 0) {
      const { error } = await supabase.from('platform_question_bank').insert(toInsert);
      if (!error) {
        inserted += toInsert.length;
        for (const q of toInsert) {
          perSubject[q.subject] = (perSubject[q.subject] || 0) + 1;
        }
      }
    }
  }

  console.log(`Seeded ${inserted} new questions into platform_question_bank.`);
  console.log('Seeded counts per subject:', perSubject);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
