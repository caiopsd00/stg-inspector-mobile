export const FORM_SCROLL_TOP_GAP = 12;

// Coordinates are relative to the scroll content, not to the old viewport.
// Extra space lets even the last field reach the top without covering the footer.
export function scrollAlignment(y: number, viewportHeight: number, contentHeight: number) {
  const top = Math.max(0, y - FORM_SCROLL_TOP_GAP);
  return { top, extraBottom: Math.max(0, Math.ceil(top + viewportHeight - contentHeight)) };
}

export function shouldReplaceScrollTarget(currentPriority: number | undefined, nextPriority: number) {
  return currentPriority === undefined || nextPriority >= currentPriority;
}
