import { queryOptions } from '@tanstack/react-query';

import { authorization, HttpError } from './jellyfin/api';
import { requireSession } from './session';

/** One subtitle line, in seconds. */
export type Cue = { start: number; end: number; text: string };

/** `01:02:03,456` (SRT) or `02:03.456` (WebVTT, hours optional). */
const TIMESTAMP = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

function seconds(timestamp: string) {
  const match = TIMESTAMP.exec(timestamp);
  if (!match) return undefined;
  const [, hours = '0', minutes, secs, fraction] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(secs) + Number(fraction.padEnd(3, '0')) / 1000;
}

/** Markup the overlay cannot style: HTML-like tags and leftover ASS override blocks. */
const MARKUP = /<[^>]*>|\{\\[^}]*\}/g;

/** Parses SRT or WebVTT into cues sorted by start. Blocks without a timing line (headers, notes) are skipped. */
export function parseCues(source: string): Cue[] {
  return source
    .replace(/\r/g, '')
    .split(/\n{2,}/)
    .flatMap((block) => {
      const lines = block.split('\n');
      const timing = lines.findIndex((line) => line.includes('-->'));
      if (timing < 0) return [];
      const [from, to] = lines[timing].split('-->');
      const start = seconds(from);
      const end = seconds(to);
      const text = lines.slice(timing + 1).join('\n').replace(MARKUP, '').replace(/\\N/g, '\n').trim();
      return start !== undefined && end !== undefined && text ? [{ start, end, text }] : [];
    })
    .sort((a, b) => a.start - b.start);
}

/** The text on screen at `time`; overlapping cues are stacked. */
export function textAt(cues: Cue[], time: number) {
  return cues
    .filter(({ start, end }) => time >= start && time < end)
    .map(({ text }) => text)
    .join('\n');
}

export const subtitleQueries = {
  cues: (url: string) =>
    queryOptions({
      queryKey: ['subtitles', url],
      staleTime: Infinity,
      queryFn: async ({ signal }) => {
        const response = await fetch(url, { signal, headers: { Authorization: authorization(requireSession().token) } });
        if (!response.ok) throw new HttpError(response.status, `GET subtitles → ${response.status}`);
        return parseCues(await response.text());
      },
    }),
};
