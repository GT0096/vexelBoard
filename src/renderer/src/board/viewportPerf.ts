import type { CanvasTransform, InkPoint } from '../types/board'

export interface ViewportWorldBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/**
 * Computes the visible world-space bounding box for the current camera transform,
 * padded by `overscanPx` screen pixels so cards mount smoothly before entering view.
 */
export function computeViewportWorldBounds(
  view: CanvasTransform,
  viewportW: number,
  viewportH: number,
  overscanPx = 750
): ViewportWorldBounds {
  const z = Math.max(0.1, view.zoom || 1)
  const w = Math.max(1, viewportW || 1280)
  const h = Math.max(1, viewportH || 800)
  const pad = overscanPx / z
  return {
    minX: -view.panX / z - pad,
    minY: -view.panY / z - pad,
    maxX: (w - view.panX) / z + pad,
    maxY: (h - view.panY) / z + pad
  }
}

export function isRectInViewport(
  x: number,
  y: number,
  w: number,
  h: number,
  bounds: ViewportWorldBounds
): boolean {
  const rx1 = Math.min(x, x + w)
  const ry1 = Math.min(y, y + h)
  const rx2 = Math.max(x, x + w)
  const ry2 = Math.max(y, y + h)
  return rx2 >= bounds.minX && rx1 <= bounds.maxX && ry2 >= bounds.minY && ry1 <= bounds.maxY
}

const MAX_KATEX_CACHE_SIZE = 500
const katexHtmlCache = new Map<string, string>()

/**
 * Memoizes `katex.renderToString` output in a bounded FIFO cache so panning/editing
 * unrelated cards never re-parses LaTeX formulas on populated boards.
 */
export function getCachedKatexHtml(
  latex: string,
  renderFn: (expr: string) => string
): string {
  const key = String(latex ?? '')
  const hit = katexHtmlCache.get(key)
  if (hit !== undefined) {
    return hit
  }
  const rendered = renderFn(key)
  if (katexHtmlCache.size >= MAX_KATEX_CACHE_SIZE) {
    const oldestKey = katexHtmlCache.keys().next().value
    if (oldestKey !== undefined) katexHtmlCache.delete(oldestKey)
  }
  katexHtmlCache.set(key, rendered)
  return rendered
}

const inkPathCache = new WeakMap<InkPoint[], { size: number; path: string }>()

/**
 * Memoizes freehand SVG path outlines keyed by the immutable `points` array reference.
 */
export function getCachedInkPath(
  points: InkPoint[],
  size: number,
  buildPathFn: (pts: InkPoint[], strokeSize: number) => string
): string {
  const hit = inkPathCache.get(points)
  if (hit && hit.size === size) {
    return hit.path
  }
  const path = buildPathFn(points, size)
  inkPathCache.set(points, { size, path })
  return path
}
