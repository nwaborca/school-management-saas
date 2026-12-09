'use client';

import React, { useState, useMemo } from 'react';
import { useApp } from '@/context/AppContext';
import { getArrivalTier } from '@/lib/attendanceTime';
import { calculateHaversineDistance } from '@/lib/geofence';
import { getLagosDateTime, isAutoClosedAt4PM } from '@/lib/autoClockout';
import { MapPin, Clock, CheckCircle2, AlertTriangle, LogOut, QrCode, X } from 'lucide-react';
import { Scanner } from '@yudiel/react-qr-scanner';

export function StudentCampusAttendanceCard({ studentId }: { studentId: string }) {
  const { currentSchool, studentAttendance, clockInStudent, clockOutStudent } = useApp();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showQrScanner, setShowQrScanner] = useState(false);

  const { dateStr: lagosToday } = getLagosDateTime();

  const myRecords = useMemo(
    () =>
      studentAttendance
        .filter((r) => r.student_id === studentId)
        .sort((a, b) => new Date(b.clock_in_time).getTime() - new Date(a.clock_in_time).getTime()),
    [studentAttendance, studentId]
  );

  const todayRecord = useMemo(
    () => myRecords.find((r) => r.attendance_date === lagosToday),
    [myRecords, lagosToday]
  );

  const handleClockIn = () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!currentSchool?.latitude || !currentSchool?.longitude) {
      setErrorMsg('Campus GPS coordinates are not configured yet. Please contact your center administrator.');
      return;
    }

    if (todayRecord) {
      setErrorMsg('You have already clocked in today.');
      return;
    }

    if (!navigator.geolocation) {
      setErrorMsg('Geolocation is not supported by your browser.');
      return;
    }

    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const radius = currentSchool.geofence_radius_meters || 150;
          const distance = calculateHaversineDistance(
            lat,
            lng,
            currentSchool.latitude!,
            currentSchool.longitude!
          );

          if (distance > radius) {
            const acc = Math.round(pos.coords.accuracy || 0);
            setErrorMsg(
              `Outside Campus Geofence: You are ${Math.round(distance)}m away (GPS accuracy ±${acc}m, allowed radius: ${radius}m). Move closer to campus to clock in.`
            );
            setLoading(false);
            return;
          }

          const res = await clockInStudent({
            studentId,
            latitude: lat,
            longitude: lng,
            distanceMeters: distance,
          });

          if (!res.success) {
            setErrorMsg(res.message || 'Failed to clock in.');
          } else {
            const tier = getArrivalTier(new Date());
            setSuccessMsg(`${tier.arrival_message} Clocked in successfully (${Math.round(distance)}m from campus).`);
          }
        } catch (err: any) {
          setErrorMsg(err?.message || 'Error during clock-in.');
        } finally {
          setLoading(false);
        }
      },
      (geoErr) => {
        setErrorMsg(`Location access denied: ${geoErr.message}`);
        setLoading(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  };

  const handleClockOut = async () => {
    if (!todayRecord || todayRecord.clock_out_time) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await clockOutStudent(todayRecord.id);
      if (!res.success) {
        setErrorMsg(res.message || 'Failed to clock out.');
      } else {
        setSuccessMsg('Clocked out successfully.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB]">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#011B33]">Campus Attendance (Clock In / Out)</h2>
              <p className="text-xs text-slate-500">
                GPS-verified attendance for {currentSchool?.name || 'Campus'} • Auto-closes at 4:00 PM WAT
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-semibold text-slate-500">{lagosToday}</span>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-[#F8FAFC] border border-slate-200">
          <div className="space-y-1">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Today&apos;s Status</div>
            {!todayRecord ? (
              <div className="text-sm font-bold text-[#011B33]">Not Clocked In Yet</div>
            ) : !todayRecord.clock_out_time ? (
              <div className="text-sm font-bold text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  Clocked In at{' '}
                  {new Date(todayRecord.clock_in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ) : (
              <div className="text-sm font-bold text-[#011B33]">
                Completed ({new Date(todayRecord.clock_in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
                {new Date(todayRecord.clock_out_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!todayRecord ? (
              <>
                <button
                  type="button"
                  onClick={handleClockIn}
                  disabled={loading}
                  className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-50 shadow-xs"
                >
                  <MapPin className="w-4 h-4" />
                  <span>{loading ? 'Verifying GPS...' : 'Clock In on Campus'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setShowQrScanner(true);
                  }}
                  disabled={loading}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-[#011B33] border border-slate-200 text-xs font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  <QrCode className="w-4 h-4 text-[#2563EB]" />
                  <span>Scan Campus QR Code</span>
                </button>
              </>
            ) : !todayRecord.clock_out_time ? (
              <button
                type="button"
                onClick={handleClockOut}
                disabled={loading}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" />
                <span>{loading ? 'Clocking Out...' : 'Clock Out'}</span>
              </button>
            ) : (
              <span className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                Shift Closed
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Personal Attendance History */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
        <h3 className="text-sm font-extrabold text-[#011B33] flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#2563EB]" />
          <span>My Attendance History ({myRecords.length})</span>
        </h3>

        {myRecords.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 bg-[#F8FAFC] rounded-xl border border-slate-100">
            No campus attendance records yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {myRecords.slice(0, 20).map((rec) => (
              <div key={rec.id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-[#011B33]">{rec.attendance_date}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    In: {new Date(rec.clock_in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    {rec.clock_out_time && (
                      <>
                        {' '}• Out: {new Date(rec.clock_out_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {isAutoClosedAt4PM(rec.clock_out_time) && (
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold">
                      Auto 4:00 PM
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                    {rec.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Camera QR Scanner Modal */}
      {showQrScanner && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#2563EB]" />
                <h3 className="text-sm font-extrabold text-[#011B33]">Scan Campus QR Code</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQrScanner(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Point your camera at the printed Campus Check-In/Out QR Poster.
            </p>
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-black aspect-square">
              <Scanner
                onScan={(detected) => {
                  const raw = detected?.[0]?.rawValue || '';
                  if (!raw) return;
                  if (
                    raw.startsWith('AEGIS_ATTENDANCE:') &&
                    (!currentSchool?.id || raw.includes(currentSchool.id) || (currentSchool.invite_code && raw.includes(currentSchool.invite_code)))
                  ) {
                    setShowQrScanner(false);
                    if (!todayRecord) {
                      handleClockIn();
                    } else if (!todayRecord.clock_out_time) {
                      void handleClockOut();
                    }
                  } else {
                    setShowQrScanner(false);
                    setErrorMsg('Invalid campus QR code for this school.');
                  }
                }}
                onError={(err: any) => {
                  setShowQrScanner(false);
                  setErrorMsg(err?.message || 'Camera permission denied or unavailable.');
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
