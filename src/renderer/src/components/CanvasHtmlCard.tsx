import React, { memo, useEffect, useMemo, useState } from 'react'
import {
  Check,
  Code2,
  Copy,
  Eye,
  GripHorizontal,
  MousePointerClick,
  Lock,
  RefreshCw,
  Trash2
} from 'lucide-react'
import type { HtmlNode, PortSide } from '../types/board'
import type { ResizeDirection } from './CanvasElements'

export function buildSandboxedHtmlDocument(rawHtml: string, isLightTheme = true): string {
  const trimmed = String(rawHtml || '').trim()
  if (/<!doctype\s+html|<html[\s>]/i.test(trimmed)) {
    return trimmed
  }
  const bg = isLightTheme ? '#FFFDF7' : '#0F172A'
  const fg = isLightTheme ? '#0F172A' : '#F8FAFC'
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    background: ${bg};
    color: ${fg};
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    overflow: auto;
  }
</style>
</head>
<body>
${trimmed}
</body>
</html>`
}

export interface CanvasHtmlCardProps {
  node: HtmlNode
  isSelected: boolean
  isResizing?: boolean
  isLightTheme?: boolean
  activeThemeAccent: string
  disabledPointerEvents?: boolean
  onSelect: () => void
  onUpdate: (patch: Partial<HtmlNode>, opts?: { history?: boolean }) => void
  onDelete: () => void
  onDuplicate: () => void
  onStartMove: (startX: number, startY: number) => void
  onStartResize: (e: React.PointerEvent, dir: ResizeDirection) => void
  onStartConnect?: (sourceId: string, port: PortSide, clientX: number, clientY: number) => void
  onContextMenu?: (e: React.MouseEvent) => void
}

const PORT_SIDES: PortSide[] = ['top', 'right', 'bottom', 'left']

export const CanvasHtmlCard: React.FC<CanvasHtmlCardProps> = memo(
  ({
    node,
    isSelected,
    isResizing = false,
    isLightTheme = true,
    activeThemeAccent,
    disabledPointerEvents = false,
    onSelect,
    onUpdate,
    onDelete,
    onDuplicate,
    onStartMove,
    onStartResize,
    onStartConnect,
    onContextMenu
  }) => {
    const [showCode, setShowCode] = useState(false)
    const [draftHtml, setDraftHtml] = useState(node.html)
    const [pinnedInteractive, setPinnedInteractive] = useState(false)
    const [reloadKey, setReloadKey] = useState(0)

    useEffect(() => {
      if (!showCode) {
        setDraftHtml(node.html)
      }
    }, [node.html, showCode])

    const docHtml = useMemo(
      () => buildSandboxedHtmlDocument(node.html, isLightTheme),
      [node.html, isLightTheme]
    )

    const isInteractive =
      !showCode && !disabledPointerEvents && !isResizing && (isSelected || pinnedInteractive)

    const kindBadge = (node.kind || 'HTML').toUpperCase()
    const titleText = node.title || 'Interactive HTML'

    const handleApplyCode = (): void => {
      onUpdate({ html: draftHtml }, { history: true })
      setReloadKey((k) => k + 1)
      setShowCode(false)
    }

    return (
      <div
        id={node.id}
        className={`canvas-html-card ${isSelected ? 'selected' : ''} ${
          node.frameless ? 'is-frameless' : ''
        } ${isInteractive ? 'is-interactive' : ''} ${isLightTheme ? 'light' : 'dark'}`}
        style={
          {
            left: node.x,
            top: node.y,
            width: node.w,
            height: node.h,
            pointerEvents: disabledPointerEvents ? 'none' : 'auto',
            borderColor: isSelected ? activeThemeAccent : undefined,
            '--html-accent': node.color || activeThemeAccent
          } as React.CSSProperties
        }
        onPointerDown={(e) => {
          e.stopPropagation()
          if (!isSelected) onSelect()
        }}
        onContextMenu={(e) => {
          if (onContextMenu) {
            e.preventDefault()
            e.stopPropagation()
            onContextMenu(e)
          }
        }}
      >
        <div
          className="canvas-html-header"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return
            e.stopPropagation()
            onStartMove(e.clientX, e.clientY)
          }}
        >
          <div className="canvas-html-title-wrap">
            <GripHorizontal size={13} className="canvas-html-grip" />
            <span className="canvas-html-badge">{kindBadge}</span>
            <span className="canvas-html-title" title={titleText}>
              {titleText}
            </span>
          </div>
          <div className="canvas-html-actions">
            <button
              type="button"
              className={`canvas-html-btn ${pinnedInteractive ? 'active' : ''}`}
              title={
                pinnedInteractive
                  ? 'Unlock scroll (click shield when unselected)'
                  : 'Keep interactive (allow hover, orbit & wheel even when unselected)'
              }
              onClick={(e) => {
                e.stopPropagation()
                setPinnedInteractive((v) => !v)
              }}
            >
              {pinnedInteractive ? <MousePointerClick size={12} /> : <Lock size={12} />}
            </button>
            <button
              type="button"
              className={`canvas-html-btn ${showCode ? 'active' : ''}`}
              title={showCode ? 'Preview rendered HTML' : 'Edit HTML/CSS/JS source'}
              onClick={(e) => {
                e.stopPropagation()
                if (!showCode) setDraftHtml(node.html)
                setShowCode((v) => !v)
              }}
            >
              {showCode ? <Eye size={12} /> : <Code2 size={12} />}
            </button>
            <button
              type="button"
              className="canvas-html-btn"
              title="Reload HTML widget"
              onClick={(e) => {
                e.stopPropagation()
                setReloadKey((k) => k + 1)
              }}
            >
              <RefreshCw size={12} />
            </button>
            <button
              type="button"
              className="canvas-html-btn"
              title="Duplicate HTML widget"
              onClick={(e) => {
                e.stopPropagation()
                onDuplicate()
              }}
            >
              <Copy size={12} />
            </button>
            <button
              type="button"
              className="canvas-html-btn danger"
              title="Delete HTML widget"
              onClick={(e) => {
                e.stopPropagation()
                onDelete()
              }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>

        <div className="canvas-html-body">
          {showCode ? (
            <div
              className="canvas-html-editor-wrap"
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
            >
              <textarea
                className="canvas-html-code-editor"
                value={draftHtml}
                onChange={(e) => setDraftHtml(e.target.value)}
                spellCheck={false}
                aria-label="HTML widget source code"
              />
              <div className="canvas-html-editor-footer">
                <span className="canvas-html-editor-hint">
                  Sandboxed iframe (`sandbox=&quot;allow-scripts&quot;`) · {draftHtml.length} chars
                </span>
                <button
                  type="button"
                  className="canvas-html-apply-btn"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleApplyCode()
                  }}
                >
                  <Check size={12} />
                  <span>Apply</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <iframe
                key={reloadKey}
                className="canvas-html-iframe"
                sandbox="allow-scripts"
                srcDoc={docHtml}
                title={titleText}
                style={{
                  pointerEvents: isInteractive ? 'auto' : 'none'
                }}
              />
              {!isInteractive && !disabledPointerEvents && (
                <div
                  className="canvas-html-interact-shield"
                  title="Click to interact (scroll passes through to pan canvas)"
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    onSelect()
                  }}
                />
              )}
            </>
          )}
        </div>

        {/* Connector Ports */}
        {isSelected && onStartConnect && (
          <div className="card-port-handles">
            {PORT_SIDES.map((port) => (
              <button
                key={`html-port-${port}`}
                type="button"
                className={`card-port-dot port-${port}`}
                aria-label={`Connect from ${port}`}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  onStartConnect(node.id, port, e.clientX, e.clientY)
                }}
              />
            ))}
          </div>
        )}

        {/* Resize Handles */}
        <div className="card-resize-handles">
          {(['n', 's', 'e', 'w'] as const).map((dir) => (
            <div
              key={`html-edge-${dir}`}
              className={`resize-edge ${dir}`}
              onPointerDown={(e) => onStartResize(e, dir)}
            />
          ))}
          {isSelected &&
            (['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((dir) => (
              <div
                key={`html-h-${dir}`}
                className={`resize-handle ${dir}`}
                onPointerDown={(e) => onStartResize(e, dir)}
              />
            ))}
        </div>
      </div>
    )
  }
)
CanvasHtmlCard.displayName = 'CanvasHtmlCard'
