import { useState } from 'react';
import { X, Play, Plus, Trash2, ListMusic } from 'lucide-react';
import {
  getPatternLabel,
  type KeyMode,
  type PatternType,
  type PlaylistStage,
  type Subdivision,
  type WarmupPlaylist,
} from '../types/index.ts';

interface PlaylistModalProps {
  isOpen: boolean;
  playlists: readonly WarmupPlaylist[];
  onSavePlaylists: (next: WarmupPlaylist[]) => void;
  onRunPlaylist: (playlist: WarmupPlaylist) => void;
  onClose: () => void;
}

const PATTERN_LIST: PatternType[] = [
  'stairs',
  'trills',
  'streams',
  'jumpstreams',
  'handstreams',
  'chords',
  'chordjacks',
  'jacks',
  'minijacks',
  'ln_hybrids',
  'inverse_ln',
  'weighted_mix',
];

export function PlaylistModal({
  isOpen,
  playlists,
  onSavePlaylists,
  onRunPlaylist,
  onClose,
}: PlaylistModalProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('My Custom Warmup');
  const [newKeyMode, setNewKeyMode] = useState<KeyMode>('4K');
  const [newStages, setNewStages] = useState<PlaylistStage[]>([
    { id: 's1', patternType: 'stairs', bpm: 120, durationSeconds: 60, subdivision: 8, holdRatio: 0 },
    { id: 's2', patternType: 'streams', bpm: 135, durationSeconds: 60, subdivision: 16, holdRatio: 0.1 },
  ]);

  if (!isOpen) return null;

  const addStage = () => {
    setNewStages((prev) => [
      ...prev,
      {
        id: `s-${Date.now()}-${prev.length}`,
        patternType: 'jumpstreams',
        bpm: 130,
        durationSeconds: 60,
        subdivision: 16,
        holdRatio: 0,
      },
    ]);
  };

  const handleCreate = () => {
    if (!newName.trim() || newStages.length === 0) return;
    const created: WarmupPlaylist = {
      id: `pl-${Date.now()}`,
      name: newName.trim(),
      keyMode: newKeyMode,
      builtIn: false,
      stages: newStages,
    };
    onSavePlaylists([...playlists, created]);
    setCreating(false);
  };

  const handleDelete = (id: string) => {
    onSavePlaylists(playlists.filter((p) => p.id !== id));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Warmup Playlists"
    >
      <div className="w-full max-w-3xl max-h-[88vh] rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <ListMusic className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-bold text-white">Warmup Playlists</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCreating((c) => !c)}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300"
            >
              <Plus className="w-3.5 h-3.5" />
              {creating ? 'Cancel' : 'New Playlist'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Close playlists"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {creating && (
            <div className="rounded-xl bg-slate-950/70 border border-cyan-500/40 p-4 space-y-3">
              <div className="flex flex-wrap gap-3">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Playlist name"
                  className="flex-1 min-w-[160px] rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-white"
                />
                <div className="flex gap-1">
                  {(['4K', '6K'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setNewKeyMode(m)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                        newKeyMode === m ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {newStages.map((st, idx) => (
                  <div
                    key={st.id}
                    className="grid grid-cols-12 gap-2 items-center bg-slate-900/70 border border-slate-800 rounded-lg p-2 text-xs"
                  >
                    <span className="col-span-1 font-mono text-slate-500">#{idx + 1}</span>
                    <select
                      value={st.patternType}
                      onChange={(e) =>
                        setNewStages((prev) =>
                          prev.map((s) =>
                            s.id === st.id ? { ...s, patternType: e.target.value as PatternType } : s
                          )
                        )
                      }
                      className="col-span-4 rounded bg-slate-950 border border-slate-700 px-2 py-1 text-slate-200"
                    >
                      {PATTERN_LIST.map((p) => (
                        <option key={p} value={p}>
                          {getPatternLabel(p)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={60}
                      max={260}
                      value={st.bpm}
                      onChange={(e) =>
                        setNewStages((prev) =>
                          prev.map((s) =>
                            s.id === st.id ? { ...s, bpm: Math.max(60, Math.min(260, Number(e.target.value) || 120)) } : s
                          )
                        )
                      }
                      className="col-span-2 rounded bg-slate-950 border border-slate-700 px-2 py-1 font-mono text-slate-100"
                      title="BPM"
                    />
                    <input
                      type="number"
                      min={10}
                      max={600}
                      value={st.durationSeconds}
                      onChange={(e) =>
                        setNewStages((prev) =>
                          prev.map((s) =>
                            s.id === st.id
                              ? { ...s, durationSeconds: Math.max(10, Math.min(600, Number(e.target.value) || 60)) }
                              : s
                          )
                        )
                      }
                      className="col-span-2 rounded bg-slate-950 border border-slate-700 px-2 py-1 font-mono text-slate-100"
                      title="Seconds"
                    />
                    <select
                      value={st.subdivision}
                      onChange={(e) =>
                        setNewStages((prev) =>
                          prev.map((s) =>
                            s.id === st.id ? { ...s, subdivision: Number(e.target.value) as Subdivision } : s
                          )
                        )
                      }
                      className="col-span-2 rounded bg-slate-950 border border-slate-700 px-1.5 py-1 font-mono text-slate-200"
                    >
                      {[4, 8, 12, 16].map((sub) => (
                        <option key={sub} value={sub}>
                          1/{sub}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setNewStages((prev) => prev.filter((s) => s.id !== st.id))}
                      className="col-span-1 text-slate-500 hover:text-rose-400 flex justify-center"
                      aria-label="Remove stage"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={addStage}
                  className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Stage
                </button>
                <button
                  type="button"
                  onClick={handleCreate}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950"
                >
                  Save Playlist
                </button>
              </div>
            </div>
          )}

          {playlists.map((pl) => {
            const totalSec = pl.stages.reduce((sum, s) => sum + s.durationSeconds, 0);
            return (
              <div
                key={pl.id}
                className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-xs font-bold">
                      {pl.keyMode}
                    </span>
                    <h3 className="font-bold text-white text-sm">{pl.name}</h3>
                    {pl.builtIn && (
                      <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                        Built-in
                      </span>
                    )}
                    <span className="text-xs text-slate-500 font-mono">
                      {pl.stages.length} stages · {Math.round(totalSec / 60)}m {totalSec % 60}s
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {!pl.builtIn && (
                      <button
                        type="button"
                        onClick={() => handleDelete(pl.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800"
                        aria-label={`Delete ${pl.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onRunPlaylist(pl);
                        onClose();
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Run Playlist
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pl.stages.map((st, idx) => (
                    <span
                      key={st.id}
                      className="px-2 py-1 rounded-md bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300"
                    >
                      {idx + 1}. {getPatternLabel(st.patternType)} · {st.bpm} BPM · {st.durationSeconds}s
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
