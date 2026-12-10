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
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

const missing = [];
if (!SUPABASE_URL) missing.push('NEXT_PUBLIC_SUPABASE_URL');
if (!SUPABASE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY)');
if (!GEMINI_API_KEY) missing.push('GEMINI_API_KEY (or GOOGLE_API_KEY)');

if (missing.length > 0) {
  console.error(`Missing required environment variable(s) in .env.local: ${missing.join(', ')}`);
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
const CHECKPOINT_PATH = path.resolve(process.cwd(), 'scripts/.vault-seed-checkpoint.json');

const SYLLABUS = {
  'Use of English': [
    'Lexis and Structure', 'Synonyms', 'Antonyms', 'Idioms and Figurative Expressions',
    'Sentence Completion', 'Concord and Subject-Verb Agreement', 'Prepositions and Phrasal Verbs',
    'Stress and Emphatic Stress', 'Vowel Sounds', 'Consonant Sounds', 'Clauses and Phrases',
    'Direct and Indirect Speech', 'Question Tags', 'Registers: Medicine and Health',
    'Registers: Law and Judiciary', 'Registers: Finance and Banking', 'Registers: Technology and ICT',
    'Comprehension Inference', 'Active and Passive Voice', 'Conditional Sentences',
    'Modals and Auxiliary Verbs', 'Punctuation and Mechanics', 'Spelling and Word Formation',
    'Sentence Interpretation and Equivalence',
  ],
  'Mathematics': [
    'Number Bases', 'Fractions, Decimals and Approximation', 'Indices and Logarithms', 'Surds',
    'Sets and Venn Diagrams', 'Quadratic Equations', 'Variation', 'Inequalities',
    'Arithmetic and Geometric Progressions', 'Binary Operations', 'Matrices and Determinants',
    'Euclidean Geometry', 'Circle Theorems', 'Trigonometry', 'Mensuration',
    'Coordinate Geometry', 'Differentiation', 'Integration', 'Probability', 'Statistics',
  ],
  'Physics': [
    'Units, Dimensions and Measurements', 'Scalars and Vectors', 'Motion and Kinematics',
    'Newton Laws and Momentum', 'Work, Energy and Power', 'Equilibrium of Forces',
    'Simple Harmonic Motion', 'Gravitational Field', 'Heat and Temperature', 'Gas Laws',
    'Waves and Sound', 'Light and Optics', 'Electrostatics', 'Current Electricity',
    'Electrical Energy and Power', 'Magnetism and Electromagnetism', 'Electromagnetic Induction',
    'Alternating Current Circuits', 'Atomic and Nuclear Physics', 'Electronics and Semiconductors',
  ],
  'Chemistry': [
    'Particulate Nature of Matter', 'Atomic Structure and Periodicity', 'Chemical Bonding',
    'Stoichiometry and Mole Concept', 'Gas Laws and Kinetic Theory', 'Acids, Bases and Salts',
    'Redox Reactions', 'Electrochemistry', 'Chemical Energetics', 'Rates of Chemical Reaction',
    'Chemical Equilibrium', 'Water and Solutions', 'Air and Noble Gases', 'Halogens and Their Compounds',
    'Nitrogen and Sulphur', 'Metals and Extraction', 'Alkanes and Alkenes',
    'Alkynes and Benzene', 'Alkanols and Alkanoic Acids', 'Polymers and Biotechnology',
  ],
  'Biology': [
    'Classification of Living Things', 'Cell Structure and Functions', 'Osmosis and Diffusion',
    'Nutrition in Plants and Animals', 'Cellular Respiration', 'Transport in Plants and Animals',
    'Excretion and Homeostasis', 'Support and Movement', 'Nervous Coordination',
    'Hormonal Coordination', 'Reproduction in Plants', 'Reproduction in Animals',
    'Growth and Development', 'Genetics and Heredity', 'Variation and Evolution',
    'Ecology and Ecosystems', 'Population Ecology', 'Microorganisms and Health',
    'Conservation of Natural Resources', 'Adaptation of Organisms',
  ],
  'Economics': [
    'Basic Concepts of Economics', 'Economic Systems', 'Production and Factors of Production',
    'Division of Labour and Specialization', 'Theory of Demand', 'Theory of Supply',
    'Price Determination and Equilibrium', 'Elasticity of Demand and Supply', 'Theory of Consumer Behaviour',
    'Theory of Cost and Revenue', 'Market Structures', 'Business Organizations',
    'Population and Labour Market', 'Money and Inflation', 'Banking and Financial Institutions',
    'Public Finance and Taxation', 'National Income Accounting', 'International Trade',
    'Balance of Payments', 'Economic Growth and Development',
  ],
  'Government': [
    'Basic Concepts of Government', 'Forms of Government', 'Arms of Government',
    'Constitutions and Constitutionalism', 'Rule of Law and Fundamental Rights', 'Separation of Powers',
    'Federalism and Unitary Systems', 'Political Parties and Pressure Groups', 'Electoral Systems and Processes',
    'Public Opinion and Mass Media', 'Pre-Colonial Political Systems in Nigeria', 'Colonial Administration in West Africa',
    'Nationalism in Nigeria', 'Constitutional Development in Nigeria', 'Military Rule in Nigeria',
    'Local Government Administration', 'Nigerian Foreign Policy', 'ECOWAS and African Union',
    'United Nations Organization', 'Commonwealth of Nations',
  ],
  'Literature in English': [
    'Genres of Literature', 'Figures of Speech', 'Poetic Devices and Sound Patterns',
    'Elements of Drama', 'Elements of Prose', 'African Poetry Analysis',
    'Non-African Poetry Analysis', 'African Drama Themes', 'Non-African Drama Themes',
    'African Prose Characterization', 'Non-African Prose Characterization', 'Literary Appreciation',
    'Irony, Satire and Symbolism', 'Tone, Mood and Atmosphere', 'Plot Structure and Conflict',
    'Point of View and Narrative Technique', 'Tragedy and Comedy', 'Oral Literature',
    'Meter and Rhyme Scheme', 'Unseen Prose and Poetry',
  ],
  'CRS': [
    'Creation and the Fall of Man', 'Covenant with Abraham', 'Joseph in Egypt',
    'Moses and the Exodus', 'The Ten Commandments', 'Leadership of Joshua and Judges',
    'Saul and David', 'Solomon and the Divided Kingdom', 'Elijah and Elisha',
    'Prophets Amos and Hosea', 'Prophets Isaiah and Jeremiah', 'The Birth and Baptism of Jesus',
    'Temptation of Jesus', 'The Sermon on the Mount', 'Parables of the Kingdom',
    'Miracles of Jesus', 'The Passion, Death and Resurrection', 'The Great Commission and Pentecost',
    'Missionary Journeys of Paul', 'Christian Living and Social Responsibility',
  ],
  'IRS': [
    'Revelation and Preservation of the Quran', 'Selected Surahs and Tafsir', 'Hadith and Sunnah',
    'Articles of Faith (Iman)', 'Pillars of Islam: Salat', 'Pillars of Islam: Zakat',
    'Pillars of Islam: Sawm', 'Pillars of Islam: Hajj', 'Life of Prophet Muhammad in Makkah',
    'Life of Prophet Muhammad in Madinah', 'The Rightly Guided Caliphs', 'Islamic Moral Values',
    'Family Life in Islam', 'Islamic Economic Principles', 'Sources of Shariah',
    'Spread of Islam in West Africa',
  ],
  'Financial Accounting': [
    'Nature and Purpose of Accounting', 'Accounting Concepts and Conventions', 'Books of Original Entry',
    'Double Entry Bookkeeping', 'Cash Book and Petty Cash', 'Bank Reconciliation Statements',
    'Trial Balance and Correction of Errors', 'Control Accounts', 'Trading, Profit and Loss Account',
    'Balance Sheet Adjustments', 'Depreciation of Fixed Assets', 'Bad Debts and Provisions',
    'Incomplete Records and Single Entry', 'Non-Profit Making Organizations', 'Manufacturing Accounts',
    'Partnership Accounts', 'Company Accounts and Shares', 'Departmental Accounts',
    'Branch Accounts', 'Public Sector Accounting',
  ],
  'Commerce': [
    'Scope and Functions of Commerce', 'Occupation and Production', 'Home Trade and Retail',
    'Wholesale Trade', 'Foreign Trade and Documents', 'Balance of Trade and Payments',
    'Sole Proprietorship and Partnership', 'Limited Liability Companies', 'Public Enterprises',
    'Cooperative Societies', 'Trade Associations', 'Money and Banking',
    'Insurance Principles and Types', 'Transportation', 'Communication',
    'Warehousing', 'Advertising and Sales Promotion', 'Consumer Protection',
    'Business Environment and Law', 'Stock Exchange and Capital Market',
  ],
  'Agricultural Science': [
    'Meaning and Importance of Agriculture', 'Agricultural Ecology', 'Soil Formation and Profile',
    'Soil Fertility and Conservation', 'Crop Production and Husbandry', 'Pasture and Forage Crops',
    'Forestry and Agroforestry', 'Ornamental Plants', 'Crop Diseases and Pests',
    'Weeds and Weed Control', 'Animal Nutrition', 'Livestock Management: Poultry',
    'Livestock Management: Ruminants', 'Animal Health and Diseases', 'Fisheries and Aquaculture',
    'Agricultural Mechanization', 'Farm Surveying and Planning', 'Agricultural Economics',
    'Agricultural Marketing', 'Agricultural Extension',
  ],
  'Geography': [
    'Earth as a Planet', 'Rocks and Landforms', 'Weathering and Mass Wasting',
    'Action of Rivers and Glaciers', 'Action of Wind and Waves', 'Weather and Climate',
    'Climatic Regions of the World', 'Vegetation and Soils', 'Environmental Hazards',
    'Map Reading and Interpretation', 'Statistical Diagrams', 'Population Geography',
    'Settlement Geography', 'Agriculture in Nigeria', 'Mineral Resources in Nigeria',
    'Manufacturing Industries', 'Transportation and Trade', 'ECOWAS Regional Geography',
    'GIS and Remote Sensing', 'Conservation of Resources',
  ],
};

function loadCheckpoint() {
  try {
    if (fs.existsSync(CHECKPOINT_PATH)) {
      return new Set(JSON.parse(fs.readFileSync(CHECKPOINT_PATH, 'utf8')));
    }
  } catch {}
  return new Set();
}

function saveCheckpoint(doneSet) {
  fs.writeFileSync(CHECKPOINT_PATH, JSON.stringify(Array.from(doneSet), null, 2));
}

function extractJsonArray(raw) {
  const start = raw.indexOf('[');
  const end = raw.lastIndexOf(']');
  const slice = start !== -1 && end > start ? raw.slice(start, end + 1) : raw;
  const parsed = JSON.parse(slice);
  return Array.isArray(parsed) ? parsed : [];
}

let loggedFirstFailure = false;

async function generateTopicBatch(subject, topic, examStandard, attempt = 0) {
  const prompt = `Generate 25 unique, exam-standard multiple-choice questions for ${examStandard} ${subject} on the topic "${topic}".
Every question MUST include a clear, step-by-step "explanation".
Return ONLY a valid JSON array of objects, each with keys:
"question_text", "option_a", "option_b", "option_c", "option_d", "correct_option" ("A"|"B"|"C"|"D"), "explanation".`;

  const models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'];
  for (const model of models) {
    const endpoints = [
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
    ];
    if (GEMINI_API_KEY.startsWith('AQ.')) {
      endpoints.push(
        `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`
      );
    }

    for (const url of endpoints) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': GEMINI_API_KEY,
          },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              maxOutputTokens: 8192,
              temperature: 0.75,
            },
          }),
        });
        if ((res.status === 429 || res.status === 503) && attempt < 2) {
          clearTimeout(timeoutId);
          await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
          return generateTopicBatch(subject, topic, examStandard, attempt + 1);
        }
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          if (!loggedFirstFailure) {
            loggedFirstFailure = true;
            console.error(`[First Failure] ${model} (${url.split('/models/')[0]}) HTTP ${res.status}: ${errBody.slice(0, 300)}`);
          }
          continue;
        }
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) continue;
        const parsed = extractJsonArray(text);
        if (parsed.length > 0) return parsed;
      } catch (err) {
        if (!loggedFirstFailure) {
          loggedFirstFailure = true;
          console.error(`[First Failure] ${model} error:`, err?.message || err);
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }
  }
  return [];
}

async function main() {
  const doneSet = loadCheckpoint();
  console.log(`Loaded checkpoint: ${doneSet.size} completed topics.`);

  // Fetch existing question_text prefixes to guarantee zero duplicates
  const existingSet = new Set();
  const { data: existingRows } = await supabase
    .from('platform_question_bank')
    .select('question_text')
    .limit(10000);
  (existingRows || []).forEach((r) => {
    if (r.question_text) existingSet.add(r.question_text.slice(0, 100).trim().toLowerCase());
  });
  console.log(`Loaded ${existingSet.size} existing question signatures for deduplication.`);

  const tasks = [];
  let idx = 0;
  for (const [subject, topics] of Object.entries(SYLLABUS)) {
    for (const topic of topics) {
      const key = `${subject}::${topic}`;
      if (!doneSet.has(key)) {
        const std = idx % 2 === 0 ? 'JAMB' : idx % 3 === 0 ? 'NECO' : 'WAEC';
        tasks.push({ subject, topic, key, std });
      }
      idx++;
    }
  }

  console.log(`Remaining topics to seed: ${tasks.length}`);
  let totalInserted = 0;
  let cursor = 0;

  async function worker(workerId) {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      if (!task) break;
      const rawItems = await generateTopicBatch(task.subject, task.topic, task.std);
      const toInsert = [];
      for (const item of rawItems) {
        const qText = String(item?.question_text || '').trim();
        const sig = qText.slice(0, 100).trim().toLowerCase();
        const ans = String(item?.correct_option || 'A').trim().charAt(0).toUpperCase();
        if (!qText || existingSet.has(sig) || !item.option_a || !item.option_b || !item.option_c || !item.option_d) {
          continue;
        }
        existingSet.add(sig);
        toInsert.push({
          exam_standard: task.std,
          subject: task.subject,
          exam_year: '2024',
          topic: task.topic,
          difficulty: 'medium',
          question_text: qText,
          option_a: String(item.option_a),
          option_b: String(item.option_b),
          option_c: String(item.option_c),
          option_d: String(item.option_d),
          correct_option: ['A', 'B', 'C', 'D'].includes(ans) ? ans : 'A',
          explanation: item.explanation || null,
        });
      }

      if (toInsert.length > 0) {
        const { error } = await supabase.from('platform_question_bank').insert(toInsert);
        if (!error) {
          totalInserted += toInsert.length;
          doneSet.add(task.key);
          saveCheckpoint(doneSet);
          console.log(`[W${workerId}] +${toInsert.length} Qs | ${task.std} ${task.subject} - ${task.topic} (Total new: ${totalInserted})`);
        } else {
          console.warn(`[W${workerId}] Insert error on ${task.subject} - ${task.topic}:`, error.message);
        }
      }
    }
  }

  await Promise.all([worker(1), worker(2), worker(3)]);
  console.log(`Done! Total new questions inserted this run: ${totalInserted}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
