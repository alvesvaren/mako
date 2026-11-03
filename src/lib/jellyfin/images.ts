import { PixelRatio } from 'react-native';

import { requireSession } from '../session';
import { buildUrl, type BaseItem } from './api';

type ImageType = 'Primary' | 'Backdrop' | 'Thumb' | 'Logo';

type ImageRef = { itemId: string; type: ImageType; tag: string };

const QUALITY = 90;

function toUrl({ itemId, type, tag }: ImageRef, size: { width?: number; height?: number }) {
  const px = (dp?: number) => (dp ? PixelRatio.getPixelSizeForLayoutSize(dp) : undefined);
  return buildUrl(requireSession().server, `Items/${itemId}/Images/${type}`, {
    tag,
    quality: QUALITY,
    fillWidth: px(size.width),
    fillHeight: px(size.height),
  });
}

function firstRef(candidates: (ImageRef | false | null | undefined | '')[]) {
  return candidates.find((ref): ref is ImageRef => Boolean(ref && ref.tag));
}

function posterRef(item: BaseItem) {
  return firstRef([
    item.Type === 'Episode' && item.SeriesId && { itemId: item.SeriesId, type: 'Primary', tag: item.SeriesPrimaryImageTag ?? '' },
    { itemId: item.Id, type: 'Primary', tag: item.ImageTags?.Primary ?? '' },
  ]);
}

function landscapeRef(item: BaseItem) {
  return firstRef([
    item.Type === 'Episode' && { itemId: item.Id, type: 'Primary', tag: item.ImageTags?.Primary ?? '' },
    { itemId: item.Id, type: 'Thumb', tag: item.ImageTags?.Thumb ?? '' },
    { itemId: item.Id, type: 'Backdrop', tag: item.BackdropImageTags?.[0] ?? '' },
    item.ParentThumbItemId && { itemId: item.ParentThumbItemId, type: 'Thumb', tag: item.ParentThumbImageTag ?? '' },
    item.ParentBackdropItemId && { itemId: item.ParentBackdropItemId, type: 'Backdrop', tag: item.ParentBackdropImageTags?.[0] ?? '' },
  ]);
}

function backdropRef(item: BaseItem) {
  return firstRef([
    { itemId: item.Id, type: 'Backdrop', tag: item.BackdropImageTags?.[0] ?? '' },
    item.ParentBackdropItemId && { itemId: item.ParentBackdropItemId, type: 'Backdrop', tag: item.ParentBackdropImageTags?.[0] ?? '' },
  ]);
}

function logoRef(item: BaseItem) {
  return firstRef([
    { itemId: item.Id, type: 'Logo', tag: item.ImageTags?.Logo ?? '' },
    item.ParentLogoItemId && { itemId: item.ParentLogoItemId, type: 'Logo', tag: item.ParentLogoImageTag ?? '' },
  ]);
}

const sized = (pick: (item: BaseItem) => ImageRef | undefined) => (item: BaseItem, size: { width?: number; height?: number }) => {
  const ref = pick(item);
  return ref ? toUrl(ref, size) : undefined;
};

export const posterUrl = sized(posterRef);
export const landscapeUrl = sized(landscapeRef);
export const backdropUrl = sized(backdropRef);
export const logoUrl = sized(logoRef);
