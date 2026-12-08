'use client';

import React, { useState } from 'react';
import { useApp } from '@/context/AppContext';
import { isAutoClosedAt4PM } from '@/lib/autoClockout';
import { Download, MapPin, Search } from 'lucide-react';

export function AdminStudentAttendanceTab() {
  const { studentAttendance, students } = useApp();
  const [period, setPeriod] = useState<'today' | 'week' | 'month' | 'all'>('today');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const now = new Date();
  const todayStr = now.toLocaleDateString();
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filtered = studentAttendance.filter((rec) => {
    const std = students.find((s) => s.id === rec.student_id);
    if (classFilter !== 'all' && std?.class_grade !== classFilter) return false;
    if (normalizedQuery) {
      const nameMatch = (std?.full_name || '').toLowerCase().includes(normalizedQuery);
      const regMatch = (std?.reg_number || '').toLowerCase().includes(normalizedQuery);
      if (!nameMatch && !regMatch) return false;
    }
    if (period === 'all') return true;
    const d = new Date(rec.clock_in_time);
    if (period === 'today') return d.toLocaleDateString() === todayStr;
    if (period === 'week') return now.getTime() - d.getTime() <= 7 * 24 * 60 * 60 * 1000;
    if (period === 'month') return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    return true;
  });

  const handleExportCsv = () => {
    const rows = filtered.map((rec) => {
      const std = students.find((s) => s.id === rec.student_id);
      return [
        std?.full_name || 'Student',
        std?.reg_number || '',
        std?.class_grade || '',
        rec.attendance_date,
        rec.clock_in_time,
        rec.clock_out_time || 'Active',
        rec.distance_meters != null ? `${Math.round(rec.distance_meters)}m` : '',
        rec.status,
      ]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(',');
    });
    const csv = ['Student,RegNumber,Class,Date,ClockIn,ClockOut,Distance,Status', ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `student-attendance-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-bold text-[#011B33]">Student Geofenced Attendance Log</h3>
          <span className="text-xs text-slate-400 font-mono">{filtered.length} records</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student name or Reg No..."
              className="pl-8 pr-3 py-1.5 w-52 sm:w-60 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
            />
          </div>

          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            {(
              [
                { key: 'today', label: 'Today' },
                { key: 'week', label: 'This Week' },
                { key: 'month', label: 'This Month' },
                { key: 'all', label: 'All Logs' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setPeriod(tab.key)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  period === tab.key ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 font-medium"
          >
            <option value="all">All Classes</option>
            {Array.from(new Set(students.map((s) => s.class_grade).filter(Boolean))).map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 text-center bg-[#F8FAFC] border border-slate-200 rounded-xl">
          <MapPin className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-xs font-semibold text-slate-600">
            {searchQuery.trim()
              ? `No attendance logs matching "${searchQuery.trim()}"`
              : 'No student attendance records found for this period.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile OPay-Style Slim List (< 768px) */}
          <div className="md:hidden divide-y divide-slate-100">
            {filtered.map((rec) => {
              const std = students.find((s) => s.id === rec.student_id);
              const autoClosed = rec.clock_out_time ? isAutoClosedAt4PM(rec.clock_out_time) : false;
              return (
                <div key={rec.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">{std?.full_name || 'Student'}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {std?.class_grade || '—'} • {std?.reg_number || ''}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        rec.status === 'Present'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {autoClosed ? 'Auto-Closed' : rec.status}
                    </span>
                    <div className="mt-1 space-y-0.5 text-[10px] font-mono">
                      <p className="text-slate-600">
                        <span className="text-slate-400">In:</span>{' '}
                        {new Date(rec.clock_in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                      <p className={rec.clock_out_time ? 'text-slate-600' : 'text-emerald-600 font-semibold'}>
                        <span className="text-slate-400 font-normal">Out:</span>{' '}
                        {rec.clock_out_time
                          ? autoClosed
                            ? '16:00'
                            : new Date(rec.clock_out_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : 'Active'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= 768px) */}
          <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Clock In</th>
                <th className="px-4 py-3">Clock Out</th>
                <th className="px-4 py-3">Distance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((rec) => {
                const std = students.find((s) => s.id === rec.student_id);
                return (
                  <tr key={rec.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-bold text-[#011B33]">{std?.full_name || 'Student'}</td>
                    <td className="px-4 py-3 text-slate-600">{std?.class_grade || '—'}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{rec.attendance_date}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {new Date(rec.clock_in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {rec.clock_out_time ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span>
                            {new Date(rec.clock_out_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {isAutoClosedAt4PM(rec.clock_out_time) && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-sans font-semibold">
                              Auto 4:00 PM
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-[10px] text-emerald-600 font-semibold">Active</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">
                      {rec.distance_meters != null ? `${Math.round(rec.distance_meters)}m` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}
