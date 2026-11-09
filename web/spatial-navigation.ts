/**
 * The TV remote's D-pad in a browser. The arrow keys move focus to the nearest focusable element in
 * that direction, Enter presses it, and Escape and Backspace go back. It is close enough to Android
 * TV's focus search to try layouts in the web preview. Focus guides and traps have no effect.
 */
type Rect = DOMRect;

/** For each arrow key, whether a rect lies wholly past the focused one, and the axis focus moves along. */
const DIRECTIONS = {
  ArrowUp: { axis: 'y', ahead: (rect: Rect, from: Rect) => rect.bottom <= from.top + 1 },
  ArrowDown: { axis: 'y', ahead: (rect: Rect, from: Rect) => rect.top >= from.bottom - 1 },
  ArrowLeft: { axis: 'x', ahead: (rect: Rect, from: Rect) => rect.right <= from.left + 1 },
  ArrowRight: { axis: 'x', ahead: (rect: Rect, from: Rect) => rect.left >= from.right - 1 },
} as const;

type Direction = (typeof DIRECTIONS)[keyof typeof DIRECTIONS];

const FOCUSABLE = '[tabindex]:not([tabindex="-1"]), button, input, textarea, a[href]';

const center = (rect: Rect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });

function visible(element: HTMLElement) {
  const { width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0 && getComputedStyle(element).visibility !== 'hidden';
}

/** The nearest element ahead, scored by its distance along the direction plus twice its offset across it. */
function next(from: HTMLElement, { axis, ahead }: Direction) {
  const origin = from.getBoundingClientRect();
  const start = center(origin);
  const across = axis === 'x' ? 'y' : 'x';
  const score = (element: HTMLElement) => {
    const point = center(element.getBoundingClientRect());
    return Math.abs(point[axis] - start[axis]) + 2 * Math.abs(point[across] - start[across]);
  };
  return [...document.querySelectorAll<HTMLElement>(FOCUSABLE)]
    .filter((element) => !from.contains(element) && visible(element) && ahead(element.getBoundingClientRect(), origin))
    .sort((a, b) => score(a) - score(b))[0];
}

/** Room above a focused card for its row's title, as the TV's snap offsets leave. */
const ROW_TITLE_ROOM = 40;

function scrollsVertically(element: HTMLElement) {
  const { overflowY } = getComputedStyle(element);
  return (overflowY === 'auto' || overflowY === 'scroll') && element.scrollHeight > element.clientHeight;
}

/** Scrolls the card into its row, then brings the row up to the top of the list holding it, like the TV. */
function reveal(element: HTMLElement) {
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  let list = element.parentElement;
  while (list && !scrollsVertically(list)) list = list.parentElement;
  if (!list) return;
  const offset = element.getBoundingClientRect().top - list.getBoundingClientRect().top - ROW_TITLE_ROOM;
  list.scrollBy({ top: offset, behavior: 'smooth' });
}

export function installSpatialNavigation() {
  window.addEventListener('keydown', (event) => {
    const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : undefined;
    if (active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA') return;
    if (event.key === 'Escape' || event.key === 'Backspace') {
      event.preventDefault();
      history.back();
      return;
    }
    const direction = DIRECTIONS[event.key as keyof typeof DIRECTIONS];
    if (!direction) return;
    event.preventDefault();
    const target = active ? next(active, direction) : document.querySelector<HTMLElement>(FOCUSABLE);
    if (!target) return;
    target.focus({ preventScroll: true });
    reveal(target);
  });
}
