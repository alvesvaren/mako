import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { BaseItem } from '@/lib/jellyfin/api';
import { carriesPlayedState, setPlayed } from '@/lib/jellyfin/library';

/**
 * Toggles items between watched and unwatched. `isPlayed` reports the requested state from the press
 * until the refetched item arrives, so a mark shows at once and never flickers back.
 */
export function usePlayedToggle() {
  const queryClient = useQueryClient();
  const { mutate, isPending, variables } = useMutation({
    mutationFn: ({ id, played }: { id: string; played: boolean }) => setPlayed(id, played),
    // Returned, so the mutation stays pending until the refetch lands.
    onSettled: () => queryClient.invalidateQueries({ predicate: carriesPlayedState }),
  });
  const isPlayed = (item: BaseItem) => (isPending && variables.id === item.Id ? variables.played : Boolean(item.UserData?.Played));
  const toggle = (item: BaseItem) => mutate({ id: item.Id, played: !isPlayed(item) });
  return { isPlayed, toggle };
}
