import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { api } from './jellyfin/api';

/** How a media segment is handled: hidden, offered as a button, or skipped automatically. */
export type SkipMode = 'none' | 'ask' | 'auto';

const SKIP_MODES: SkipMode[] = ['none', 'ask', 'auto'];

/** The plugin serializes enums either by name or by index. */
const skipMode = z
  .union([z.enum(SKIP_MODES), z.number().int().min(0).max(2)])
  .transform((mode): SkipMode => (typeof mode === 'number' ? SKIP_MODES[mode] : mode));

const lockable = <T extends z.ZodType>(value: T) => z.object({ value: value.nullish() }).nullish().catch(null);

const config = z.object({
  settings: z
    .object({
      /** Plugin 0.70 and later. */
      seerr: z.object({ serverUrl: lockable(z.string()) }).nullish().catch(null),
      /** Before plugin 0.70, which still keeps it in its saved configuration but no longer serves it. */
      jellyseerrServerUrl: lockable(z.string()),
      skipIntro: lockable(skipMode),
      skipOutro: lockable(skipMode),
      skipRecap: lockable(skipMode),
      skipCommercial: lockable(skipMode),
      skipPreview: lockable(skipMode),
    })
    .nullish(),
});

const DEFAULT_SKIP: SkipMode = 'ask';

/** Admin-managed client settings from the Streamyfin Jellyfin plugin, or defaults when it is not installed. */
export async function fetchStreamyfinSettings() {
  const { settings } = await api('streamyfin/config', config).catch(() => ({ settings: null }));
  return {
    seerrUrl: settings?.seerr?.serverUrl?.value ?? settings?.jellyseerrServerUrl?.value ?? null,
    skip: {
      Intro: settings?.skipIntro?.value ?? DEFAULT_SKIP,
      Outro: settings?.skipOutro?.value ?? DEFAULT_SKIP,
      Recap: settings?.skipRecap?.value ?? DEFAULT_SKIP,
      Commercial: settings?.skipCommercial?.value ?? DEFAULT_SKIP,
      Preview: settings?.skipPreview?.value ?? DEFAULT_SKIP,
    } satisfies Record<string, SkipMode>,
  };
}

export const streamyfinQueries = {
  settings: () =>
    queryOptions({
      queryKey: ['streamyfin', 'settings'],
      staleTime: 10 * 60_000,
      queryFn: fetchStreamyfinSettings,
    }),
};
