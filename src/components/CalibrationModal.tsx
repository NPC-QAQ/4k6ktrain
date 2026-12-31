import { useEffect, useRef, useState } from 'react';
import { X, RotateCcw, Check, Activity } from 'lucide-react';
import { AudioClock } from '../engine/audio.ts';

interface CalibrationModalProps {
  isOpen: boolean;
  currentOffsetMs: number;
  onApplyOffset: (offsetMs: number) => void;
  onClose: () => void;
}

const TARGET_TAPS = 16;
const CALIBRATION_BPM = 120;
const BEAT_MS = 60000 / CALIBRATION_BPM; // 500 ms

export function CalibrationModal({
  isOpen,
  currentOffsetMs,
  onApplyOffset,
  onClose,
}: CalibrationModalProps) {
  const [running, setRunning] = useState(false);
  const [taps, setTaps] = useState<number[]>([]);
  const [beatPulse, setBeatPulse] = useState(false);
  const clockRef = useRef<AudioClock | null>(null);
  const pulseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopMetronome = () => {
    if (clockRef.current) {
      clockRef.current.stop();
    }
    if (pulseTimeoutRef.current !== null) {
      clearTimeout(pulseTimeoutRef.current);
      pulseTimeoutRef.current = null;
    }
    setRunning(false);
    setBeatPulse(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopMetronome();
      setTaps([]);
      return;
    }

    const clock = new AudioClock({
      onBeatScheduled: () => {
        setBeatPulse(true);
        if (pulseTimeoutRef.current !== null) clearTimeout(pulseTimeoutRef.current);
        pulseTimeoutRef.current = setTimeout(() => setBeatPulse(false), 120);
      },
    });
    clock.setBackingStyle('woodblock');
    clock.setBackingVolume(0.75);
    clock.setBackingEnabled(true);
    clock.setAudioOffsetMs(0);
    clockRef.current = clock;

    return () => {
      clock.dispose();
      clockRef.current = null;
      if (pulseTimeoutRef.current !== null) {
        clearTimeout(pulseTimeoutRef.current);
        pulseTimeoutRef.current = null;
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !running) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        stopMetronome();
        onClose();
        return;
      }
      if (e.code !== 'Space' || e.repeat) return;
      e.preventDefault();

      const clock = clockRef.current;
      if (!clock || clock.getState() !== 'playing') return;

      const songMs = clock.getSongTimeMs();
      // Compute signed error relative to the nearest 500ms beat: [-250, +250] ms
      const nearestBeatIndex = Math.round(songMs / BEAT_MS);
      const nearestBeatMs = nearestBeatIndex * BEAT_MS;
      const diffMs = Math.max(-200, Math.min(200, songMs - nearestBeatMs));

      setTaps((prev) => {
        if (prev.length >= TARGET_TAPS) return prev;
        const next = [...prev, diffMs];
        if (next.length >= TARGET_TAPS) {
          stopMetronome();
        }
        return next;
      });
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, running, onClose]);

  if (!isOpen) return null;

  const startCalibration = () => {
    setTaps([]);
    const clock = clockRef.current;
    if (!clock) return;
    setRunning(true);
    clock.play(0, CALIBRATION_BPM);
  };

  const meanMs =
    taps.length > 0 ? taps.reduce((sum, v) => sum + v, 0) / taps.length : 0;
  const stdDevMs =
    taps.length > 1
      ? Math.sqrt(taps.reduce((sum, v) => sum + (v - meanMs) ** 2, 0) / taps.length)
      : 0;
  const recommendedOffset = Math.max(-200, Math.min(200, Math.round(meanMs)));
  const isComplete = taps.length >= TARGET_TAPS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Offset Calibration"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl shadow-cyan-950/30 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-semibold tracking-tight text-white">
              Audio / Input Offset Calibration
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopMetronome();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close calibration modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-slate-400 mb-5 leading-relaxed">
          Listen to the steady <span className="text-slate-200 font-medium">120 BPM</span>{' '}
          metronome click and tap{' '}
          <kbd className="px-1.5 py-0.5 text-xs font-mono rounded bg-slate-800 border border-slate-600 text-cyan-300">
            Space
          </kbd>{' '}
          in sync <span className="text-slate-200 font-medium">16 times</span>. We&apos;ll
          calculate your average offset automatically.
        </p>

        {/* Visual Beat Ring */}
        <div className="flex flex-col items-center justify-center py-4">
          <div
            className={`w-24 h-24 rounded-full flex items-center justify-center border-2 transition-all duration-100 ${
              beatPulse
                ? 'scale-110 border-cyan-300 bg-cyan-500/20 shadow-lg shadow-cyan-500/40'
                : 'scale-100 border-slate-700 bg-slate-800/60'
            }`}
          >
            <div className="text-center">
              <div className="text-2xl font-bold tabular-nums text-white">
                {taps.length}
                <span className="text-sm text-slate-400 font-normal">/{TARGET_TAPS}</span>
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {running ? 'Tap Space' : isComplete ? 'Done' : 'Ready'}
              </div>
            </div>
          </div>
        </div>

        {/* Live Tap Error Bar (-200..+200 ms) */}
        <div className="mt-2 mb-5">
          <div className="flex justify-between text-[11px] font-mono text-slate-500 mb-1">
            <span>-200 ms (early)</span>
            <span className="text-slate-300">0 ms</span>
            <span>+200 ms (late)</span>
          </div>
          <div className="relative h-8 rounded-lg bg-slate-950 border border-slate-800 overflow-hidden">
            <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-0.5 bg-slate-500/80" />
            {taps.map((t, idx) => {
              const pct = ((t + 200) / 400) * 100;
              const isEarly = t < 0;
              return (
                <div
                  key={idx}
                  className={`absolute top-1.5 bottom-1.5 w-1 rounded-full ${
                    isEarly ? 'bg-cyan-400/85' : 'bg-orange-400/85'
                  }`}
                  style={{ left: `calc(${pct}% - 2px)` }}
                />
              );
            })}
            {taps.length > 0 && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-emerald-400 shadow-[0_0_8px_#34d399]"
                style={{ left: `${((recommendedOffset + 200) / 400) * 100}%` }}
              />
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">Current</div>
            <div className="text-lg font-mono font-semibold text-slate-300 tabular-nums">
              {currentOffsetMs > 0 ? `+${currentOffsetMs}` : currentOffsetMs} ms
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">Mean Offset</div>
            <div className="text-lg font-mono font-semibold text-cyan-300 tabular-nums">
              {taps.length === 0
                ? '—'
                : `${recommendedOffset > 0 ? '+' : ''}${recommendedOffset} ms`}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">Std Dev</div>
            <div className="text-lg font-mono font-semibold text-slate-300 tabular-nums">
              {taps.length < 2 ? '—' : `${stdDevMs.toFixed(1)} ms`}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={startCalibration}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            {running ? 'Restart' : isComplete ? 'Recalibrate' : 'Start Metronome'}
          </button>
          <button
            type="button"
            disabled={taps.length === 0}
            onClick={() => {
              onApplyOffset(recommendedOffset);
              stopMetronome();
              onClose();
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-700 disabled:text-slate-500 text-slate-950 transition-colors"
          >
            <Check className="w-4 h-4" />
            Apply {taps.length > 0 ? `${recommendedOffset > 0 ? '+' : ''}${recommendedOffset} ms` : 'Offset'}
          </button>
        </div>
      </div>
    </div>
  );
}
