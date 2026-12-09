'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { formatLagosTime } from '@/lib/attendanceTime';
import { AcademicCbtBuilder } from '@/components/AcademicCbtBuilder';
import { AlertTriangle, BookOpen, CheckCircle2, Eye, FileText, RefreshCw, X } from 'lucide-react';

export function AdminCbtResultsPanel() {
  const { currentSchool } = useApp();
  const schoolId = currentSchool?.id;

  const [subTab, setSubTab] = useState<'results' | 'builder'>('results');
  const [filter, setFilter] = useState<'all' | 'official' | 'practice'>('all');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<any[]>([]);
  const [mostMissed, setMostMissed] = useState<any[]>([]);
  const [selectedAttempt, setSelectedAttempt] = useState<any | null>(null);
  const [sheetQuestions, setSheetQuestions] = useState<any[]>([]);
  const [loadingSheet, setLoadingSheet] = useState(false);

  const loadResults = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/cbt?action=admin_results&schoolId=${encodeURIComponent(schoolId)}`);
      if (res.ok) {
        const data = await res.json();
        setResults(data.results || []);
        setMostMissed(data.most_missed || []);
      }
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  const openAnswerSheet = async (attempt: any) => {
    setSelectedAttempt(attempt);
    setLoadingSheet(true);
    try {
      const res = await fetch(
        `/api/cbt?action=questions&schoolId=${encodeURIComponent(schoolId || '')}&examId=${encodeURIComponent(attempt.exam_id)}&includeAnswers=true`
      );
      if (res.ok) {
        const data = await res.json();
        setSheetQuestions(data.questions || []);
      } else {
        setSheetQuestions([]);
      }
    } finally {
      setLoadingSheet(false);
    }
  };

  const filteredResults = results.filter((r) => {
    if (filter === 'official') return !r.is_practice;
    if (filter === 'practice') return r.is_practice;
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Sub-tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('results')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
              subTab === 'results' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>CBT Results &amp; Class Blindspots</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('builder')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
              subTab === 'builder' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Exam Builder &amp; Question Bank</span>
          </button>
        </div>

        {subTab === 'results' && (
          <div className="flex items-center gap-2">
            {(['all', 'official', 'practice'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  filter === f ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f === 'all' ? 'All' : f === 'official' ? 'Official Exams' : 'Practice Drills'}
              </button>
            ))}
            <button
              type="button"
              onClick={loadResults}
              disabled={loading}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {subTab === 'builder' ? (
        <AcademicCbtBuilder />
      ) : (
        <div className="space-y-5">
          {/* Most Missed Questions (Class Blindspots) */}
          {mostMissed.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  <span>Most Missed Questions (Class Blindspots)</span>
                </h3>
                <span className="text-[11px] text-slate-500">Top {mostMissed.length} across submitted attempts</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {mostMissed.map((m) => (
                  <div key={m.id} className="p-3 rounded-lg bg-amber-50/50 border border-amber-200 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-amber-800">{m.subject}</span>
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[10px]">
                        {m.miss_rate}% missed ({m.misses}/{m.attempts})
                      </span>
                    </div>
                    <p className="text-slate-800 font-medium line-clamp-2">{m.question_text}</p>
                    <p className="text-[11px] text-emerald-700 font-semibold">Correct: {m.correct_option}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Submitted Attempts Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50 text-slate-500 font-semibold">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Exam / Drill</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Submitted (WAT)</th>
                    <th className="px-4 py-3">Integrity</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Loading CBT results...
                      </td>
                    </tr>
                  ) : filteredResults.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No submitted CBT attempts found for this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredResults.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{r.student_name}</p>
                          <p className="text-[11px] text-slate-500">
                            {r.reg_number} • {r.class_grade}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-800">{r.exam_title}</p>
                          <span
                            className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.is_practice ? 'bg-purple-50 text-purple-700' : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {r.is_practice ? 'Practice Drill' : 'Official Exam'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">
                          {r.score}/{r.total_marks} ({r.percentage}%)
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {r.submitted_at ? formatLagosTime(r.submitted_at) : '—'}
                        </td>
                        <td className="px-4 py-3">
                          {r.malpractice_strikes > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                              <AlertTriangle className="w-3 h-3" />
                              {r.malpractice_strikes} Strike{r.malpractice_strikes > 1 ? 's' : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Clean
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openAnswerSheet(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Sheet</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* View Answer Sheet Modal */}
      {selectedAttempt && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[85vh] flex flex-col shadow-xl">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {selectedAttempt.student_name} — {selectedAttempt.exam_title}
                </h4>
                <p className="text-xs text-slate-500">
                  Score: {selectedAttempt.score}/{selectedAttempt.total_marks} ({selectedAttempt.percentage}%)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAttempt(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              {loadingSheet ? (
                <p className="text-xs text-slate-500 text-center py-6">Loading answer sheet...</p>
              ) : sheetQuestions.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">No questions found for this exam.</p>
              ) : (
                sheetQuestions.map((q, idx) => {
                  const picked = selectedAttempt.answers?.[q.id];
                  const isCorrect = picked === q.correct_option;
                  return (
                    <div
                      key={q.id}
                      className={`p-3 rounded-xl border text-xs space-y-1 ${
                        isCorrect ? 'bg-emerald-50/40 border-emerald-200' : 'bg-rose-50/40 border-rose-200'
                      }`}
                    >
                      <p className="font-bold text-slate-900">
                        {idx + 1}. {q.question_text}
                      </p>
                      <p className="text-slate-700">
                        Student Answer: <span className="font-bold">{picked || 'None'}</span> • Correct:{' '}
                        <span className="font-bold text-emerald-700">{q.correct_option}</span>
                      </p>
                      {q.explanation && <p className="text-[11px] text-slate-600">{q.explanation}</p>}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
