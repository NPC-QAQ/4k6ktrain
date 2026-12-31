import { useEffect, useRef, useState } from 'react';
import { X, Keyboard, AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';
import { formatKeyCode, type KeyMode, type KeybindsConfig } from '../types/index.ts';
import { isSwitchChatter } from '../engine/chatter.ts';

interface KeyboardTesterModalProps {
  isOpen: boolean;
  keyMode: KeyMode;
  keybinds: KeybindsConfig;
  onClose: () => void;
}

interface ChatterEvent {
  code: string;
  intervalMs: number;
  time: string;
}

export function KeyboardTesterModal({
  isOpen,
  keyMode,
  keybinds,
  onClose,
}: KeyboardTesterModalProps) {
  const [heldCodes, setHeldCodes] = useState<string[]>([]);
  const [maxSimultaneous, setMaxSimultaneous] = useState(0);
  const [minIntervalByKey, setMinIntervalByKey] = useState<Record<string, number>>({});
  const [chatterLog, setChatterLog] = useState<ChatterEvent[]>([]);
  const lastPressRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!isOpen) return;

    const handleDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.repeat) return;
      e.preventDefault();
      const now = performance.now();
      const prev = lastPressRef.current[e.code];
      lastPressRef.current[e.code] = now;

      if (prev !== undefined) {
        const dt = now - prev;
        setMinIntervalByKey((map) => ({
          ...map,
          [e.code]: map[e.code] === undefined ? dt : Math.min(map[e.code], dt),
        }));
        if (isSwitchChatter(dt)) {
          setChatterLog((log) => [
            { code: e.code, intervalMs: dt, time: new Date().toLocaleTimeString() },
            ...log.slice(0, 14),
          ]);
        }
      }

      setHeldCodes((prevHeld) => {
        if (prevHeld.includes(e.code)) return prevHeld;
        const next = [...prevHeld, e.code];
        setMaxSimultaneous((m) => Math.max(m, next.length));
        return next;
      });
    };

    const handleUp = (e: KeyboardEvent) => {
      setHeldCodes((prev) => prev.filter((c) => c !== e.code));
    };

    const handleBlur = () => setHeldCodes([]);

    window.addEventListener('keydown', handleDown);
    window.addEventListener('keyup', handleUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleDown);
      window.removeEventListener('keyup', handleUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const bound = keybinds[keyMode];
  const required = keyMode === '4K' ? 4 : 6;
  const boundHeldCount = bound.filter((c) => heldCodes.includes(c)).length;
  const extraHeld = heldCodes.filter((c) => !bound.includes(c));
  const nkroPass = maxSimultaneous >= required;

  const resetStats = () => {
    setHeldCodes([]);
    setMaxSimultaneous(0);
    setMinIntervalByKey({});
    setChatterLog([]);
    lastPressRef.current = {};
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard NKRO & Chatter Tester"
    >
      <div className="w-full max-w-2xl max-h-[88vh] rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <Keyboard className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-bold text-white">Keyboard Rollover (NKRO) &amp; Chatter Test</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetStats}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Close keyboard tester"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          <p className="text-xs text-slate-400 leading-relaxed">
            Hold all <span className="text-white font-semibold">{required} bound {keyMode} keys</span>{' '}
            simultaneously to verify zero ghosting/blocking. Double-taps faster than{' '}
            <span className="font-mono text-amber-300">12 ms</span> are flagged as switch chatter.
          </p>

          {/* Status Cards */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Held Now</div>
              <div className="text-2xl font-mono font-bold text-cyan-300 tabular-nums">
                {heldCodes.length}
              </div>
              <div className="text-[10px] text-slate-500">{boundHeldCount}/{required} bound</div>
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Max Simultaneous</div>
              <div className="text-2xl font-mono font-bold text-white tabular-nums">
                {maxSimultaneous}
              </div>
            </div>
            <div
              className={`rounded-xl border p-3 flex flex-col items-center justify-center ${
                nkroPass
                  ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-300'
                  : 'bg-slate-950/70 border-slate-800 text-slate-400'
              }`}
            >
              {nkroPass ? (
                <CheckCircle2 className="w-5 h-5 mb-0.5" />
              ) : (
                <Keyboard className="w-5 h-5 mb-0.5 opacity-60" />
              )}
              <div className="text-xs font-bold">
                {nkroPass ? `${keyMode} NKRO PASS` : `Press ${required}+ keys`}
              </div>
            </div>
          </div>

          {/* Bound Keys Grid */}
          <div className="flex flex-wrap justify-center gap-2.5">
            {bound.map((code, idx) => {
              const isHeld = heldCodes.includes(code);
              const minInt = minIntervalByKey[code];
              const hasChatter = minInt !== undefined && minInt < 12;
              return (
                <div
                  key={code}
                  className={`w-20 h-20 rounded-xl border flex flex-col items-center justify-center font-mono transition-all ${
                    isHeld
                      ? 'border-cyan-300 bg-cyan-500/30 text-white scale-95 shadow-lg shadow-cyan-500/30'
                      : hasChatter
                      ? 'border-amber-500/70 bg-amber-500/10 text-amber-200'
                      : 'border-slate-700 bg-slate-950 text-slate-200'
                  }`}
                >
                  <span className="text-[10px] font-sans text-slate-500">L{idx + 1}</span>
                  <span className="text-lg font-bold">{formatKeyCode(code)}</span>
                  <span className={`text-[10px] ${hasChatter ? 'text-amber-300' : 'text-slate-500'}`}>
                    {minInt !== undefined ? `${minInt.toFixed(0)}ms` : '—'}
                  </span>
                </div>
              );
            })}
          </div>

          {extraHeld.length > 0 && (
            <div className="text-xs text-slate-400 text-center">
              Extra simultaneous keys:{' '}
              <span className="font-mono text-cyan-300">
                {extraHeld.map(formatKeyCode).join(', ')}
              </span>
            </div>
          )}

          {/* Chatter Log */}
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
              Switch Chatter Events (&lt; 12 ms)
            </div>
            {chatterLog.length === 0 ? (
              <div className="text-xs text-slate-500">No chatter detected.</div>
            ) : (
              <div className="space-y-1 font-mono text-xs max-h-32 overflow-y-auto">
                {chatterLog.map((ev, i) => (
                  <div key={i} className="flex justify-between text-amber-300">
                    <span>{formatKeyCode(ev.code)} double-trigger</span>
                    <span>
                      {ev.intervalMs.toFixed(1)} ms · {ev.time}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
