import { requireSession } from '../session';
import { buildUrl, type BaseItem, type TrickplayInfo } from './api';

/** One thumbnail: the tile sheet it is in, that sheet's grid, and its cell. */
export type TrickplayFrame = { uri: string; columns: number; rows: number; column: number; row: number };

export type Trickplay = {
  info: TrickplayInfo;
  /** Every tile sheet, in order. */
  sheets: string[];
  frameAt: (seconds: number) => TrickplayFrame;
};

/** Seek thumbnails for one media source at the smallest generated width, or undefined if none exist. */
export function trickplayOf(item: BaseItem | undefined, mediaSourceId: string): Trickplay | undefined {
  const resolutions = item?.Trickplay?.[mediaSourceId] ?? Object.values(item?.Trickplay ?? {})[0];
  const [info] = Object.values(resolutions ?? {}).sort((a, b) => a.Width - b.Width);
  if (!item || !info) return undefined;

  const { server, token } = requireSession();
  const perSheet = info.TileWidth * info.TileHeight;
  const sheetUrl = (index: number) => buildUrl(server, `Videos/${item.Id}/Trickplay/${info.Width}/${index}.jpg`, { mediaSourceId, ApiKey: token });

  return {
    info,
    sheets: Array.from({ length: Math.ceil(info.ThumbnailCount / perSheet) }, (_, index) => sheetUrl(index)),
    frameAt: (seconds) => {
      const index = Math.min(info.ThumbnailCount - 1, Math.max(0, Math.floor((seconds * 1000) / info.Interval)));
      const sheet = Math.floor(index / perSheet);
      const cell = index % perSheet;
      // The last sheet is cropped to the thumbnails it holds.
      const tiles = Math.min(perSheet, info.ThumbnailCount - sheet * perSheet);
      const rows = Math.ceil(tiles / info.TileWidth);
      return {
        uri: sheetUrl(sheet),
        columns: rows > 1 ? info.TileWidth : tiles,
        rows,
        column: cell % info.TileWidth,
        row: Math.floor(cell / info.TileWidth),
      };
    },
  };
}
