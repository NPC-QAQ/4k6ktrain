import type { ChartNote, KeyMode } from '../../types/index.ts';
import type { ImportedChart, ParsedSmResult, TimingPoint } from './types.ts';

function parseTagValue(text: string, tag: string): string {
  const re = new RegExp(`#${tag}\\s*:([\\s\\S]*?);`, 'i');
  const m = text.match(re);
  return m ? m[1].trim() : '';
}

function buildSmTimingPoints(bpmsRaw: string, offsetSec: number): TimingPoint[] {
  const entries: Array<{ beat: number; bpm: number }> = [];
  if (bpmsRaw) {
    for (const pair of bpmsRaw.split(',')) {
      const [bStr, bpmStr] = pair.split('=');
      const beat = Number(bStr?.trim());
      const bpm = Number(bpmStr?.trim());
      if (Number.isFinite(beat) && Number.isFinite(bpm) && bpm > 0) {
        entries.push({ beat, bpm });
      }
    }
  }
  entries.sort((a, b) => a.beat - b.beat);
  if (entries.length === 0) {
    entries.push({ beat: 0, bpm: 120 });
  }

  const timingPoints: TimingPoint[] = [];
  let accMs = -offsetSec * 1000;
  for (let i = 0; i < entries.length; i++) {
    const cur = entries[i];
    if (i > 0) {
      const prev = entries[i - 1];
      accMs += (cur.beat - prev.beat) * (60000 / prev.bpm);
    }
    timingPoints.push({
      timeMs: accMs,
      bpm: cur.bpm,
      beatLengthMs: 60000 / cur.bpm,
    });
  }
  return timingPoints;
}

function beatToTimeMs(beat: number, bpmEntries: ReadonlyArray<{ beat: number; bpm: number }>, offsetSec: number): number {
  let timeMs = -offsetSec * 1000;
  for (let i = 0; i < bpmEntries.length; i++) {
    const cur = bpmEntries[i];
    const next = bpmEntries[i + 1];
    if (!next || beat <= next.beat) {
      timeMs += (beat - cur.beat) * (60000 / cur.bpm);
      return timeMs;
    }
    timeMs += (next.beat - cur.beat) * (60000 / cur.bpm);
  }
  return timeMs;
}

export function parseSmChart(rawText: string): { ok: true; result: ParsedSmResult } | { ok: false; error: string } {
  const cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\/\/[^\n]*/g, '');

  const title = parseTagValue(cleaned, 'TITLE') || 'Untitled';
  const artist = parseTagValue(cleaned, 'ARTIST') || 'Unknown Artist';
  const offsetRaw = parseTagValue(cleaned, 'OFFSET');
  const offsetSec = Number.isFinite(Number(offsetRaw)) ? Number(offsetRaw) : 0;
  const bpmsRaw = parseTagValue(cleaned, 'BPMS');

  const bpmEntries: Array<{ beat: number; bpm: number }> = [];
  if (bpmsRaw) {
    for (const pair of bpmsRaw.split(',')) {
      const [bStr, bpmStr] = pair.split('=');
      const beat = Number(bStr?.trim());
      const bpm = Number(bpmStr?.trim());
      if (Number.isFinite(beat) && Number.isFinite(bpm) && bpm > 0) {
        bpmEntries.push({ beat, bpm });
      }
    }
  }
  bpmEntries.sort((a, b) => a.beat - b.beat);
  if (bpmEntries.length === 0) bpmEntries.push({ beat: 0, bpm: 120 });

  const baseTimingPoints = buildSmTimingPoints(bpmsRaw, offsetSec);

  const notesBlockRegex = /#NOTES\s*:([\s\S]*?);/gi;
  const difficulties: ImportedChart[] = [];

  let match: RegExpExecArray | null;
  while ((match = notesBlockRegex.exec(cleaned)) !== null) {
    const sections = match[1].split(':');
    if (sections.length < 6) continue;

    const chartType = sections[0].trim().toLowerCase();
    const difficultyName = sections[2].trim() || 'Challenge';
    const meter = sections[3].trim();
    const noteData = sections.slice(5).join(':').trim();

    let laneCount: 4 | 6 | null = null;
    if (chartType === 'dance-single') laneCount = 4;
    else if (chartType === 'dance-solo') laneCount = 6;
    if (!laneCount) continue;

    const measures = noteData.split(',').map((m) =>
      m
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length >= laneCount!)
    );

    const activeHolds = new Map<number, { beat: number; timeMs: number }>();
    const notes: ChartNote[] = [];
    let seq = 0;

    for (let mIdx = 0; mIdx < measures.length; mIdx++) {
      const rows = measures[mIdx];
      if (rows.length === 0) continue;
      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx];
        const beat = mIdx * 4 + (rIdx / rows.length) * 4;
        const timeMs = beatToTimeMs(beat, bpmEntries, offsetSec);

        for (let lane = 0; lane < laneCount; lane++) {
          const ch = row[lane];
          if (ch === '1') {
            notes.push({
              id: `sm-${++seq}`,
              type: 'tap',
              lane,
              timeMs,
              endTimeMs: timeMs,
              beatIndex: beat,
            });
          } else if (ch === '2' || ch === '4') {
            activeHolds.set(lane, { beat, timeMs });
          } else if (ch === '3') {
            const head = activeHolds.get(lane);
            if (head) {
              activeHolds.delete(lane);
              if (timeMs > head.timeMs) {
                notes.push({
                  id: `sm-${++seq}`,
                  type: 'hold',
                  lane,
                  timeMs: head.timeMs,
                  endTimeMs: timeMs,
                  beatIndex: head.beat,
                });
              } else {
                notes.push({
                  id: `sm-${++seq}`,
                  type: 'tap',
                  lane,
                  timeMs: head.timeMs,
                  endTimeMs: head.timeMs,
                  beatIndex: head.beat,
                });
              }
            }
          }
        }
      }
    }

    if (notes.length === 0) continue;
    notes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);

    // Shift to non-negative start if offset caused negative timestamps
    const minMs = Math.min(...notes.map((n) => n.timeMs));
    const shiftMs = minMs < 0 ? -minMs : 0;
    const shiftedNotes =
      shiftMs > 0
        ? notes.map((n) => ({
            ...n,
            timeMs: n.timeMs + shiftMs,
            endTimeMs: n.endTimeMs + shiftMs,
          }))
        : notes;

    const lastEndMs = Math.max(...shiftedNotes.map((n) => n.endTimeMs), 1000);
    const keyMode: KeyMode = laneCount === 6 ? '6K' : '4K';

    difficulties.push({
      id: `imp-sm-${Date.now()}-${difficulties.length}`,
      sourceFormat: 'sm',
      title,
      artist,
      difficulty: meter ? `${difficultyName} (${meter})` : difficultyName,
      keyMode,
      laneCount,
      bpm: Math.round(bpmEntries[0].bpm * 10) / 10,
      timingPoints: baseTimingPoints.map((tp) => ({ ...tp, timeMs: tp.timeMs + shiftMs })),
      durationMs: lastEndMs,
      totalMeasures: Math.max(1, measures.length),
      notes: shiftedNotes,
    });
  }

  if (difficulties.length === 0) {
    return { ok: false, error: 'No 4K (dance-single) or 6K (dance-solo) charts found in this .sm file.' };
  }

  return { ok: true, result: { title, artist, difficulties } };
}
