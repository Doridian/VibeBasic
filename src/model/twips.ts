// 1 pixel = 15 twips everywhere. The model stores twips; rendering divides by 15.

export function twipsToPx(t: number): number { return Math.round(t / 15); }
export function pxToTwips(px: number): number { return px * 15; }

/** The height in px of one line of text in a font of `points` (13 px for MS Sans Serif 8, as the designer draws it). */
export function lineHeightPx(points: number): number { return Math.round(13 * points / 8); }
