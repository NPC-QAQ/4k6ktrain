import { useState } from 'react';
import { X, Award, Play, CheckCircle2 } from 'lucide-react';
import { getDanCourses, type DanCourse } from '../engine/danCourses.ts';
import type { DanClearRecord } from '../engine/storage.ts';
import type { KeyMode } from '../types/index.ts';

interface DanModalProps {
  isOpen: boolean;
  clears: Record<string, DanClearRecord>;
  onStartDan: (course: DanCourse) => void;
  onClose: () => void;
}

export function DanModal({ isOpen, clears, onStartDan, onClose }: DanModalProps) {
  const [mode, setMode] = useState<KeyMode>('4K');
  if (!isOpen) return null;

  const courses = getDanCourses(mode);
  const clearedCount = courses.filter((c) => Boolean(clears[c.id])).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Dan Courses"
    >
      <div className="w-full max-w-4xl max-h-[88vh] rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-amber-400" />
            <h2 className="text-lg font-bold text-white">Dan / Grade Courses</h2>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-amber-300">
              {clearedCount}/10 Cleared
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex gap-1">
              {(['4K', '6K'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-3 py-1 rounded-md text-xs font-bold ${
                    mode === m ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Close Dan courses"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5">
          <p className="text-xs text-slate-400 mb-4">
            Standardized 4-stage benchmark courses (Stream → Jumpstream → Chordjack → Technical/LN) with deterministic seeds, <span className="text-slate-200 font-semibold">HP Bar</span>, and <span className="text-emerald-300 font-semibold">≥ 96.0%</span> clear requirement.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {courses.map((course) => {
              const record = clears[course.id];
              return (
                <div
                  key={course.id}
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    record
                      ? 'bg-emerald-500/5 border-emerald-500/40'
                      : 'bg-slate-950/70 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white text-sm">{course.name}</span>
                      {record && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          CLEARED · {record.bestAccuracy.toFixed(1)}%
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onStartDan(course);
                        onClose();
                      }}
                      className="flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 shrink-0"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      Attempt
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono text-slate-400">
                    {course.stages.map((st, idx) => (
                      <div key={idx} className="rounded bg-slate-900/80 border border-slate-800 px-2 py-1 truncate">
                        {idx + 1}. {st.label} · {st.bpm} BPM
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
