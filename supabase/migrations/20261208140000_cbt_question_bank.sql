-- Phase 2: Shared Platform Past Question Vault
-- Table: public.platform_question_bank

CREATE TABLE IF NOT EXISTS public.platform_question_bank (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_standard TEXT NOT NULL CHECK (exam_standard IN ('COMMON_ENTRANCE', 'BECE', 'WAEC', 'NECO', 'JAMB', 'IGCSE')),
  subject TEXT NOT NULL,
  exam_year TEXT DEFAULT '2024',
  topic TEXT DEFAULT 'General',
  difficulty TEXT CHECK (difficulty IN ('easy', 'medium', 'hard')) DEFAULT 'medium',
  question_text TEXT NOT NULL,
  option_a TEXT NOT NULL,
  option_b TEXT NOT NULL,
  option_c TEXT NOT NULL,
  option_d TEXT NOT NULL,
  correct_option TEXT NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
  explanation TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_qb_standard_subject ON public.platform_question_bank(exam_standard, subject);

ALTER TABLE public.platform_question_bank ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Readable by all authenticated users" ON public.platform_question_bank;
CREATE POLICY "Readable by all authenticated users" ON public.platform_question_bank FOR SELECT USING (true);

DROP POLICY IF EXISTS "Writable by service role" ON public.platform_question_bank;
CREATE POLICY "Writable by service role" ON public.platform_question_bank FOR ALL USING (true) WITH CHECK (true);

-- Pre-seed Starter Vault across COMMON_ENTRANCE, BECE, WAEC, NECO, JAMB, IGCSE
INSERT INTO public.platform_question_bank (exam_standard, subject, exam_year, topic, difficulty, question_text, option_a, option_b, option_c, option_d, correct_option, explanation) VALUES
-- COMMON_ENTRANCE
('COMMON_ENTRANCE', 'Mathematics', '2024', 'Fractions & Percentages', 'easy', 'What is 25% of 200?', '25', '50', '75', '100', 'B', '25% of 200 = (25/100) × 200 = 50.'),
('COMMON_ENTRANCE', 'Mathematics', '2024', 'Geometry', 'easy', 'How many sides does a hexagon have?', '5', '6', '7', '8', 'B', 'A hexagon is a polygon with 6 sides.'),
('COMMON_ENTRANCE', 'English Language', '2024', 'Parts of Speech', 'easy', 'Choose the correct plural form of "child":', 'childs', 'childes', 'children', 'childrens', 'C', '"Children" is the irregular plural of "child".'),
('COMMON_ENTRANCE', 'Quantitative Reasoning', '2024', 'Number Series', 'medium', 'Find the missing number in the sequence: 3, 6, 12, 24, ___', '36', '42', '48', '54', 'C', 'Each term is multiplied by 2: 24 × 2 = 48.'),
('COMMON_ENTRANCE', 'Verbal Reasoning', '2024', 'Antonyms', 'easy', 'Which word is the opposite of "generous"?', 'Kind', 'Stingy', 'Happy', 'Brave', 'B', '"Stingy" is the antonym of "generous".'),

-- BECE
('BECE', 'Basic Science', '2024', 'Matter & Energy', 'easy', 'Which of the following is a renewable source of energy?', 'Coal', 'Petroleum', 'Solar energy', 'Natural gas', 'C', 'Solar energy is replenished naturally and is renewable.'),
('BECE', 'Mathematics', '2024', 'Algebra', 'medium', 'Solve for x: 3x + 5 = 20', '3', '5', '7', '15', 'B', '3x = 15, so x = 5.'),
('BECE', 'English', '2024', 'Concord', 'medium', 'Neither the teacher nor the students ___ in the hall.', 'was', 'were', 'is', 'has', 'B', 'With "neither...nor", the verb agrees with the nearer subject ("students", plural).'),
('BECE', 'Social Studies', '2024', 'Civic Values', 'easy', 'The green colour on the Nigerian flag represents:', 'Peace', 'Agriculture', 'Strength', 'Unity', 'B', 'Green represents Nigeria''s rich agricultural land.'),
('BECE', 'Basic Science', '2024', 'Human Biology', 'easy', 'Which organ pumps blood throughout the human body?', 'Lungs', 'Liver', 'Heart', 'Kidney', 'C', 'The heart is the muscular organ that pumps blood.'),

-- WAEC
('WAEC', 'Physics', '2024', 'Mechanics', 'medium', 'What is the SI unit of force?', 'Joule', 'Newton', 'Watt', 'Pascal', 'B', 'Force is measured in Newtons (N).'),
('WAEC', 'Chemistry', '2024', 'Atomic Structure', 'medium', 'What is the atomic number of Carbon?', '4', '6', '8', '12', 'B', 'Carbon has 6 protons, so its atomic number is 6.'),
('WAEC', 'Biology', '2024', 'Cell Biology', 'easy', 'Which organelle is known as the powerhouse of the cell?', 'Nucleus', 'Ribosome', 'Mitochondrion', 'Golgi body', 'C', 'Mitochondria generate ATP through cellular respiration.'),
('WAEC', 'Mathematics', '2024', 'Trigonometry', 'medium', 'What is the value of sin 30°?', '0', '0.5', '0.866', '1', 'B', 'sin 30° = 1/2 = 0.5.'),
('WAEC', 'Economics', '2024', 'Demand & Supply', 'medium', 'When the price of a normal good rises, quantity demanded usually:', 'Increases', 'Decreases', 'Remains constant', 'Doubles', 'B', 'By the law of demand, price and quantity demanded move inversely.'),

-- NECO
('NECO', 'Physics', '2024', 'Electricity', 'medium', 'Ohm''s law states that V = IR. What does R represent?', 'Current', 'Voltage', 'Resistance', 'Power', 'C', 'R stands for electrical resistance measured in Ohms.'),
('NECO', 'Chemistry', '2024', 'Acids & Bases', 'easy', 'What is the pH of pure neutral water at 25°C?', '0', '5', '7', '14', 'C', 'Pure water has a neutral pH of 7.'),
('NECO', 'Biology', '2024', 'Photosynthesis', 'easy', 'Which gas is absorbed by plants during photosynthesis?', 'Oxygen', 'Nitrogen', 'Carbon dioxide', 'Hydrogen', 'C', 'Plants absorb CO2 to synthesize glucose.'),
('NECO', 'Government', '2024', 'Constitutionalism', 'medium', 'Nigeria became a Republic in which year?', '1960', '1963', '1966', '1979', 'B', 'Nigeria became a Republic on October 1, 1963.'),
('NECO', 'English', '2024', 'Figures of Speech', 'medium', '"The classroom was a zoo" is an example of:', 'Simile', 'Metaphor', 'Personification', 'Hyperbole', 'B', 'A metaphor directly equates two unrelated things without "like" or "as".'),

-- JAMB
('JAMB', 'Use of English', '2024', 'Lexis & Structure', 'medium', 'Choose the option nearest in meaning to "ephemeral":', 'Permanent', 'Short-lived', 'Ancient', 'Famous', 'B', '"Ephemeral" means lasting for a very short time.'),
('JAMB', 'Mathematics', '2024', 'Calculus', 'medium', 'Differentiate y = 3x² with respect to x:', '3x', '6x', '6x²', 'x³', 'B', 'dy/dx of 3x² = 2 × 3x = 6x.'),
('JAMB', 'Physics', '2024', 'Waves & Optics', 'medium', 'Which of the following waves is longitudinal?', 'Light wave', 'Radio wave', 'Sound wave', 'X-ray', 'C', 'Sound waves are longitudinal mechanical waves.'),
('JAMB', 'Chemistry', '2024', 'Organic Chemistry', 'medium', 'What is the general formula for alkanes?', 'CnH2n', 'CnH2n+2', 'CnH2n-2', 'CnHn', 'B', 'Alkanes are saturated hydrocarbons with general formula CnH2n+2.'),
('JAMB', 'Biology', '2024', 'Genetics', 'medium', 'Which blood group is known as the universal donor?', 'AB+', 'A+', 'B-', 'O-', 'D', 'O-negative red blood cells lack A, B, and Rh antigens.'),

-- IGCSE
('IGCSE', 'Mathematics', '2024', 'Coordinate Geometry', 'medium', 'What is the gradient of the line y = 4x - 7?', '-7', '4', '7', '-4', 'B', 'In y = mx + c, m is the gradient, which is 4.'),
('IGCSE', 'Physics', '2024', 'Kinematics', 'medium', 'The area under a velocity-time graph represents:', 'Acceleration', 'Speed', 'Distance travelled', 'Force', 'C', 'Area under a v-t graph equals displacement/distance travelled.'),
('IGCSE', 'Chemistry', '2024', 'Periodic Table', 'easy', 'Elements in Group 1 of the Periodic Table are known as:', 'Halogens', 'Noble gases', 'Alkali metals', 'Transition metals', 'C', 'Group 1 elements are the alkali metals.'),
('IGCSE', 'Biology', '2024', 'Enzymes', 'medium', 'Most human enzymes have an optimum temperature around:', '10°C', '25°C', '37°C', '75°C', 'C', 'Human body temperature is ~37°C, the optimum for human enzymes.'),
('IGCSE', 'Mathematics', '2024', 'Probability', 'easy', 'A fair six-sided die is rolled. What is the probability of getting an even number?', '1/6', '1/3', '1/2', '2/3', 'C', 'Even numbers are 2, 4, 6 (3 out of 6 = 1/2).');
