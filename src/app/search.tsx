import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import { Button } from '@/components/button';
import { LoadFallback, loadState, type LoadState } from '@/components/query-state';
import { Row } from '@/components/row';
import { SeerrResultsRow, useSeerrSearch } from '@/components/seerr-row';
import { EmptyState } from '@/components/state-view';
import { TextField } from '@/components/text-field';
import { t } from '@/i18n';
import { classifyError, describeProblem } from '@/lib/errors';
import type { BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries } from '@/lib/jellyfin/library';
import { useOnline } from '@/lib/network';
import { colors, motion, space, type } from '@/theme';

/** Both the library's and Seerr's search queries wait for this many letters. */
const MIN_TERM = 2;

const openItem = ({ Id }: BaseItem) => router.push({ pathname: '/item/[id]', params: { id: Id } });

/** The previous term's hits stay until the new ones arrive, so results never blink per keystroke. */
function useLibrarySearch(term: string) {
  return useQuery({ ...libraryQueries.search(term), placeholderData: keepPreviousData });
}

type LibrarySearch = ReturnType<typeof useLibrarySearch>;
type SeerrSearch = ReturnType<typeof useSeerrSearch>;

/**
 * The field on top, then the library's hits and Seerr's requestable ones in labelled rows below it.
 * Down from the field enters the first row; up from it returns to the field.
 */
export default function Search() {
  const [term, setTerm] = useState('');
  const query = useDeferredValue(term.trim());
  const searching = query.length >= MIN_TERM;
  const library = useLibrarySearch(query);
  const seerr = useSeerrSearch(query);
  const fetching = searching && (library.isFetching || seerr.fetching);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      snapToAlignment="item"
      scrollAnimationDuration={motion.scroll}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <TextField
          icon="search"
          value={term}
          onChangeText={setTerm}
          placeholder={t.search.placeholder}
          autoFocus
          returnKeyType="search"
          style={styles.field}
          trailing={fetching ? <ActivityIndicator size="small" color={colors.textDim} /> : null}
        />
      </View>
      {searching ? (
        // Entering the results from the field lands on the first card (or the last one focused), not
        // on whichever card Android finds nearest below the field.
        <TVFocusGuideView autoFocus>
          <Results library={library} seerr={seerr} />
        </TVFocusGuideView>
      ) : (
        <EmptyState icon="search-outline" title={t.search.hintTitle} message={seerr.connected ? t.search.hintMessageSeerr : t.search.hintMessage} fill />
      )}
    </ScrollView>
  );
}

function Results({ library, seerr }: { library: LibrarySearch; seerr: SeerrSearch }) {
  if (library.data?.length || seerr.results.length) return <Sections library={library} seerr={seerr} />;

  // A settled library answer, even the previous term's while the next loads, keeps "no matches" up
  // instead of trading it for a spinner per keystroke; the field's spinner shows the search is running.
  const state: LoadState = library.isSuccess ? { kind: seerr.loading ? 'loading' : 'empty' } : loadState([library], false);
  const message = seerr.error ? t.search.noHitsSeerrDown : seerr.connected ? t.search.noHitsAnywhere : t.search.noHitsLibrary;
  return <LoadFallback state={state} empty={<EmptyState icon="search-outline" title={t.search.noHitsTitle} message={message} fill />} />;
}

/** Hits split by kind, so episodes get landscape stills with their series name instead of the series' poster. */
function Sections({ library, seerr }: { library: LibrarySearch; seerr: SeerrSearch }) {
  const items = library.data ?? [];
  const titles = items.filter(({ Type }) => Type !== 'Episode');
  const episodes = items.filter(({ Type }) => Type === 'Episode');

  return (
    <>
      <Row title={t.search.inLibrary} items={titles} variant="poster" onSelect={openItem} />
      <Row title={t.search.episodes} items={episodes} variant="landscape" onSelect={openItem} />
      {items.length ? null : <LibraryNote library={library} />}
      <SeerrResultsRow title={t.search.requestable} results={seerr.results} />
      {!seerr.results.length && seerr.error ? <SectionNote title={t.search.requestable} message={t.search.seerrUnreachable} onRetry={seerr.retry} /> : null}
    </>
  );
}

/** Why the library section is empty while Seerr has hits: no match, still searching, or a failure. */
function LibraryNote({ library }: { library: LibrarySearch }) {
  const online = useOnline();
  if (library.isSuccess) return <SectionNote title={t.search.inLibrary} message={t.search.libraryNoHits} />;
  if (library.isError) {
    const { title } = describeProblem(classifyError(library.error, online));
    return <SectionNote title={t.search.inLibrary} message={title} onRetry={() => library.refetch()} />;
  }
  return <SectionNote title={t.search.inLibrary} message={online ? t.search.searching : t.states.offlineTitle} />;
}

type SectionNoteProps = { title: string; message: string; onRetry?: () => void };

/** A section's heading with one line in place of its row, aligned like the rows around it. */
function SectionNote({ title, message, onRetry }: SectionNoteProps) {
  return (
    <View style={styles.note}>
      <Text style={type.section}>{title}</Text>
      <View style={styles.noteBody}>
        <Text style={type.meta}>{message}</Text>
        {onRetry ? <Button icon="refresh" label={t.common.retry} onPress={onRetry} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  // Grows to the screen's height so the hint and empty states center below the field.
  content: { flexGrow: 1, paddingTop: space.lg, paddingBottom: space.xl * 2 },
  header: { paddingHorizontal: space.gutter, marginBottom: space.lg },
  field: { maxWidth: 560 },
  note: { paddingHorizontal: space.gutter, marginBottom: space.lg, gap: space.sm },
  noteBody: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 36 },
});
