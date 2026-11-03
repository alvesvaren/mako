import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PosterGrid } from '@/components/poster-grid';
import { SeerrRow } from '@/components/seerr-row';
import { TextField } from '@/components/text-field';
import { libraryQueries } from '@/lib/jellyfin/library';
import { colors, space, type } from '@/theme';

export default function Search() {
  const [term, setTerm] = useState('');
  const query = useDeferredValue(term.trim());
  const { data = [], isFetching } = useQuery(libraryQueries.search(query));

  return (
    <View style={styles.screen}>
      <PosterGrid
        items={data}
        onSelect={({ Id }) => router.push({ pathname: '/item/[id]', params: { id: Id } })}
        footer={<SeerrRow term={query} />}
        header={
          <View style={styles.header}>
            <TextField
              value={term}
              onChangeText={setTerm}
              placeholder="Sök filmer och serier"
              autoFocus
              returnKeyType="search"
            />
            {query.length >= 2 && !isFetching && !data.length ? <Text style={type.meta}>Inget i biblioteket</Text> : null}
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { gap: space.md, marginBottom: space.lg },
});
