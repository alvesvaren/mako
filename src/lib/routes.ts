import { router } from 'expo-router';

import { resumeSeconds, type BaseItem } from './jellyfin/api';

/** Plays an item, from where the user stopped unless told otherwise. */
export function playItem(item: BaseItem, start = resumeSeconds(item)) {
  router.push({ pathname: '/player/[id]', params: { id: item.Id, start: String(start) } });
}
