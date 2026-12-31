import { Play, Pause, X } from 'lucide-react';

interface ReplayControlBarProps {
  isPaused: boolean;
  speed: number;
  currentTimeMs: number;
  durationMs: number;
  onTogglePause: () => void;
  onChangeSpeed: (speed: number) => void;
  onScrub: (timeMs: number) => void;
  onExit: () => void;
}

const SPEEDS = [0.25, 0.5, 0.75, 1.0];

export function ReplayControlBar({
  isPaused,
  speed,
  currentTimeMs,
  durationMs,
  onTogglePause,
  onChangeSpeed,
  onScrub,
  onExit,
}: ReplayControlBarProps) {
  const safeDuration = Math.max(1000, durationMs);
  const clampedCur = Math.max(0, Math.min(safeDuration, currentTimeMs));

  return (
    <div className="shrink-0 border-b border-amber-500/40 bg-amber-950/30 px-3 py-2 flex flex-wrap items-center justify-between gap-3 text-xs z-20">
      <div className="flex items-center gap-2">
        <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold uppercase tracking-wider text-[10px]">
          Replay Mode
        </span>
        <button
          type="button"
          onClick={onTogglePause}
          className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100"
        >
          {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          {isPaused ? 'Play' : 'Pause'}
        </button>
      </div>

      <div className="flex-1 min-w-[160px] flex items-center gap-2 font-mono">
        <span className="text-slate-400 w-10 text-right">{(clampedCur / 1000).toFixed(1)}s</span>
        <input
          type="range"
          min={0}
          max={safeDuration}
          step={50}
          value={clampedCur}
          onChange={(e) => onScrub(Number(e.target.value))}
          className="flex-1"
          aria-label="Replay timeline scrubber"
        />
        <span className="text-slate-400 w-10">{(safeDuration / 1000).toFixed(1)}s</span>
      </div>

      <div className="flex items-center gap-1.5">
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onChangeSpeed(s)}
            className={`px-2 py-1 rounded font-mono text-[11px] font-semibold border ${
              Math.abs(speed - s) < 0.01
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
            }`}
          >
            {s}x
          </button>
        ))}
        <button
          type="button"
          onClick={onExit}
          className="ml-1 flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-rose-500/20 border border-slate-700 text-slate-200 hover:text-rose-300"
        >
          <X className="w-3.5 h-3.5" />
          Exit
        </button>
      </div>
    </div>
  );
}
