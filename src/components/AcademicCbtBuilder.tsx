'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  Plus,
  Trash2,
  Upload,
  CheckCircle2,
  BookOpen,
  Clock,
  Users,
  RefreshCw,
  Eye,
  FileText,
  Sparkles,
  ArrowLeft,
} from 'lucide-react';

interface CbtExam {
  id: string;
  school_id: string;
  title: string;
  exam_mode: 'single_subject' | 'multi_subject';
  exam_standard: string;
  class_level: string;
  subject: string;
  subjects_config?: { subject: string; question_count: number; max_marks: number }[];
  term: string;
  assessment_slot: 'none' | 'ca1' | 'ca2' | 'exam';
  duration_minutes: number;
  total_marks: number;
  status: 'draft' | 'published' | 'closed';
  question_count?: number;
  created_at: string;
}

interface CbtQuestion {
  id: string;
  exam_id: string;
  subject: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
  explanation?: string;
  marks: number;
}

interface ParsedQuestion {
  subject: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
  explanation?: string;
  marks: number;
}

function parseBulkQuestions(raw: string, subjectTag: string): ParsedQuestion[] {
  const blocks = raw
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  const parsed: ParsedQuestion[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 5) continue;

    let questionText = lines[0].replace(/^\d+[\.\)]\s*/, '').trim();
    let optionA = '';
    let optionB = '';
    let optionC = '';
    let optionD = '';
    let correct: 'A' | 'B' | 'C' | 'D' | '' = '';
    let explanation = '';

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const optAMatch = line.match(/^A[\)\.\:]\s*(.+)$/i);
      const optBMatch = line.match(/^B[\)\.\:]\s*(.+)$/i);
      const optCMatch = line.match(/^C[\)\.\:]\s*(.+)$/i);
      const optDMatch = line.match(/^D[\)\.\:]\s*(.+)$/i);
      const ansMatch = line.match(/^(?:Answer|Ans|Correct)\s*[\:\-]?\s*([ABCD])/i);
      const expMatch = line.match(/^(?:Explanation|Exp|Reason)\s*[\:\-]?\s*(.+)$/i);

      if (optAMatch) optionA = optAMatch[1].trim();
      else if (optBMatch) optionB = optBMatch[1].trim();
      else if (optCMatch) optionC = optCMatch[1].trim();
      else if (optDMatch) optionD = optDMatch[1].trim();
      else if (ansMatch) correct = ansMatch[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
      else if (expMatch) explanation = expMatch[1].trim();
      else if (!optionA) questionText += ' ' + line;
    }

    if (questionText && optionA && optionB && optionC && optionD && correct) {
      parsed.push({
        subject: subjectTag || 'General',
        question_text: questionText,
        option_a: optionA,
        option_b: optionB,
        option_c: optionC,
        option_d: optionD,
        correct_option: correct,
        explanation: explanation || undefined,
        marks: 1,
      });
    }
  }

  return parsed;
}

export function AcademicCbtBuilder() {
  const { currentSchool, currentUser, classes, schoolInfo } = useApp();
  const schoolId = currentSchool?.id || currentUser?.school_id;

  const [exams, setExams] = useState<CbtExam[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedExam, setSelectedExam] = useState<CbtExam | null>(null);
  const [subView, setSubView] = useState<'list' | 'questions' | 'results'>('list');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Create Exam Form
  const [title, setTitle] = useState('');
  const [examMode, setExamMode] = useState<'single_subject' | 'multi_subject'>('single_subject');
  const [examStandard, setExamStandard] = useState('SCHOOL');
  const [classLevel, setClassLevel] = useState(classes[0]?.name || 'SS3 Arm A');
  const [subject, setSubject] = useState('Mathematics');
  const [multiSubjectsText, setMultiSubjectsText] = useState('English, Mathematics, Physics, Chemistry');
  const [assessmentSlot, setAssessmentSlot] = useState<'none' | 'ca1' | 'ca2' | 'exam'>('ca1');
  const [autoSyncGradebook, setAutoSyncGradebook] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [totalMarks, setTotalMarks] = useState(100);

  // Questions & Bulk Paste
  const [questions, setQuestions] = useState<CbtQuestion[]>([]);
  const [questionSourceTab, setQuestionSourceTab] = useState<'vault' | 'ai' | 'paste'>('vault');
  const [bulkText, setBulkText] = useState('');
  const [bulkSubjectTag, setBulkSubjectTag] = useState('Mathematics');
  const [savingQuestions, setSavingQuestions] = useState(false);

  // Vault State
  const [vaultStandard, setVaultStandard] = useState('WAEC');
  const [vaultSubject, setVaultSubject] = useState('ALL');
  const [vaultBatchSize, setVaultBatchSize] = useState<number>(15);
  const [vaultQuestions, setVaultQuestions] = useState<any[]>([]);
  const [selectedVaultIds, setSelectedVaultIds] = useState<Record<string, boolean>>({});
  const [loadingVault, setLoadingVault] = useState(false);
  const [vaultStatus, setVaultStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [vaultInventory, setVaultInventory] = useState<{ total: number; by_subject: Record<string, number> }>({
    total: 0,
    by_subject: {},
  });
  const [uploadingVault, setUploadingVault] = useState(false);

  // AI Generator State
  const [aiMode, setAiMode] = useState<'single' | 'combo'>('single');
  const [aiStandard, setAiStandard] = useState('WAEC');
  const [aiSubject, setAiSubject] = useState('Physics');
  const [aiTopic, setAiTopic] = useState('');
  const [aiCount, setAiCount] = useState(5);
  const [aiGenerated, setAiGenerated] = useState<any[]>([]);
  const [generatingAi, setGeneratingAi] = useState(false);

  // Department Combo Suite State
  const [comboDept, setComboDept] = useState<'Science' | 'Arts' | 'Commercial' | 'Custom'>('Science');
  const [comboSubjects, setComboSubjects] = useState<string[]>(['Use of English', 'Mathematics', 'Physics', 'Chemistry']);
  const [comboCustomInput, setComboCustomInput] = useState('');
  const [comboPerSubject, setComboPerSubject] = useState<number | 'JAMB_OFFICIAL'>(15);
  const [comboPreviewTab, setComboPreviewTab] = useState<string>('ALL');
  const [comboProgress, setComboProgress] = useState<string | null>(null);
  const [comboError, setComboError] = useState<string | null>(null);
  const stopComboRef = useRef(false);
  const comboAbortRef = useRef<AbortController | null>(null);

  // Manual Single Question State
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualQ, setManualQ] = useState({
    question_text: '',
    option_a: '',
    option_b: '',
    option_c: '',
    option_d: '',
    correct_option: 'A' as 'A' | 'B' | 'C' | 'D',
    explanation: '',
  });
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);

  // Attempts / Results
  const [attempts, setAttempts] = useState<any[]>([]);
  const [syncingGradebook, setSyncingGradebook] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const loadExams = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/cbt?action=exams&schoolId=${encodeURIComponent(schoolId)}`);
      const data = await res.json();
      if (data.exams) setExams(data.exams);
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const loadQuestions = async (exam: CbtExam) => {
    if (!schoolId) return;
    const res = await fetch(`/api/cbt?action=questions&schoolId=${encodeURIComponent(schoolId)}&examId=${encodeURIComponent(exam.id)}`);
    const data = await res.json();
    setQuestions(data.questions || []);
    setBulkSubjectTag(exam.exam_mode === 'multi_subject' ? (exam.subject.split(',')[0]?.trim() || 'English') : exam.subject);
  };

  const loadAttempts = async (exam: CbtExam) => {
    if (!schoolId) return;
    const res = await fetch(`/api/cbt?action=attempts&schoolId=${encodeURIComponent(schoolId)}&examId=${encodeURIComponent(exam.id)}`);
    const data = await res.json();
    setAttempts(data.attempts || []);
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !title.trim()) return;

    const subjectsArr = examMode === 'multi_subject'
      ? multiSubjectsText.split(',').map((s) => s.trim()).filter(Boolean)
      : [subject.trim()];

    const res = await fetch('/api/cbt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_exam',
        schoolId,
        exam: {
          created_by: currentUser?.id || null,
          title: title.trim(),
          exam_mode: examMode,
          exam_standard: examStandard,
          class_level: classLevel,
          subject: subjectsArr.join(', '),
          subjects_config: subjectsArr.map((s) => ({
            subject: s,
            question_count: 10,
            max_marks: Math.round(totalMarks / subjectsArr.length),
            auto_sync_gradebook: examMode === 'single_subject' && assessmentSlot !== 'none' ? autoSyncGradebook : false,
          })),
          term: schoolInfo.term || '1st Term',
          assessment_slot: examMode === 'multi_subject' ? 'none' : assessmentSlot,
          duration_minutes: durationMinutes,
          total_marks: totalMarks,
          status: 'draft',
        },
      }),
    });
    const data = await res.json();
    if (data.exam) {
      setIsCreateOpen(false);
      setTitle('');
      await loadExams();
      showToast('CBT Exam created!');
    }
  };

  const handleTogglePublish = async (exam: CbtExam): Promise<boolean> => {
    if (!schoolId) return false;
    const nextStatus = exam.status === 'published' ? 'draft' : 'published';
    if (nextStatus === 'published') {
      const qCount = selectedExam?.id === exam.id ? questions.length : exam.question_count || 0;
      if (qCount === 0) {
        showToast('Cannot publish an exam with 0 questions. Add questions first.');
        return false;
      }
      if (
        selectedExam?.id === exam.id &&
        questions.some((q) => !['A', 'B', 'C', 'D'].includes(String(q.correct_option || '').toUpperCase()))
      ) {
        showToast('Every question must have a valid correct option (A–D) before publishing.');
        return false;
      }
    }
    await fetch('/api/cbt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_exam',
        schoolId,
        examId: exam.id,
        updates: { status: nextStatus },
      }),
    });
    await loadExams();
    showToast(nextStatus === 'published' ? 'Exam published to Student Hall!' : 'Exam moved to Draft.');
    return true;
  };

  const handleDeleteExam = async (examId: string) => {
    if (!schoolId || !confirm('Delete this CBT exam and all its questions?')) return;
    await fetch('/api/cbt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_exam', schoolId, examId }),
    });
    await loadExams();
    showToast('Exam deleted.');
  };

  const detectedQuestions = useMemo(() => parseBulkQuestions(bulkText, bulkSubjectTag), [bulkText, bulkSubjectTag]);

  const handleSaveBulkQuestions = async () => {
    if (!schoolId || !selectedExam || detectedQuestions.length === 0) return;
    setSavingQuestions(true);
    try {
      const res = await fetch('/api/cbt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_add_questions',
          schoolId,
          examId: selectedExam.id,
          questions: detectedQuestions,
        }),
      });
      if (res.ok) {
        setBulkText('');
        await loadQuestions(selectedExam);
        await loadExams();
        showToast(`Saved ${detectedQuestions.length} questions!`);
      }
    } finally {
      setSavingQuestions(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!schoolId || !selectedExam) return;
    await fetch('/api/cbt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_question', schoolId, questionId }),
    });
    await loadQuestions(selectedExam);
    await loadExams();
  };

  const loadVaultInventory = useCallback(async () => {
    try {
      const res = await fetch('/api/cbt/vault-seed');
      if (res.ok) {
        const data = await res.json();
        setVaultInventory({ total: data.total || 0, by_subject: data.by_subject || {} });
      }
    } catch {}
  }, []);

  const loadVault = useCallback(async (forceLive = false) => {
    setLoadingVault(true);
    if (forceLive) setVaultStatus(null);
    loadVaultInventory();
    try {
      const params = new URLSearchParams({
        exam_standard: vaultStandard,
        subject: vaultSubject,
        limit: String(vaultBatchSize),
      });
      if (forceLive) params.set('force_live', 'true');
      const res = await fetch(`/api/cbt/bank?${params.toString()}`);
      const data = await res.json();
      setVaultQuestions(data.questions || []);
      setSelectedVaultIds({});
      if (data.source === 'aloc_live') {
        const msg = `Fetched ${(data.questions || []).length} live ${vaultStandard} questions from ALOC.`;
        setVaultStatus({ type: 'success', message: msg });
        if (forceLive) showToast(msg);
      } else if (data.aloc_error) {
        setVaultStatus({ type: 'error', message: data.aloc_error });
        if (forceLive) showToast(`ALOC: ${data.aloc_error}`);
      } else if (forceLive) {
        setVaultStatus({ type: 'success', message: `Loaded ${(data.questions || []).length} cached vault questions.` });
      }
    } finally {
      setLoadingVault(false);
    }
  }, [vaultStandard, vaultSubject]);

  useEffect(() => {
    if (subView === 'questions' && questionSourceTab === 'vault') {
      loadVault();
    }
  }, [subView, questionSourceTab, loadVault]);

  const handleVaultFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVault(true);
    setVaultStatus(null);
    try {
      const text = await file.text();
      let parsed: any[] = [];
      if (file.name.toLowerCase().endsWith('.json')) {
        const json = JSON.parse(text);
        parsed = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : Array.isArray(json?.questions) ? json.questions : [];
      } else {
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        if (lines.length > 1) {
          const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
            const row: Record<string, string> = {};
            headers.forEach((h, idx) => {
              row[h] = cols[idx] || '';
            });
            parsed.push(row);
          }
        }
      }
      if (parsed.length === 0) {
        setVaultStatus({ type: 'error', message: 'No valid questions found in uploaded file.' });
        return;
      }
      const res = await fetch('/api/cbt/vault-seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questions: parsed,
          default_exam_standard: vaultStandard,
          default_subject: vaultSubject !== 'ALL' ? vaultSubject : 'General',
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setVaultStatus({
          type: 'success',
          message: `Uploaded ${data.inserted} new questions (${data.valid} valid) to Past Question Vault!`,
        });
        await loadVault(false);
      } else {
        setVaultStatus({ type: 'error', message: data.error || 'Upload failed.' });
      }
    } catch (err: any) {
      setVaultStatus({ type: 'error', message: err?.message || 'Invalid JSON/CSV file.' });
    } finally {
      setUploadingVault(false);
      e.target.value = '';
    }
  };

  const handleImportVault = async () => {
    if (!schoolId || !selectedExam) return;
    const picked = vaultQuestions.filter((q) => selectedVaultIds[q.id]);
    if (picked.length === 0) return;
    setSavingQuestions(true);
    try {
      const examSubjects = selectedExam.subject.split(',').map((s) => s.trim()).filter(Boolean);
      const resolveSubjectTag = (candidate?: string) => {
        if (selectedExam.exam_mode !== 'multi_subject') {
          return selectedExam.subject;
        }
        const raw = (candidate || '').trim();
        if (raw) {
          const matched = examSubjects.find((s) => s.toLowerCase() === raw.toLowerCase());
          if (matched) return matched;
        }
        return raw || bulkSubjectTag || examSubjects[0] || selectedExam.subject;
      };
      const payload = picked.map((q) => ({
        subject: resolveSubjectTag(vaultSubject !== 'ALL' ? vaultSubject : q.subject),
        question_text: q.question_text,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        correct_option: q.correct_option,
        explanation: q.explanation || undefined,
        marks: 1,
      }));
      const res = await fetch('/api/cbt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_add_questions',
          schoolId,
          examId: selectedExam.id,
          questions: payload,
        }),
      });
      if (res.ok) {
        setSelectedVaultIds({});
        await loadQuestions(selectedExam);
        await loadExams();
        showToast(`Imported ${payload.length} questions from Past Question Vault!`);
      }
    } finally {
      setSavingQuestions(false);
    }
  };

  const handleGenerateAi = async () => {
    if (!aiTopic.trim()) return;
    setGeneratingAi(true);
    try {
      const res = await fetch('/api/cbt/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exam_standard: aiStandard,
          subject: aiSubject,
          topic: aiTopic.trim(),
          count: aiCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiGenerated([]);
        showToast(data.error || 'Failed to generate AI questions.');
        return;
      }
      setAiGenerated(data.questions || []);
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleSelectComboDept = (dept: 'Science' | 'Arts' | 'Commercial' | 'Custom') => {
    setComboDept(dept);
    if (dept === 'Science') setComboSubjects(['Use of English', 'Mathematics', 'Physics', 'Chemistry']);
    else if (dept === 'Arts') setComboSubjects(['Use of English', 'Literature in English', 'Government', 'CRS']);
    else if (dept === 'Commercial') setComboSubjects(['Use of English', 'Mathematics', 'Economics', 'Financial Accounting']);
    else setComboSubjects(['Use of English']);
  };

  const getComboSubjectCount = (subj: string) => {
    if (comboPerSubject === 'JAMB_OFFICIAL') {
      return subj.toLowerCase().includes('english') ? 60 : 40;
    }
    return comboPerSubject;
  };

  const getComboTotalCount = () =>
    comboSubjects.reduce((sum, subj) => sum + getComboSubjectCount(subj), 0);

  const handleGenerateComboSuite = async () => {
    if (comboSubjects.length === 0) return;
    setGeneratingAi(true);
    setComboPreviewTab('ALL');
    setComboError(null);
    stopComboRef.current = false;
    const allCollected: any[] = [];
    try {
      for (let i = 0; i < comboSubjects.length; i++) {
        if (stopComboRef.current) break;
        const subj = comboSubjects[i];
        const targetCount = getComboSubjectCount(subj);
        const subjectQuestions: any[] = [];
        const seenTexts = new Set<string>();

        const addUnique = (items: any[]) => {
          for (const q of items) {
            const norm = String(q?.question_text || '').trim().toLowerCase();
            if (!norm || seenTexts.has(norm)) continue;
            seenTexts.add(norm);
            subjectQuestions.push({ ...q, subject: subj });
            if (subjectQuestions.length >= targetCount) break;
          }
        };

        // 1. Fast Vault-only lookup (< 200ms)
        setComboProgress(`Checking Vault for ${subj} (${i + 1}/${comboSubjects.length})...`);
        try {
          const vaultRes = await fetch('/api/cbt/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              exam_standard: aiStandard,
              subject: subj,
              topic: `${aiStandard} ${subj} Core Syllabus`,
              count: targetCount,
              use_vault_first: true,
              vault_only: true,
            }),
          });
          if (vaultRes.ok) {
            const vData = await vaultRes.json();
            addUnique(vData.questions || []);
            if (subjectQuestions.length > 0) {
              setAiGenerated([...allCollected, ...subjectQuestions]);
            }
          }
        } catch {}

        // 2. Client-side 15-Q batch loop until targetCount is reached
        const maxAttempts = Math.ceil(targetCount / 12) + 2;
        let attempts = 0;
        while (subjectQuestions.length < targetCount && attempts < maxAttempts && !stopComboRef.current) {
          attempts += 1;
          const batchCount = Math.min(15, targetCount - subjectQuestions.length);
          setComboProgress(
            `Generating ${subj} (${i + 1}/${comboSubjects.length}): ${subjectQuestions.length}/${targetCount} Qs...`
          );
          const controller = new AbortController();
          comboAbortRef.current = controller;
          const timeoutId = setTimeout(() => controller.abort(), 35000);
          try {
            const res = await fetch('/api/cbt/generate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                exam_standard: aiStandard,
                subject: subj,
                topic: `${aiStandard} ${subj} Core Syllabus`,
                count: batchCount,
                exclude_texts: subjectQuestions.map((q) => String(q.question_text || '').slice(0, 80)),
              }),
            });
            const data = await res.json().catch(() => null);
            if (res.ok && data?.questions) {
              addUnique(data.questions || []);
              setAiGenerated([...allCollected, ...subjectQuestions]);
            } else {
              const errMsg = data?.error || `HTTP ${res.status} while generating ${subj}`;
              setComboError(errMsg);
              showToast(errMsg);
            }
          } catch {
            // Keep partial results and continue
          } finally {
            clearTimeout(timeoutId);
            comboAbortRef.current = null;
          }
        }

        allCollected.push(...subjectQuestions);
        setAiGenerated([...allCollected]);
      }

      if (allCollected.length === 0) {
        showToast('Failed to generate combo suite. Verify GEMINI_API_KEY is configured.');
      }
    } finally {
      setGeneratingAi(false);
      setComboProgress(null);
      comboAbortRef.current = null;
    }
  };

  const handleAddAiToExam = async () => {
    if (!schoolId || !selectedExam || aiGenerated.length === 0) return;
    setSavingQuestions(true);
    try {
      const examSubjects = selectedExam.subject.split(',').map((s) => s.trim()).filter(Boolean);
      const resolvedAiSubject =
        selectedExam.exam_mode !== 'multi_subject'
          ? selectedExam.subject
          : examSubjects.find((s) => s.toLowerCase() === aiSubject.trim().toLowerCase()) ||
            aiSubject ||
            bulkSubjectTag ||
            examSubjects[0] ||
            selectedExam.subject;
      const payload = aiGenerated.map((q) => ({
        subject: q.subject || resolvedAiSubject,
        question_text: q.question_text,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        correct_option: q.correct_option,
        explanation: q.explanation || undefined,
        marks: 1,
      }));
      const res = await fetch('/api/cbt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_add_questions',
          schoolId,
          examId: selectedExam.id,
          questions: payload,
        }),
      });
      if (res.ok) {
        if (
          aiMode === 'combo' &&
          comboPerSubject === 'JAMB_OFFICIAL' &&
          (selectedExam.duration_minutes === 30 || selectedExam.duration_minutes === 60)
        ) {
          await fetch('/api/cbt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'update_exam',
              schoolId,
              examId: selectedExam.id,
              updates: { duration_minutes: 120 },
            }),
          });
          setSelectedExam((prev) => (prev ? { ...prev, duration_minutes: 120 } : prev));
        }
        setAiGenerated([]);
        await loadQuestions(selectedExam);
        await loadExams();
        showToast(`Added ${payload.length} AI-generated questions!`);
      }
    } finally {
      setSavingQuestions(false);
    }
  };

  const handleSaveManualQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !selectedExam || !manualQ.question_text.trim()) return;
    setSavingQuestions(true);
    try {
      if (editingQuestionId) {
        await fetch('/api/cbt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_question',
            schoolId,
            questionId: editingQuestionId,
            updates: { ...manualQ, subject: bulkSubjectTag },
          }),
        });
        setEditingQuestionId(null);
        showToast('Question updated!');
      } else {
        await fetch('/api/cbt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'bulk_add_questions',
            schoolId,
            examId: selectedExam.id,
            questions: [{ ...manualQ, subject: bulkSubjectTag, marks: 1 }],
          }),
        });
        showToast('Question added!');
      }
      setManualQ({
        question_text: '',
        option_a: '',
        option_b: '',
        option_c: '',
        option_d: '',
        correct_option: 'A',
        explanation: '',
      });
      setShowManualForm(false);
      await loadQuestions(selectedExam);
      await loadExams();
    } finally {
      setSavingQuestions(false);
    }
  };

  const handleSyncGradebook = async () => {
    if (!schoolId || !selectedExam) return;
    setSyncingGradebook(true);
    try {
      const res = await fetch('/api/cbt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_gradebook', schoolId, examId: selectedExam.id }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Synced ${data.syncedCount} student scores to Gradebook (${selectedExam.assessment_slot.toUpperCase()})!`);
      } else {
        showToast(data.error || 'Failed to sync gradebook.');
      }
    } finally {
      setSyncingGradebook(false);
    }
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {subView === 'list' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-blue-600" />
                <span>CBT Exam Engine & Question Bank</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Create Single-Subject CA/Exams or Multi-Subject JAMB/Common Entrance mocks with bulk paste.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>New CBT Exam</span>
            </button>
          </div>

          {loading ? (
            <p className="text-xs text-slate-500 py-6 text-center">Loading CBT exams...</p>
          ) : exams.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200">
              <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-700">No CBT exams created yet.</p>
              <p className="text-[11px] text-slate-500 mt-1">Click &quot;New CBT Exam&quot; to build your first test.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {exams.map((ex) => (
                <div key={ex.id} className="p-4 rounded-xl border border-slate-200 bg-white hover:border-blue-200 transition space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold">
                          {ex.exam_standard}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                          {ex.class_level}
                        </span>
                        {ex.assessment_slot !== 'none' && (
                          <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[10px] font-bold uppercase">
                            {ex.assessment_slot}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 truncate">{ex.title}</h3>
                      <p className="text-xs text-slate-500 truncate">{ex.subject}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTogglePublish(ex)}
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                        ex.status === 'published'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {ex.status === 'published' ? 'Published' : 'Draft'}
                    </button>
                  </div>

                  <div className="flex items-center gap-4 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {ex.duration_minutes} mins</span>
                    <span className="flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> {ex.question_count || 0} Qs</span>
                    <span>{ex.total_marks} Marks</span>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedExam(ex);
                        setSubView('questions');
                        loadQuestions(ex);
                      }}
                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Questions</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedExam(ex);
                        setSubView('results');
                        loadAttempts(ex);
                      }}
                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Results</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteExam(ex.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                      title="Delete Exam"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subView === 'questions' && selectedExam && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Exams</span>
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900 truncate">{selectedExam.title} ({questions.length} Qs)</span>
              <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold">
                Visible to: All {selectedExam.class_level} arms
              </span>
              <button
                type="button"
                onClick={async () => {
                  const ok = await handleTogglePublish(selectedExam);
                  if (ok) {
                    setSelectedExam((prev) => prev ? { ...prev, status: prev.status === 'published' ? 'draft' : 'published' } : prev);
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  selectedExam.status === 'published'
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                {selectedExam.status === 'published' ? 'Unpublish (Draft)' : 'Publish Exam'}
              </button>
            </div>
          </div>

          {/* 3-Tab Question Source Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1 border border-slate-200">
              {[
                { key: 'vault', label: 'Past Question Vault' },
                { key: 'ai', label: 'AI Topic Generator' },
                { key: 'paste', label: 'Bulk Paste & Manual' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setQuestionSourceTab(t.key as any)}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                    questionSourceTab === t.key ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {selectedExam.exam_mode === 'multi_subject' && (
              <select
                value={bulkSubjectTag}
                onChange={(e) => setBulkSubjectTag(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700"
              >
                {selectedExam.subject.split(',').map((s) => s.trim()).filter(Boolean).map((s) => (
                  <option key={s} value={s}>Tag: {s}</option>
                ))}
              </select>
            )}
          </div>

          {/* TAB 1: Past Question Vault */}
          {questionSourceTab === 'vault' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              {/* Vault Inventory Summary Bar */}
              <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    Total Vault Questions: {vaultInventory.total.toLocaleString()}
                  </span>
                  <label className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer">
                    {uploadingVault ? 'Uploading...' : 'Upload .JSON / .CSV'}
                    <input
                      type="file"
                      accept=".json,.csv"
                      disabled={uploadingVault}
                      onChange={handleVaultFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                {Object.keys(vaultInventory.by_subject).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(vaultInventory.by_subject)
                      .sort((a, b) => b[1] - a[1])
                      .map(([subj, cnt]) => (
                        <button
                          key={subj}
                          type="button"
                          onClick={() => setVaultSubject(subj)}
                          className={`px-2.5 py-0.5 rounded-full border text-[10px] font-semibold cursor-pointer transition ${
                            vaultSubject === subj
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300'
                          }`}
                        >
                          {subj} ({cnt})
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={vaultStandard}
                    onChange={(e) => setVaultStandard(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                  >
                    {['COMMON_ENTRANCE', 'BECE', 'WAEC', 'NECO', 'JAMB', 'IGCSE'].map((std) => (
                      <option key={std} value={std}>{std}</option>
                    ))}
                  </select>
                  <select
                    value={vaultSubject}
                    onChange={(e) => {
                      const nextSubj = e.target.value;
                      setVaultSubject(nextSubj);
                      if (nextSubj !== 'ALL' && selectedExam) {
                        const examSubjects = selectedExam.subject.split(',').map((s) => s.trim()).filter(Boolean);
                        const match = examSubjects.find(
                          (s) => s.toLowerCase() === nextSubj.toLowerCase() || nextSubj.toLowerCase().includes(s.toLowerCase()) || s.toLowerCase().includes(nextSubj.toLowerCase())
                        );
                        if (match) setBulkSubjectTag(match);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                  >
                    <option value="ALL">All Subjects</option>
                    {[
                      'Use of English',
                      'Mathematics',
                      'Physics',
                      'Chemistry',
                      'Biology',
                      'Economics',
                      'Government',
                      'Literature in English',
                      'Christian Religious Studies',
                      'Commerce',
                      'Financial Accounting',
                      'Agricultural Science',
                      'Basic Science',
                      'Social Studies',
                      'Quantitative Reasoning',
                      'Verbal Reasoning',
                    ].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  {['JAMB', 'WAEC', 'NECO'].includes(vaultStandard) && vaultSubject !== 'ALL' && (
                    <>
                      <select
                        value={vaultBatchSize}
                        onChange={(e) => setVaultBatchSize(Number(e.target.value))}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                      >
                        {[15, 30, 45, 60].map((size) => (
                          <option key={size} value={size}>{size} Qs</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={loadingVault}
                        onClick={() => loadVault(true)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingVault ? 'animate-spin' : ''}`} />
                        <span>Fetch Live (ALOC)</span>
                      </button>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {vaultQuestions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const allSelected = vaultQuestions.every((vq) => selectedVaultIds[vq.id]);
                        if (allSelected) {
                          setSelectedVaultIds({});
                        } else {
                          const next: Record<string, boolean> = {};
                          vaultQuestions.forEach((vq) => {
                            next[vq.id] = true;
                          });
                          setSelectedVaultIds(next);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      {vaultQuestions.every((vq) => selectedVaultIds[vq.id]) ? 'Clear' : 'Select All'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={Object.values(selectedVaultIds).filter(Boolean).length === 0 || savingQuestions}
                    onClick={handleImportVault}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    Import Selected ({Object.values(selectedVaultIds).filter(Boolean).length})
                  </button>
                </div>
              </div>

              {vaultStatus && (
                <div
                  className={`p-2.5 rounded-lg text-xs font-semibold border ${
                    vaultStatus.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {vaultStatus.message}
                </div>
              )}

              {loadingVault ? (
                <p className="text-xs text-slate-500 py-4 text-center">Loading Past Question Vault...</p>
              ) : vaultQuestions.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No vault questions found for this filter.</p>
              ) : (
                <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                  {vaultQuestions.map((vq) => {
                    const isChecked = Boolean(selectedVaultIds[vq.id]);
                    return (
                      <div
                        key={vq.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedVaultIds((prev) => ({ ...prev, [vq.id]: !prev[vq.id] }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedVaultIds((prev) => ({ ...prev, [vq.id]: !prev[vq.id] }));
                          }
                        }}
                        className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer select-none transition ${
                          isChecked
                            ? 'bg-blue-50/70 border-blue-400'
                            : 'bg-white border-slate-200 hover:border-blue-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setSelectedVaultIds((prev) => ({ ...prev, [vq.id]: e.target.checked }))}
                          className="mt-1 cursor-pointer"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">{vq.question_text}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {vq.exam_standard} • {vq.subject} • Ans: {vq.correct_option}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: AI Topic Generator */}
          {questionSourceTab === 'ai' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              {/* Mode Toggle: Single Topic vs Department Combo Suite */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5">
                  <button
                    type="button"
                    onClick={() => setAiMode('single')}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                      aiMode === 'single' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Single Topic
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiMode('combo')}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                      aiMode === 'combo' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Department Combo Suite
                  </button>
                </div>
                <select
                  value={aiStandard}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAiStandard(val);
                    if (val === 'JAMB') setComboPerSubject('JAMB_OFFICIAL');
                    else if (comboPerSubject === 'JAMB_OFFICIAL') setComboPerSubject(15);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                >
                  {['SCHOOL', 'COMMON_ENTRANCE', 'BECE', 'WAEC', 'NECO', 'JAMB', 'IGCSE'].map((std) => (
                    <option key={std} value={std}>{std}</option>
                  ))}
                </select>
              </div>

              {aiMode === 'single' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={aiSubject}
                    onChange={(e) => setAiSubject(e.target.value)}
                    placeholder="Subject (e.g. Chemistry)"
                    className="px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-xs"
                  />
                  <input
                    type="text"
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    placeholder="Topic (e.g. Organic Chemistry)"
                    className="px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-xs"
                  />
                  <div className="flex gap-2">
                    <select value={aiCount} onChange={(e) => setAiCount(Number(e.target.value))} className="px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold">
                      {[5, 10, 15, 20, 30, 40, 50, 60, 80, 100].map((c) => (
                        <option key={c} value={c}>{c} Qs</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={generatingAi || !aiTopic.trim()}
                      onClick={handleGenerateAi}
                      className="flex-1 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      {generatingAi ? 'Generating...' : 'Generate'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Department Preset Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['Science', 'Arts', 'Commercial', 'Custom'] as const).map((dept) => (
                      <button
                        key={dept}
                        type="button"
                        onClick={() => handleSelectComboDept(dept)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
                          comboDept === dept
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {dept}
                      </button>
                    ))}
                  </div>

                  {/* Editable Subject Chips */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {comboSubjects.map((subj) => (
                      <span
                        key={subj}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold"
                      >
                        <span>{subj}</span>
                        <button
                          type="button"
                          onClick={() => setComboSubjects((prev) => prev.filter((s) => s !== subj))}
                          className="hover:text-rose-600 cursor-pointer font-black"
                          title={`Remove ${subj}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>

                  {/* Quick-add Electives */}
                  {comboDept !== 'Custom' && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-500 font-semibold">Quick-add electives:</span>
                      {(comboDept === 'Science'
                        ? ['Biology', 'Agricultural Science', 'Further Mathematics', 'Geography']
                        : comboDept === 'Arts'
                        ? ['IRS', 'History', 'Economics', 'Civic Education']
                        : ['Commerce', 'Government', 'Marketing']
                      )
                        .filter((el) => !comboSubjects.includes(el))
                        .map((el) => (
                          <button
                            key={el}
                            type="button"
                            onClick={() => setComboSubjects((prev) => [...prev, el])}
                            className="px-2 py-0.5 rounded-full bg-white border border-slate-300 hover:border-blue-400 text-slate-700 font-semibold cursor-pointer"
                          >
                            + {el}
                          </button>
                        ))}
                    </div>
                  )}

                  {/* Custom Subject Input + Per-Subject Count + Generate Combo Suite */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 flex-1 min-w-[180px]">
                      <input
                        type="text"
                        value={comboCustomInput}
                        onChange={(e) => setComboCustomInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && comboCustomInput.trim()) {
                            e.preventDefault();
                            const val = comboCustomInput.trim();
                            if (!comboSubjects.includes(val)) setComboSubjects((prev) => [...prev, val]);
                            setComboCustomInput('');
                          }
                        }}
                        placeholder="Add custom subject..."
                        className="flex-1 px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = comboCustomInput.trim();
                          if (val && !comboSubjects.includes(val)) {
                            setComboSubjects((prev) => [...prev, val]);
                            setComboCustomInput('');
                          }
                        }}
                        className="px-2.5 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                    <select
                      value={comboPerSubject}
                      onChange={(e) =>
                        setComboPerSubject(e.target.value === 'JAMB_OFFICIAL' ? 'JAMB_OFFICIAL' : Number(e.target.value))
                      }
                      className="px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                    >
                      <option value="JAMB_OFFICIAL">Official JAMB (60 Eng + 40/sub)</option>
                      {[10, 15, 20, 30, 40].map((c) => (
                        <option key={c} value={c}>{c} Qs / subject</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={generatingAi || comboSubjects.length === 0}
                      onClick={handleGenerateComboSuite}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      {generatingAi
                        ? 'Generating Suite...'
                        : comboPerSubject === 'JAMB_OFFICIAL'
                        ? `Generate UTME Suite (${getComboTotalCount()} Qs • 400-Mark)`
                        : `Generate Combo Suite (${comboSubjects.length} × ${comboPerSubject} = ${getComboTotalCount()} Qs)`}
                    </button>
                    {generatingAi && (
                      <button
                        type="button"
                        onClick={() => {
                          stopComboRef.current = true;
                          comboAbortRef.current?.abort();
                        }}
                        className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Stop &amp; Keep Generated
                      </button>
                    )}
                  </div>
                  {comboProgress && (
                    <p className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 animate-pulse">
                      {comboProgress}
                    </p>
                  )}
                  {comboError && (
                    <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                      {comboError}
                    </p>
                  )}
                  {comboPerSubject === 'JAMB_OFFICIAL' && comboSubjects.length > 0 && (
                    <p className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5 inline-block">
                      {comboSubjects.filter((s) => s.toLowerCase().includes('english')).length > 0 ? '60 Eng + ' : ''}
                      40×{comboSubjects.filter((s) => !s.toLowerCase().includes('english')).length} = {getComboTotalCount()} Qs • 400-Mark UTME (120 mins)
                    </p>
                  )}
                </div>
              )}

              {aiGenerated.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700">Preview ({aiGenerated.length} generated)</span>
                    <button
                      type="button"
                      disabled={savingQuestions}
                      onClick={handleAddAiToExam}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      {aiMode === 'combo' ? `Add Suite to Exam (${aiGenerated.length} Qs)` : 'Add to Exam'}
                    </button>
                  </div>
                  {aiMode === 'combo' && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setComboPreviewTab('ALL')}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                          comboPreviewTab === 'ALL' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                        }`}
                      >
                        All ({aiGenerated.length})
                      </button>
                      {Array.from(new Set(aiGenerated.map((q) => q.subject).filter(Boolean))).map((subj) => (
                        <button
                          key={subj}
                          type="button"
                          onClick={() => setComboPreviewTab(subj)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                            comboPreviewTab === subj ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
                          }`}
                        >
                          {subj} ({aiGenerated.filter((q) => q.subject === subj).length})
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="max-h-60 overflow-y-auto space-y-2">
                    {aiGenerated
                      .filter((gq) => aiMode !== 'combo' || comboPreviewTab === 'ALL' || gq.subject === comboPreviewTab)
                      .map((gq, idx) => (
                        <div key={idx} className="p-3 rounded-lg bg-white border border-slate-200 text-xs">
                          <p className="font-semibold text-slate-900">
                            {gq.subject ? `[${gq.subject}] ` : ''}
                            {idx + 1}. {gq.question_text}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            A: {gq.option_a} • B: {gq.option_b} • C: {gq.option_c} • D: {gq.option_d} (Ans: {gq.correct_option})
                          </p>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Smart Bulk Paste & Manual Entry */}
          {questionSourceTab === 'paste' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>Smart Bulk Paste Question Importer</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuestionId(null);
                    setShowManualForm((p) => !p);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-blue-700 hover:bg-blue-50 cursor-pointer"
                >
                  {showManualForm ? 'Hide Manual Form' : '+ Add Single Question'}
                </button>
              </div>

              {showManualForm && (
                <form onSubmit={handleSaveManualQuestion} className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                  <input
                    type="text"
                    required
                    value={manualQ.question_text}
                    onChange={(e) => setManualQ({ ...manualQ, question_text: e.target.value })}
                    placeholder="Question text"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" required value={manualQ.option_a} onChange={(e) => setManualQ({ ...manualQ, option_a: e.target.value })} placeholder="Option A" className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs" />
                    <input type="text" required value={manualQ.option_b} onChange={(e) => setManualQ({ ...manualQ, option_b: e.target.value })} placeholder="Option B" className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs" />
                    <input type="text" required value={manualQ.option_c} onChange={(e) => setManualQ({ ...manualQ, option_c: e.target.value })} placeholder="Option C" className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs" />
                    <input type="text" required value={manualQ.option_d} onChange={(e) => setManualQ({ ...manualQ, option_d: e.target.value })} placeholder="Option D" className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs" />
                  </div>
                  <div className="flex items-center gap-2">
                    <select value={manualQ.correct_option} onChange={(e) => setManualQ({ ...manualQ, correct_option: e.target.value as any })} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold">
                      <option value="A">Correct: A</option>
                      <option value="B">Correct: B</option>
                      <option value="C">Correct: C</option>
                      <option value="D">Correct: D</option>
                    </select>
                    <input type="text" value={manualQ.explanation} onChange={(e) => setManualQ({ ...manualQ, explanation: e.target.value })} placeholder="Explanation (optional)" className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs" />
                    <button type="submit" disabled={savingQuestions} className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer">
                      {editingQuestionId ? 'Update' : 'Save'}
                    </button>
                  </div>
                </form>
              )}

              <textarea
                rows={5}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={`1. What is the SI unit of force?\nA) Joule\nB) Newton\nC) Watt\nD) Pascal\nAnswer: B\nExplanation: Force is measured in Newtons (N).`}
                className="w-full p-3 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">
                  Detected <span className="text-blue-600 font-bold">{detectedQuestions.length}</span> valid questions
                </span>
                <button
                  type="button"
                  disabled={detectedQuestions.length === 0 || savingQuestions}
                  onClick={handleSaveBulkQuestions}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {savingQuestions ? 'Saving...' : `Import ${detectedQuestions.length} Questions`}
                </button>
              </div>
            </div>
          )}

          {/* Existing Questions */}
          <div className="space-y-2">
            {questions.map((q, idx) => (
              <div key={q.id} className="p-3 rounded-xl border border-slate-200 bg-white flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-900">
                    {idx + 1}. {q.question_text}
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">{q.subject}</span>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    A: {q.option_a} • B: {q.option_b} • C: {q.option_c} • D: {q.option_d}
                  </p>
                  <p className="text-[11px] font-bold text-emerald-700">Answer: {q.correct_option}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setQuestionSourceTab('paste');
                      setShowManualForm(true);
                      setEditingQuestionId(q.id);
                      setManualQ({
                        question_text: q.question_text,
                        option_a: q.option_a,
                        option_b: q.option_b,
                        option_c: q.option_c,
                        option_d: q.option_d,
                        correct_option: q.correct_option,
                        explanation: q.explanation || '',
                      });
                    }}
                    className="px-2 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteQuestion(q.id)}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subView === 'results' && selectedExam && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Exams</span>
            </button>
            {selectedExam.assessment_slot !== 'none' && selectedExam.exam_mode === 'single_subject' && (
              <button
                type="button"
                disabled={syncingGradebook || attempts.length === 0}
                onClick={handleSyncGradebook}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingGradebook ? 'animate-spin' : ''}`} />
                <span>Sync Scores to Gradebook ({selectedExam.assessment_slot.toUpperCase()})</span>
              </button>
            )}
          </div>

          {attempts.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No student submissions yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {attempts.map((att) => (
                <div key={att.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{att.students?.full_name || 'Student'}</p>
                    <p className="text-[11px] text-slate-500">
                      {att.students?.reg_number || ''} • Tab Switches: {att.tab_switches || 0}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-blue-700 tabular-nums">
                      {att.score} / {att.total_marks}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {att.submitted_at ? new Date(att.submitted_at).toLocaleString() : 'In Progress'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create Exam Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleCreateExam} className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900">Create New CBT Exam</h3>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., SS3 First Term Physics CA1"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={examMode}
                onChange={(e) => {
                  const nextMode = e.target.value as any;
                  setExamMode(nextMode);
                  if (nextMode === 'multi_subject' && examStandard === 'JAMB') {
                    setDurationMinutes(120);
                    setTotalMarks(400);
                  }
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              >
                <option value="single_subject">Single-Subject</option>
                <option value="multi_subject">Multi-Subject Combo</option>
              </select>
              <select
                value={examStandard}
                onChange={(e) => {
                  const nextStd = e.target.value;
                  setExamStandard(nextStd);
                  if (nextStd === 'JAMB' && examMode === 'multi_subject') {
                    setDurationMinutes(120);
                    setTotalMarks(400);
                  }
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              >
                <option value="SCHOOL">SCHOOL</option>
                <option value="COMMON_ENTRANCE">COMMON ENTRANCE</option>
                <option value="BECE">BECE</option>
                <option value="WAEC">WAEC</option>
                <option value="NECO">NECO</option>
                <option value="JAMB">JAMB</option>
                <option value="IGCSE">IGCSE</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={classLevel} onChange={(e) => setClassLevel(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 text-xs">
                {classes.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
              {examMode === 'single_subject' ? (
                <select value={assessmentSlot} onChange={(e) => setAssessmentSlot(e.target.value as any)} className="px-3 py-2 rounded-lg border border-slate-200 text-xs">
                  <option value="ca1">CA1 (20%)</option>
                  <option value="ca2">CA2 (20%)</option>
                  <option value="exam">Exam (60%)</option>
                  <option value="none">Practice Only</option>
                </select>
              ) : (
                <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500">Combo Mode</div>
              )}
            </div>
            {examMode === 'single_subject' ? (
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject (e.g., Physics)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            ) : (
              <input
                type="text"
                required
                value={multiSubjectsText}
                onChange={(e) => setMultiSubjectsText(e.target.value)}
                placeholder="Comma-separated subjects (e.g., English, Mathematics, Physics, Chemistry)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-semibold text-slate-500">Duration (mins)</label>
                <input type="number" min={5} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs" />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-slate-500">Total Marks</label>
                <input type="number" min={10} value={totalMarks} onChange={(e) => setTotalMarks(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs" />
              </div>
            </div>
            {examMode === 'single_subject' && assessmentSlot !== 'none' && (
              <label className="flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSyncGradebook}
                  onChange={(e) => setAutoSyncGradebook(e.target.checked)}
                />
                <span>Auto-sync score to Report Card ({assessmentSlot.toUpperCase()}) on submit</span>
              </label>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setIsCreateOpen(false)} className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
                Create Exam
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
