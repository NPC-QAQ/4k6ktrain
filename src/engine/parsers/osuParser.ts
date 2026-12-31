import type { ChartNote, KeyMode } from '../../types/index.ts';
import type { ImportedChart, TimingPoint } from './types.ts';

function computeBeatIndex(timeMs: number, timingPoints: readonly TimingPoint[]): number {
  if (timingPoints.length === 0) return timeMs / 500;
  let active = timingPoints[0];
  let accBeats = 0;

  for (let i = 0; i < timingPoints.length; i++) {
    const tp = timingPoints[i];
    if (i > 0 && timeMs >= tp.timeMs) {
      accBeats += (tp.timeMs - active.timeMs) / active.beatLengthMs;
      active = tp;
    } else if (i > 0) {
      break;
    }
  }
  return accBeats + (timeMs - active.timeMs) / active.beatLengthMs;
}

export function parseOsuChart(rawText: string): { ok: true; chart: ImportedChart } | { ok: false; error: string } {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let section = '';

  let mode = -1;
  let circleSize = 0;
  let title = 'Untitled';
  let artist = 'Unknown Artist';
  let version = 'Normal';

  const timingPoints: TimingPoint[] = [];
  const rawObjects: Array<{ lane: number; timeMs: number; endTimeMs: number; isHold: boolean }> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//')) continue;

    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1).trim();
      continue;
    }

    if (section === 'General') {
      const m = line.match(/^Mode\s*:\s*(\d+)/i);
      if (m) mode = Number(m[1]);
    } else if (section === 'Metadata') {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const key = line.slice(0, idx).trim().toLowerCase();
        const val = line.slice(idx + 1).trim();
        if (key === 'title') title = val || title;
        else if (key === 'artist') artist = val || artist;
        else if (key === 'version') version = val || version;
      }
    } else if (section === 'Difficulty') {
      const m = line.match(/^CircleSize\s*:\s*([\d.]+)/i);
      if (m) circleSize = Math.round(Number(m[1]));
    } else if (section === 'TimingPoints') {
      const parts = line.split(',');
      if (parts.length >= 2) {
        const timeMs = Number(parts[0]);
        const beatLengthMs = Number(parts[1]);
        const uninherited = parts.length >= 7 ? Number(parts[6]) !== 0 : beatLengthMs > 0;
        if (Number.isFinite(timeMs) && Number.isFinite(beatLengthMs) && beatLengthMs > 0 && uninherited) {
          timingPoints.push({
            timeMs,
            beatLengthMs,
            bpm: 60000 / beatLengthMs,
          });
        }
      }
    } else if (section === 'HitObjects') {
      const parts = line.split(',');
      if (parts.length >= 5) {
        const x = Number(parts[0]);
        const timeMs = Number(parts[2]);
        const typeFlags = Number(parts[3]);
        if (!Number.isFinite(x) || !Number.isFinite(timeMs) || !Number.isFinite(typeFlags)) continue;
        const laneCount = circleSize === 6 ? 6 : 4;
        const lane = Math.max(0, Math.min(laneCount - 1, Math.floor((x * laneCount) / 512)));
        const isHold = (typeFlags & 128) !== 0;
        let endTimeMs = timeMs;
        if (isHold && parts.length >= 6) {
          const endStr = parts[5].split(':')[0];
          const parsedEnd = Number(endStr);
          if (Number.isFinite(parsedEnd) && parsedEnd > timeMs) {
            endTimeMs = parsedEnd;
          }
        }
        rawObjects.push({ lane, timeMs, endTimeMs, isHold: isHold && endTimeMs > timeMs });
      }
    }
  }

  if (mode !== 3) {
    return { ok: false, error: 'Only osu!mania charts (Mode: 3) are supported.' };
  }
  if (circleSize !== 4 && circleSize !== 6) {
    return { ok: false, error: `Only 4K and 6K osu!mania charts are supported (found ${circleSize}K).` };
  }
  if (rawObjects.length === 0) {
    return { ok: false, error: 'No HitObjects found in this .osu file.' };
  }

  timingPoints.sort((a, b) => a.timeMs - b.timeMs);
  if (timingPoints.length === 0) {
    timingPoints.push({ timeMs: 0, beatLengthMs: 500, bpm: 120 });
  }

  // Shift so earliest note/timing doesn't start deeply negative
  const firstNoteMs = Math.min(...rawObjects.map((o) => o.timeMs));
  const shiftMs = firstNoteMs < 0 ? -firstNoteMs : 0;

  const shiftedTps = timingPoints.map((tp) => ({ ...tp, timeMs: tp.timeMs + shiftMs }));
  const notes: ChartNote[] = rawObjects
    .sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane)
    .map((o, idx) => {
      const timeMs = o.timeMs + shiftMs;
      const endTimeMs = o.endTimeMs + shiftMs;
      const beatIndex = Math.max(0, computeBeatIndex(timeMs, shiftedTps));
      if (o.isHold) {
        return {
          id: `osu-${idx + 1}`,
          type: 'hold' as const,
          lane: o.lane,
          timeMs,
          endTimeMs,
          beatIndex,
        };
      }
      return {
        id: `osu-${idx + 1}`,
        type: 'tap' as const,
        lane: o.lane,
        timeMs,
        endTimeMs: timeMs,
        beatIndex,
      };
    });

  const lastEndMs = Math.max(...notes.map((n) => n.endTimeMs), 1000);
  const primaryBpm = Math.round(shiftedTps[0].bpm * 10) / 10;
  const totalMeasures = Math.max(1, Math.ceil(computeBeatIndex(lastEndMs, shiftedTps) / 4));
  const keyMode: KeyMode = circleSize === 6 ? '6K' : '4K';

  return {
    ok: true,
    chart: {
      id: `imp-osu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sourceFormat: 'osu',
      title,
      artist,
      difficulty: version,
      keyMode,
      laneCount: circleSize,
      bpm: primaryBpm,
      timingPoints: shiftedTps,
      durationMs: lastEndMs,
      totalMeasures,
      notes,
    },
  };
}
