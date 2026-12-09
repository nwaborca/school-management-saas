'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  BookOpen,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Grid,
  Award,
  ArrowLeft,
} from 'lucide-react';

interface StudentCbtHallProps {
  studentId: string;
  classLevel: string;
}

export function StudentCbtHall({ studentId, classLevel }: StudentCbtHallProps) {
  const { currentSchool } = useApp();
  const schoolId = currentSchool?.id;

  const [exams, setExams] = useState<any[]>([]);
  const [attemptsByExam, setAttemptsByExam] = useState<Record<string, any>>({});
  const [allAttempts, setAllAttempts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Instant Class Practice State
  const inferredStandard = useMemo(() => {
    const norm = (classLevel || '').toUpperCase();
    if (norm.includes('PRIMARY') || norm.includes('BASIC')) return 'COMMON_ENTRANCE';
    if (norm.includes('JSS')) return 'BECE';
    return 'JAMB';
  }, [classLevel]);
  const [practiceStandard, setPracticeStandard] = useState<string>(inferredStandard);
  const [practiceSubject, setPracticeSubject] = useState<string>(
    inferredStandard === 'COMMON_ENTRANCE' ? 'Mathematics' : inferredStandard === 'BECE' ? 'Basic Science' : 'Use of English'
  );
  const [practiceTopic, setPracticeTopic] = useState<string>('');
  const [practiceCount, setPracticeCount] = useState<number>(15);
  const [startingPractice, setStartingPractice] = useState(false);
  const [practiceError, setPracticeError] = useState<string | null>(null);

  // Active exam state
  const [activeExam, setActiveExam] = useState<any | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<any | null>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [answers, setAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [activeSubject, setActiveSubject] = useState<string>('ALL');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [showGrid, setShowGrid] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reviewMode, setReviewMode] = useState(false);
  const [malpracticeWarning, setMalpracticeWarning] = useState<string | null>(null);
  const [optionMap, setOptionMap] = useState<Record<string, Record<'A' | 'B' | 'C' | 'D', 'A' | 'B' | 'C' | 'D'>>>({});
  const [reviewFilter, setReviewFilter] = useState<'missed' | 'all'>('missed');
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>({});
  const [explainingId, setExplainingId] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [showCalc, setShowCalc] = useState(false);
  const [calcDisplay, setCalcDisplay] = useState('0');
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);

  const loadLobby = useCallback(async () => {
    if (!schoolId || !studentId) return;
    setLoading(true);
    try {
      const [exRes, attRes] = await Promise.all([
        fetch(
          `/api/cbt?action=exams&schoolId=${encodeURIComponent(schoolId)}&status=published${
            classLevel ? `&classLevel=${encodeURIComponent(classLevel)}` : ''
          }`
        ),
        fetch(`/api/cbt?action=attempts&schoolId=${encodeURIComponent(schoolId)}&studentId=${encodeURIComponent(studentId)}`),
      ]);
      const exData = await exRes.json();
      const attData = await attRes.json();

      setExams(exData.exams || []);

      const attMap: Record<string, any> = {};
      (attData.attempts || []).forEach((a: any) => {
        attMap[a.exam_id] = a;
      });
      setAttemptsByExam(attMap);
      setAllAttempts(attData.attempts || []);
    } catch {
      setExams([]);
      setAllAttempts([]);
    } finally {
      setLoading(false);
    }
  }, [schoolId, studentId, classLevel]);

  useEffect(() => {
    loadLobby();
  }, [loadLobby]);

  const storageKey = activeExam ? `aegis_cbt_${activeExam.id}_${studentId}` : '';

  const handleStartPractice = async () => {
    if (!schoolId || !studentId || !practiceSubject) return;
    setStartingPractice(true);
    setPracticeError(null);
    try {
      const res = await fetch('/api/cbt/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          school_id: schoolId,
          student_id: studentId,
          class_level: classLevel,
          exam_standard: practiceStandard,
          subject: practiceSubject,
          topic: practiceTopic.trim() || undefined,
          question_count: practiceCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPracticeError(data.error || 'Could not start practice drill.');
        return;
      }
      setActiveExam(data.exam);
      setQuestions(data.questions || []);
      setActiveAttempt(data.attempt);
      setAnswers({});
      setTabSwitches(0);
      setSecondsLeft((data.exam?.duration_minutes || 15) * 60);
      setCurrentIdx(0);
      setActiveSubject('ALL');
      setReviewMode(false);
    } finally {
      setStartingPractice(false);
    }
  };

  const handleStartOrResume = async (exam: any) => {
    if (!schoolId || !studentId) return;

    const qRes = await fetch(
      `/api/cbt?action=questions&schoolId=${encodeURIComponent(schoolId)}&examId=${encodeURIComponent(exam.id)}`
    );
    const qData = await qRes.json();
    const qs = qData.questions || [];
    setQuestions(qs);

    const existing = attemptsByExam[exam.id];
    if (existing && (existing.status === 'submitted' || existing.status === 'timed_out')) {
      setActiveExam(exam);
      setActiveAttempt(existing);
      setAnswers(existing.answers || {});
      setReviewMode(true);
      return;
    }

    const startRes = await fetch('/api/cbt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'start_attempt',
        schoolId,
        examId: exam.id,
        studentId,
        totalMarks: exam.total_marks,
      }),
    });
    const startData = await startRes.json();
    const attempt = startData.attempt;

    const draftKey = `aegis_cbt_draft_${exam.id}_${studentId}`;
    let savedAnswers: Record<string, 'A' | 'B' | 'C' | 'D'> = attempt?.answers || {};
    let savedSeconds: number | null = null;
    try {
      const draftRaw = localStorage.getItem(draftKey);
      if (draftRaw) {
        const parsed = JSON.parse(draftRaw);
        if (parsed?.answers && typeof parsed.answers === 'object') {
          savedAnswers = { ...savedAnswers, ...parsed.answers };
        }
        if (typeof parsed?.secondsLeft === 'number' && parsed.secondsLeft > 0) {
          savedSeconds = parsed.secondsLeft;
        }
      }
    } catch {}

    // Seed-shuffle question order & A/B/C/D options for official exams
    let finalQs = qs;
    const nextOptionMap: Record<string, Record<'A' | 'B' | 'C' | 'D', 'A' | 'B' | 'C' | 'D'>> = {};
    if (exam.assessment_slot !== 'none' && qs.length > 0) {
      const seedStr = `${attempt?.id || exam.id}_${studentId}`;
      let seed = 0;
      for (let i = 0; i < seedStr.length; i++) seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      finalQs = [...qs].sort(() => rand() - 0.5).map((q: any) => {
        const keys: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
        const shuffledKeys = [...keys].sort(() => rand() - 0.5);
        const map: Record<'A' | 'B' | 'C' | 'D', 'A' | 'B' | 'C' | 'D'> = {
          A: shuffledKeys[0],
          B: shuffledKeys[1],
          C: shuffledKeys[2],
          D: shuffledKeys[3],
        };
        nextOptionMap[q.id] = map;
        return {
          ...q,
          option_a: q[`option_${map.A.toLowerCase()}`],
          option_b: q[`option_${map.B.toLowerCase()}`],
          option_c: q[`option_${map.C.toLowerCase()}`],
          option_d: q[`option_${map.D.toLowerCase()}`],
        };
      });
    }
    setQuestions(finalQs);
    setOptionMap(nextOptionMap);

    const elapsedSec = attempt?.started_at
      ? Math.floor((Date.now() - new Date(attempt.started_at).getTime()) / 1000)
      : 0;
    const remaining = savedSeconds !== null ? savedSeconds : Math.max(0, exam.duration_minutes * 60 - elapsedSec);

    setActiveExam(exam);
    setActiveAttempt(attempt);
    setAnswers(savedAnswers);
    setTabSwitches(attempt?.tab_switches || 0);
    setSecondsLeft(remaining);
    setCurrentIdx(0);
    setActiveSubject(exam.exam_mode === 'multi_subject' ? (exam.subject.split(',')[0]?.trim() || 'ALL') : 'ALL');
    setReviewMode(false);
  };

  const handleSubmitExam = useCallback(
    async (timedOut = false, forcedStrikes?: number) => {
      if (!schoolId || !activeExam || !activeAttempt || submitting) return;
      setSubmitting(true);
      try {
        const canonicalAnswers: Record<string, any> = {};
        for (const [qId, picked] of Object.entries(answers)) {
          const map = optionMap[qId];
          canonicalAnswers[qId] = map ? map[picked] : picked;
        }
        const strikes = forcedStrikes ?? tabSwitches;
        if (strikes > 0) {
          canonicalAnswers.__malpractice_strikes = strikes;
        }

        const res = await fetch('/api/cbt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'submit_attempt',
            schoolId,
            examId: activeExam.id,
            attemptId: activeAttempt.id,
            answers: canonicalAnswers,
            tabSwitches: strikes,
            timedOut,
          }),
        });
        const data = await res.json();
        if (data.attempt) {
          try {
            localStorage.removeItem(storageKey);
            localStorage.removeItem(`aegis_cbt_draft_${activeExam.id}_${studentId}`);
          } catch {}
          setAnswers(canonicalAnswers);
          setOptionMap({});
          setActiveAttempt(data.attempt);
          const pct = data.attempt.total_marks > 0 ? Math.round((data.attempt.score / data.attempt.total_marks) * 100) : 0;
          setReviewFilter(pct < 100 ? 'missed' : 'all');
          setReviewMode(true);
          await loadLobby();
        }
      } finally {
        setSubmitting(false);
      }
    },
    [schoolId, activeExam, activeAttempt, answers, optionMap, tabSwitches, submitting, storageKey, studentId, loadLobby]
  );

  // Anti-Malpractice Shield for Official Exams
  useEffect(() => {
    if (!activeExam || reviewMode || activeExam.assessment_slot === 'none') return;
    const handleViolation = () => {
      if (document.visibilityState === 'hidden' || !document.hasFocus()) {
        setTabSwitches((prev) => {
          const next = prev + 1;
          if (next >= 3) {
            setMalpracticeWarning(null);
            handleSubmitExam(false, next);
          } else {
            setMalpracticeWarning(`Warning ${next}/2: Leaving the exam screen is logged. Strike 3 will auto-submit your exam.`);
          }
          return next;
        });
      }
    };
    document.addEventListener('visibilitychange', handleViolation);
    window.addEventListener('blur', handleViolation);
    return () => {
      document.removeEventListener('visibilitychange', handleViolation);
      window.removeEventListener('blur', handleViolation);
    };
  }, [activeExam, reviewMode, handleSubmitExam]);

  // Countdown timer
  useEffect(() => {
    if (!activeExam || reviewMode) return;
    if (secondsLeft <= 0) {
      handleSubmitExam(true);
      return;
    }
    const timer = setInterval(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [activeExam, reviewMode, secondsLeft, handleSubmitExam]);

  // Tab-switch listener
  useEffect(() => {
    if (!activeExam || reviewMode) return;
    const onVisibility = () => {
      if (document.hidden) {
        setTabSwitches((prev) => prev + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [activeExam, reviewMode]);

  const handleSelectOption = (questionId: string, option: 'A' | 'B' | 'C' | 'D') => {
    const next = { ...answers, [questionId]: option };
    setAnswers(next);
    if (activeExam) {
      try {
        localStorage.setItem(
          `aegis_cbt_draft_${activeExam.id}_${studentId}`,
          JSON.stringify({ answers: next, secondsLeft })
        );
      } catch {}
    }
  };

  const visibleQuestions = useMemo(() => {
    if (activeSubject === 'ALL') return questions;
    return questions.filter((q) => q.subject === activeSubject);
  }, [questions, activeSubject]);

  const currentQ = visibleQuestions[currentIdx] || questions[0];

  // Official 8-Key UTME Keyboard Shortcuts (A/B/C/D, N/ArrowRight, P/ArrowLeft, F)
  useEffect(() => {
    if (!activeExam || reviewMode || !currentQ) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toUpperCase();
      if (key === 'A' || key === 'B' || key === 'C' || key === 'D') {
        e.preventDefault();
        handleSelectOption(currentQ.id, key as 'A' | 'B' | 'C' | 'D');
      } else if (key === 'N' || e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentIdx((prev) => Math.min(visibleQuestions.length - 1, prev + 1));
      } else if (key === 'P' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentIdx((prev) => Math.max(0, prev - 1));
      } else if (key === 'F') {
        e.preventDefault();
        setFlaggedIds((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeExam, reviewMode, currentQ, visibleQuestions.length]);

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Review / Result Screen
  if (activeExam && reviewMode && activeAttempt) {
    const pct = activeAttempt.total_marks > 0 ? Math.round((activeAttempt.score / activeAttempt.total_marks) * 100) : 0;
    const subjectScores = activeAttempt.subject_scores || {};
    const missedQuestions = questions.filter((q) => answers[q.id] !== q.correct_option);
    const displayedQuestions = reviewFilter === 'missed' ? missedQuestions : questions;
    const isMultiSubject = Object.keys(subjectScores).length > 1;
    const jambAggregate = isMultiSubject
      ? Object.values(subjectScores).reduce(
          (acc: number, v: any) => acc + (v.total > 0 ? Math.round((v.score / v.total) * 100) : 0),
          0
        )
      : null;
    const getProjectedGrade = () => {
      if (isMultiSubject) return null;
      const std = String(activeExam.exam_standard || '').toUpperCase();
      if (std === 'IGCSE') {
        if (pct >= 90) return 'A*';
        if (pct >= 80) return 'A';
        if (pct >= 70) return 'B';
        if (pct >= 60) return 'C';
        if (pct >= 50) return 'D';
        if (pct >= 40) return 'E';
        if (pct >= 30) return 'F';
        return 'G';
      }
      if (pct >= 75) return 'A1';
      if (pct >= 70) return 'B2';
      if (pct >= 65) return 'B3';
      if (pct >= 60) return 'C4';
      if (pct >= 55) return 'C5';
      if (pct >= 50) return 'C6';
      if (pct >= 45) return 'D7';
      if (pct >= 40) return 'E8';
      return 'F9';
    };
    const projectedGrade = getProjectedGrade();

    const handleExplainSimpler = async (q: any) => {
      if (explainingId) return;
      setExplainingId(q.id);
      try {
        const res = await fetch('/api/cbt/explain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question_text: q.question_text,
            option_a: q.option_a,
            option_b: q.option_b,
            option_c: q.option_c,
            option_d: q.option_d,
            correct_option: q.correct_option,
            student_answer: answers[q.id] || 'Skipped',
            subject: q.subject || activeExam.subject,
          }),
        });
        const data = await res.json();
        if (res.ok && data.explanation) {
          setAiExplanations((prev) => ({ ...prev, [q.id]: data.explanation }));
        }
      } finally {
        setExplainingId(null);
      }
    };

    const handleRetakeMissed = () => {
      if (missedQuestions.length === 0) return;
      setQuestions(missedQuestions);
      setAnswers({});
      setOptionMap({});
      setSecondsLeft(Math.max(10, missedQuestions.length) * 60);
      setCurrentIdx(0);
      setActiveSubject('ALL');
      setReviewMode(false);
    };

    const handleAiWeaknessDrill = async () => {
      if (!schoolId || !studentId || missedQuestions.length === 0 || startingPractice) return;
      setStartingPractice(true);
      try {
        const weakTopics = missedQuestions.slice(0, 6).map((q) => `${q.subject || activeExam.subject}: ${q.question_text.slice(0, 80)}`);
        const res = await fetch('/api/cbt/practice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            school_id: schoolId,
            student_id: studentId,
            class_level: classLevel,
            exam_standard: activeExam.exam_standard || practiceStandard,
            subject: missedQuestions[0]?.subject || activeExam.subject.split(',')[0]?.trim() || practiceSubject,
            weak_topics: weakTopics,
            question_count: 15,
          }),
        });
        const data = await res.json();
        if (res.ok && data.exam) {
          setActiveExam(data.exam);
          setQuestions(data.questions || []);
          setActiveAttempt(data.attempt);
          setAnswers({});
          setOptionMap({});
          setSecondsLeft((data.exam?.duration_minutes || 15) * 60);
          setCurrentIdx(0);
          setActiveSubject('ALL');
          setReviewMode(false);
        }
      } finally {
        setStartingPractice(false);
      }
    };

    const handleCopySummary = () => {
      const lines = [
        `*CBT Result: ${activeExam.title}*`,
        `Score: ${activeAttempt.score}/${activeAttempt.total_marks} (${pct}%)${jambAggregate !== null ? ` • Aggregate: ${jambAggregate}/400` : ''}`,
        `Missed Questions: ${missedQuestions.length}`,
        ...missedQuestions.slice(0, 5).map((q, idx) => `${idx + 1}. ${q.question_text.slice(0, 70)}... (Ans: ${q.correct_option})`),
      ];
      navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    };

    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setActiveExam(null);
            setActiveAttempt(null);
            setReviewMode(false);
          }}
          className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to CBT Lobby</span>
        </button>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <Award className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">{activeExam.title}</h2>
          <p className="text-3xl font-extrabold text-blue-700 tabular-nums">
            {activeAttempt.score} / {activeAttempt.total_marks} <span className="text-base text-slate-500">({pct}%)</span>
          </p>
          {projectedGrade && (
            <p className="text-xs font-bold text-blue-700 bg-blue-50 inline-block px-3 py-1 rounded-full border border-blue-200">
              Projected {String(activeExam.exam_standard || 'WAEC').toUpperCase()} Grade: {projectedGrade}
            </p>
          )}
          {jambAggregate !== null && (
            <p className="text-xs font-bold text-emerald-700 bg-emerald-50 inline-block px-3 py-1 rounded-full border border-emerald-200">
              JAMB Aggregate: {jambAggregate} / 400
            </p>
          )}

          {isMultiSubject && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
              {Object.entries(subjectScores).map(([subj, val]: [string, any]) => {
                const scaled100 = val.total > 0 ? Math.round((val.score / val.total) * 100) : 0;
                return (
                  <div key={subj} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-[11px] font-semibold text-slate-500 truncate">{subj}</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {val.score}/{val.total} <span className="text-[11px] text-blue-600">({scaled100}/100)</span>
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Mistake Mastery Action Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {missedQuestions.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleRetakeMissed}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  Retake Missed Questions ({missedQuestions.length})
                </button>
                <button
                  type="button"
                  disabled={startingPractice}
                  onClick={handleAiWeaknessDrill}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {startingPractice ? 'Generating Drill...' : 'AI Weakness Drill (15 Qs)'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleCopySummary}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
            >
              {copiedSummary ? 'Copied Summary!' : 'Copy Result & Mistake Summary'}
            </button>
          </div>
        </div>

        {activeExam.show_review_after_submit && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReviewFilter('missed')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  reviewFilter === 'missed' ? 'bg-rose-600 text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                Missed Questions Only ({missedQuestions.length})
              </button>
              <button
                type="button"
                onClick={() => setReviewFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  reviewFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                All Questions ({questions.length})
              </button>
            </div>

            {displayedQuestions.length === 0 ? (
              <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 text-center text-xs font-bold text-emerald-700">
                Perfect score! You answered every question correctly.
              </div>
            ) : (
              displayedQuestions.map((q, i) => {
                const chosen = answers[q.id];
                const isCorrect = chosen === q.correct_option;
                return (
                  <div key={q.id} className="p-4 rounded-xl bg-white border border-slate-200 space-y-2">
                    <p className="text-xs font-bold text-slate-900">
                      {i + 1}. {q.question_text}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                      <span className={isCorrect ? 'text-emerald-700' : 'text-rose-600'}>
                        Your Answer: {chosen || 'Skipped'}
                      </span>
                      <span className="text-emerald-700">Correct Answer: {q.correct_option}</span>
                    </div>
                    {q.explanation && (
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                        <span className="font-bold text-slate-900">Step-by-Step Explanation: </span>
                        {q.explanation}
                      </div>
                    )}
                    {!isCorrect && (
                      <div className="pt-1 space-y-2">
                        <button
                          type="button"
                          disabled={explainingId === q.id}
                          onClick={() => handleExplainSimpler(q)}
                          className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold cursor-pointer disabled:opacity-60"
                        >
                          {explainingId === q.id ? 'Thinking...' : 'Explain Simpler / Show Example'}
                        </button>
                        {aiExplanations[q.id] && (
                          <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200 text-xs text-slate-800 whitespace-pre-line">
                            {aiExplanations[q.id]}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    );
  }

  // Active Exam Hall
  if (activeExam && currentQ) {
    const subjectsList = activeExam.exam_mode === 'multi_subject'
      ? activeExam.subject.split(',').map((s: string) => s.trim()).filter(Boolean)
      : [];

    return (
      <div className="space-y-4">
        {/* Sticky Top Bar */}
        <div className="sticky top-16 z-30 bg-white/95 backdrop-blur border border-slate-200 rounded-xl p-3 shadow-sm flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span
              className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold flex items-center gap-1 ${
                secondsLeft <= 120 ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-slate-100 text-slate-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {formatTime(secondsLeft)}
            </span>
            {tabSwitches > 0 && (
              <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-700 text-[10px] font-bold flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                {tabSwitches} tab switch
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCalc((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                showCalc ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
              }`}
            >
              Calculator
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowSubmitConfirm(true)}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Exam'}
            </button>
          </div>
        </div>

        {/* Multi-Subject Switcher Pills */}
        {subjectsList.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {subjectsList.map((subj: string) => (
              <button
                key={subj}
                type="button"
                onClick={() => {
                  setActiveSubject(subj);
                  setCurrentIdx(0);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer ${
                  activeSubject === subj ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {subj}
              </button>
            ))}
          </div>
        )}

        {/* Question Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-bold text-slate-700">
              Question {currentIdx + 1} of {visibleQuestions.length}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setFlaggedIds((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  flaggedIds[currentQ.id]
                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-amber-50'
                }`}
              >
                {flaggedIds[currentQ.id] ? 'Flagged for Review' : 'Flag Question'}
              </button>
              <button
                type="button"
                onClick={() => setShowGrid((prev) => !prev)}
                className="flex items-center gap-1 text-blue-600 font-semibold cursor-pointer"
              >
                <Grid className="w-3.5 h-3.5" />
                <span>{showGrid ? 'Hide Grid' : 'Question Grid'}</span>
              </button>
            </div>
          </div>

          {showGrid && (
            <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex flex-wrap items-center gap-3 text-[10px] font-semibold text-slate-600">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500 inline-block" /> Answered</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-400 inline-block" /> Flagged</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-slate-300 inline-block" /> Unanswered</span>
              </div>
              <div className="grid grid-cols-8 sm:grid-cols-12 gap-1.5">
                {visibleQuestions.map((q, idx) => {
                  const isFlagged = Boolean(flaggedIds[q.id]);
                  const isAnswered = Boolean(answers[q.id]);
                  const isCurrent = idx === currentIdx;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      className={`h-7 rounded text-[11px] font-bold cursor-pointer border ${
                        isCurrent ? 'ring-2 ring-blue-600 ' : ''
                      }${
                        isFlagged
                          ? 'bg-amber-400 text-slate-950 border-amber-500'
                          : isAnswered
                          ? 'bg-emerald-500 text-white border-emerald-600'
                          : 'bg-slate-200 text-slate-700 border-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <p className="text-sm sm:text-base font-semibold text-slate-900 leading-relaxed">
            {currentQ.question_text}
          </p>

          <div className="space-y-2.5">
            {(['A', 'B', 'C', 'D'] as const).map((opt) => {
              const text = currentQ[`option_${opt.toLowerCase()}`];
              const selected = answers[currentQ.id] === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => handleSelectOption(currentQ.id, opt)}
                  className={`w-full text-left p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-3 transition cursor-pointer ${
                    selected
                      ? 'bg-blue-50 border-blue-600 text-blue-900 font-semibold'
                      : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                      selected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {opt}
                  </span>
                  <span>{text}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={currentIdx >= visibleQuestions.length - 1}
              onClick={() => setCurrentIdx((i) => Math.min(visibleQuestions.length - 1, i + 1))}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {/* Desktop 8-Key UTME Shortcut Legend */}
          <p className="hidden md:block text-[11px] text-slate-400 text-center pt-1">
            Shortcuts: <span className="font-mono font-bold text-slate-600">A–D</span> Answer •{' '}
            <span className="font-mono font-bold text-slate-600">N / →</span> Next •{' '}
            <span className="font-mono font-bold text-slate-600">P / ←</span> Previous •{' '}
            <span className="font-mono font-bold text-slate-600">F</span> Flag
          </p>
        </div>

        {/* Floating UTME Basic On-Screen Calculator */}
        {showCalc && (
          <div className="fixed bottom-20 right-4 z-50 w-60 bg-slate-900 text-white rounded-2xl p-3 shadow-2xl border border-slate-700 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-300 font-bold">
              <span>UTME Calculator</span>
              <button type="button" onClick={() => setShowCalc(false)} className="hover:text-white cursor-pointer">
                ✕
              </button>
            </div>
            <div className="bg-slate-800 rounded-lg px-3 py-2 text-right font-mono text-base font-bold truncate">
              {calcDisplay}
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-xs font-bold">
              {['C', '√', '÷', '×', '7', '8', '9', '-', '4', '5', '6', '+', '1', '2', '3', '=', '0', '.'].map((btn) => (
                <button
                  key={btn}
                  type="button"
                  onClick={() => {
                    if (btn === 'C') {
                      setCalcDisplay('0');
                    } else if (btn === '√') {
                      const val = Number(calcDisplay);
                      setCalcDisplay(!Number.isNaN(val) && val >= 0 ? String(Math.sqrt(val)).slice(0, 12) : 'Err');
                    } else if (btn === '=') {
                      try {
                        const expr = calcDisplay.replace(/×/g, '*').replace(/÷/g, '/');
                        if (/^[0-9+\-*/.() ]+$/.test(expr)) {
                          const res = Function(`"use strict"; return (${expr})`)();
                          setCalcDisplay(String(res).slice(0, 12));
                        }
                      } catch {
                        setCalcDisplay('Err');
                      }
                    } else {
                      setCalcDisplay((prev) => (prev === '0' || prev === 'Err' ? btn : prev + btn));
                    }
                  }}
                  className={`py-2 rounded-lg cursor-pointer ${
                    btn === '='
                      ? 'bg-emerald-600 hover:bg-emerald-500 col-span-2'
                      : ['C', '√', '÷', '×', '-', '+'].includes(btn)
                      ? 'bg-slate-700 hover:bg-slate-600'
                      : 'bg-slate-800 hover:bg-slate-700'
                  }`}
                >
                  {btn}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Pre-Submit Summary Confirmation Modal */}
        {showSubmitConfirm && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-5 space-y-4 shadow-xl">
              <h3 className="text-sm font-bold text-slate-900">Submit Exam?</h3>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <p className="text-slate-500 text-[10px] font-semibold">Answered</p>
                  <p className="text-base font-black text-emerald-700">{Object.keys(answers).length}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500 text-[10px] font-semibold">Unanswered</p>
                  <p className="text-base font-black text-slate-700">
                    {Math.max(0, questions.length - Object.keys(answers).length)}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                  <p className="text-slate-500 text-[10px] font-semibold">Flagged</p>
                  <p className="text-base font-black text-amber-700">
                    {Object.values(flaggedIds).filter(Boolean).length}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSubmitConfirm(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Continue Exam
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setShowSubmitConfirm(false);
                    handleSubmitExam(false);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Confirm Submit'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Anti-Malpractice Warning Modal */}
        {malpracticeWarning && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-rose-200 max-w-sm w-full p-5 space-y-3 shadow-xl">
              <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>Exam Integrity Warning</span>
              </div>
              <p className="text-xs text-slate-700">{malpracticeWarning}</p>
              <button
                type="button"
                onClick={() => setMalpracticeWarning(null)}
                className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Return to Exam
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Exam Lobby
  const standardOptions = inferredStandard === 'COMMON_ENTRANCE'
    ? ['COMMON_ENTRANCE']
    : inferredStandard === 'BECE'
    ? ['BECE']
    : ['JAMB', 'WAEC', 'NECO', 'IGCSE'];

  const completedHistory = allAttempts.filter((a) => a.status === 'submitted' || a.status === 'timed_out');

  return (
    <div className="space-y-4">
      {/* OPay-Clean Instant Class Practice Card */}
      <div className="bg-linear-to-br from-blue-600 to-indigo-700 rounded-2xl p-4 sm:p-5 text-white shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="inline-block px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-bold tracking-wide uppercase">
              {classLevel || 'Student'} • {practiceStandard.replace('_', ' ')} Mode
            </span>
            <h2 className="text-base font-bold mt-1">Instant Class Practice</h2>
            <p className="text-xs text-blue-100">Launch a 15-question timed past-question drill anytime.</p>
          </div>
        </div>

        {standardOptions.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {standardOptions.map((std) => (
              <button
                key={std}
                type="button"
                onClick={() => setPracticeStandard(std)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                  practiceStandard === std ? 'bg-white text-blue-700' : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {std}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={practiceSubject}
            onChange={(e) => setPracticeSubject(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl bg-white text-slate-900 text-xs font-semibold focus:outline-none"
          >
            {[
              'Use of English',
              'Mathematics',
              'Physics',
              'Chemistry',
              'Biology',
              'Economics',
              'Government',
              'Basic Science',
              'Quantitative Reasoning',
              'Verbal Reasoning',
            ].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            value={practiceCount}
            onChange={(e) => setPracticeCount(Number(e.target.value))}
            className="px-3 py-2 rounded-xl bg-white text-slate-900 text-xs font-semibold focus:outline-none sm:w-28"
          >
            {[15, 20, 30, 40, 50, 60].map((c) => (
              <option key={c} value={c}>{c} Qs</option>
            ))}
          </select>
          <input
            type="text"
            value={practiceTopic}
            onChange={(e) => setPracticeTopic(e.target.value)}
            placeholder="Optional Topic (e.g. Calculus)"
            className="px-3 py-2 rounded-xl bg-white text-slate-900 text-xs font-semibold focus:outline-none sm:w-44"
          />
          <button
            type="button"
            disabled={startingPractice}
            onClick={handleStartPractice}
            className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {startingPractice ? 'Preparing Drill...' : `Start ${practiceCount}-Q Practice Drill`}
          </button>
        </div>
        {practiceError && <p className="text-xs text-amber-200 font-semibold">{practiceError}</p>}
      </div>

      {/* Official School CBT Exams */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-600" />
            <span>CBT Exam Hall</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">Published exams and mocks for {classLevel || 'your class'}</p>
        </div>
      </div>

      {loading ? (
        <p className="text-xs text-slate-500 py-6 text-center">Loading available exams...</p>
      ) : exams.length === 0 ? (
        <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200">
          <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-xs font-semibold text-slate-600">No published CBT exams available for your class right now.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {exams.map((ex) => {
            const att = attemptsByExam[ex.id];
            const isCompleted = att && (att.status === 'submitted' || att.status === 'timed_out');
            return (
              <div key={ex.id} className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold mb-1">
                      {ex.exam_standard}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900">{ex.title}</h3>
                    <p className="text-xs text-slate-500">{ex.subject}</p>
                  </div>
                  <span className="text-xs font-mono font-bold text-slate-600 shrink-0">{ex.duration_minutes}m</span>
                </div>

                <button
                  type="button"
                  onClick={() => handleStartOrResume(ex)}
                  className={`w-full py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    isCompleted
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                  }`}
                >
                  {isCompleted ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Completed: {att.score}/{att.total_marks} (Review)</span>
                    </>
                  ) : att ? (
                    <span>Resume Exam</span>
                  ) : (
                    <span>Start Exam</span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
      </div>

      {/* My CBT & Practice Score History */}
      {completedHistory.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900">My CBT & Practice Score History</h3>
          <div className="divide-y divide-slate-100">
            {completedHistory.map((att) => {
              const ex = exams.find((e) => e.id === att.exam_id);
              const isOfficial = ex && ex.assessment_slot && ex.assessment_slot !== 'none';
              const pct = att.total_marks > 0 ? Math.round((att.score / att.total_marks) * 100) : 0;
              return (
                <div key={att.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isOfficial ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isOfficial ? `Official ${ex.assessment_slot.toUpperCase()}` : 'Practice Drill'}
                      </span>
                      {isOfficial && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                          Synced to Report Card
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-slate-900 truncate mt-1">
                      {ex?.title || 'CBT Practice Drill'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {att.submitted_at ? new Date(att.submitted_at).toLocaleDateString() : ''}
                    </p>
                  </div>
                  <div className="shrink-0 text-right space-y-1">
                    <p className="text-xs font-extrabold text-slate-900 tabular-nums">
                      {att.score}/{att.total_marks} • {pct}%
                    </p>
                    {ex && (
                      <button
                        type="button"
                        onClick={() => handleStartOrResume(ex)}
                        className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                      >
                        Review Answers
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
