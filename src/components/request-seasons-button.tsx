import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { t } from '@/i18n';
import { missingSeasons, seasonEntries, seerrQueries } from '@/lib/seerr';

import { Button } from './button';

/**
 * Seasons of a series (by TMDB id) that Seerr reports as neither in the library nor requested, and that
 * have episodes. Empty while loading, when Seerr is not set up, or when it fails: a library page should
 * not show Seerr's problems.
 */
export function useMissingSeasons(tmdbId: number | string | null | undefined) {
  const id = Number(tmdbId);
  const { data: connection } = useQuery(seerrQueries.connection());
  const { data: details } = useQuery({ ...seerrQueries.details(connection?.base, 'tv', id), enabled: Boolean(connection && id) });
  return details ? missingSeasons(seasonEntries(details)) : [];
}

type Props = {
  /** The series' TMDB id, as in Jellyfin's `ProviderIds.Tmdb`. */
  tmdbId: number | string | null | undefined;
  onFocus?: () => void;
};

/** Opens the request screen for a series in the library that is missing seasons; renders nothing otherwise. */
export function RequestSeasonsButton({ tmdbId, onFocus }: Props) {
  const missing = useMissingSeasons(tmdbId);
  if (!missing.length) return null;
  return (
    <Button
      icon="add"
      label={t.request.requestMore}
      onPress={() => router.push({ pathname: '/request', params: { mediaType: 'tv', id: String(tmdbId) } })}
      onFocus={onFocus}
    />
  );
}
