'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Upload } from 'lucide-react';

export function FounderQuestionVaultCard() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [examStandard, setExamStandard] = useState('WAEC');
  const [subject, setSubject] = useState('Physics');
  const [bulkText, setBulkText] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/cbt/bank?summary=true&schoolId=platform');
      if (res.ok) {
        const data = await res.json();
        setCounts(data.counts || {});
        setTotal(data.total || 0);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleBulkSeed = async () => {
    const blocks = bulkText.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    const parsed: any[] = [];

    for (const block of blocks) {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length < 5) continue;
      let question_text = lines[0].replace(/^\d+[\.\)]\s*/, '').trim();
      let option_a = '', option_b = '', option_c = '', option_d = '', correct_option = '', explanation = '';
      for (let i = 1; i < lines.length; i++) {
        const l = lines[i];
        if (/^A[\)\.\:]/i.test(l)) option_a = l.replace(/^A[\)\.\:]\s*/i, '').trim();
        else if (/^B[\)\.\:]/i.test(l)) option_b = l.replace(/^B[\)\.\:]\s*/i, '').trim();
        else if (/^C[\)\.\:]/i.test(l)) option_c = l.replace(/^C[\)\.\:]\s*/i, '').trim();
        else if (/^D[\)\.\:]/i.test(l)) option_d = l.replace(/^D[\)\.\:]\s*/i, '').trim();
        else if (/^(?:Answer|Ans|Correct)/i.test(l)) correct_option = l.replace(/^(?:Answer|Ans|Correct)\s*[\:\-]?\s*/i, '').trim().charAt(0).toUpperCase();
        else if (/^(?:Explanation|Exp)/i.test(l)) explanation = l.replace(/^(?:Explanation|Exp)\s*[\:\-]?\s*/i, '').trim();
      }
      if (question_text && option_a && option_b && option_c && option_d && ['A', 'B', 'C', 'D'].includes(correct_option)) {
        parsed.push({
          exam_standard: examStandard,
          subject: subject.trim() || 'General',
          question_text,
          option_a,
          option_b,
          option_c,
          option_d,
          correct_option,
          explanation: explanation || undefined,
        });
      }
    }

    if (parsed.length === 0) return;
    setSaving(true);
    try {
      const res = await fetch('/api/cbt/bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: parsed }),
      });
      if (res.ok) {
        setBulkText('');
        await loadSummary();
        setToast(`Added ${parsed.length} verified ${examStandard} questions to Platform Vault!`);
        setTimeout(() => setToast(null), 3500);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-600" />
            <span>Past Question Vault ({total} Total)</span>
          </h3>
          <p className="text-xs text-slate-500">Shared question bank available to all schools with CBT Exams enabled.</p>
        </div>
      </div>

      {toast && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{toast}</span>
        </div>
      )}

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {['COMMON_ENTRANCE', 'BECE', 'WAEC', 'NECO', 'JAMB', 'IGCSE'].map((std) => (
          <div key={std} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
            <p className="text-[10px] font-bold text-slate-500 truncate">{std}</p>
            <p className="text-base font-extrabold text-slate-900 tabular-nums">{counts[std] || 0}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select value={examStandard} onChange={(e) => setExamStandard(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold">
          {['COMMON_ENTRANCE', 'BECE', 'WAEC', 'NECO', 'JAMB', 'IGCSE'].map((std) => (
            <option key={std} value={std}>{std}</option>
          ))}
        </select>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject (e.g. Physics)"
          className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
        />
      </div>

      <textarea
        rows={4}
        value={bulkText}
        onChange={(e) => setBulkText(e.target.value)}
        placeholder={`Bulk paste verified past questions:\n1. Question text?\nA) ...\nB) ...\nC) ...\nD) ...\nAnswer: B`}
        className="w-full p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono"
      />

      <button
        type="button"
        disabled={saving || !bulkText.trim()}
        onClick={handleBulkSeed}
        className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
      >
        <Upload className="w-3.5 h-3.5" />
        <span>{saving ? 'Uploading...' : 'Seed to Platform Vault'}</span>
      </button>
    </div>
  );
}
