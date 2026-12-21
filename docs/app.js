/* Vexelboard GitHub Pages Interactivity: OS Detection, Live Release Tag, Theme Switcher,
   Interactive 3D Wave Demo (Canvas 2D), Docs Search, Scroll Spy & Copy Buttons */
;(function () {
  const RELEASE_API = 'https://api.github.com/repos/GT0096/vexelBoard/releases/latest'
  const DOWNLOAD_URLS = {
    win: 'https://github.com/GT0096/vexelBoard/releases/latest/download/Vexelboard-latest-Setup.exe',
    'mac-arm64':
      'https://github.com/GT0096/vexelBoard/releases/latest/download/Vexelboard-latest-arm64.dmg',
    'mac-x64':
      'https://github.com/GT0096/vexelBoard/releases/latest/download/Vexelboard-latest-x64.dmg',
    linux: 'https://github.com/GT0096/vexelBoard/releases/latest'
  }

  /* ---------------- 1. OS Detection & Primary Download CTA ---------------- */
  function detectPlatform() {
    const ua = (navigator.userAgent || '').toLowerCase()
    const plat = (navigator.platform || '').toLowerCase()
    if (ua.includes('win') || plat.includes('win')) {
      return { key: 'win', label: 'Download for Windows (.exe)' }
    }
    if (ua.includes('mac') || plat.includes('mac')) {
      const isArm = ua.includes('arm') || ua.includes('aarch64') || ua.includes('apple')
      return isArm
        ? { key: 'mac-arm64', label: 'Download for macOS Apple Silicon' }
        : { key: 'mac-x64', label: 'Download for macOS (.dmg)' }
    }
    if (ua.includes('linux') || plat.includes('linux')) {
      return { key: 'linux', label: 'Download for Linux / Releases' }
    }
    return { key: 'win', label: 'Download Vexelboard' }
  }

  function applyPlatformHighlight() {
    const info = detectPlatform()
    const heroBtn = document.getElementById('hero-primary-download')
    if (heroBtn) {
      heroBtn.setAttribute('href', DOWNLOAD_URLS[info.key] || DOWNLOAD_URLS.win)
      heroBtn.textContent = info.label
    }
    const cards = document.querySelectorAll('.dl-card[data-platform]')
    cards.forEach((card) => {
      if (card.getAttribute('data-platform') === info.key) {
        card.classList.add('recommended')
        if (!card.querySelector('.dl-badge')) {
          const badge = document.createElement('span')
          badge.className = 'dl-badge'
          badge.textContent = 'RECOMMENDED'
          card.appendChild(badge)
        }
      }
    })
  }

  /* ---------------- 2. Live Latest Release Tag Fetch ---------------- */
  async function loadLatestReleaseTag() {
    const pill = document.getElementById('release-version-pill')
    if (!pill) return
    try {
      const res = await fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } })
      if (!res.ok) return
      const data = await res.json()
      if (data && typeof data.tag_name === 'string' && data.tag_name.trim()) {
        pill.textContent = `Latest ${data.tag_name.trim()}`
      }
    } catch {
      // Offline or rate-limited — keep static "Latest Release" label
    }
  }

  /* ---------------- 3. Live Board Theme Switcher ---------------- */
  function initThemeSwitcher() {
    const storageKey = 'vexelboard.site.theme'
    const buttons = Array.from(document.querySelectorAll('.theme-dot[data-theme-choice]'))
    const setTheme = (theme) => {
      const valid = ['cream', 'butter', 'chalk', 'blueprint'].includes(theme) ? theme : 'cream'
      document.body.setAttribute('data-board-theme', valid)
      buttons.forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-theme-choice') === valid)
      })
      try {
        localStorage.setItem(storageKey, valid)
      } catch {
        // ignore storage restrictions
      }
    }
    let saved = 'cream'
    try {
      saved = localStorage.getItem(storageKey) || 'cream'
    } catch {
      saved = 'cream'
    }
    setTheme(saved)
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => setTheme(btn.getAttribute('data-theme-choice') || 'cream'))
    })
  }

  /* ---------------- 4. Interactive 3D Wave Demo (Hero Mini-Whiteboard) ---------------- */
  function initWaveDemo() {
    const canvas = document.getElementById('wave-canvas')
    const freqInput = document.getElementById('wave-freq')
    const ampInput = document.getElementById('wave-amp')
    const playBtn = document.getElementById('wave-play-btn')
    const readout = document.getElementById('wave-readout')
    if (!canvas || !freqInput || !ampInput || !playBtn) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = 460
    let height = 225
    let yaw = 0.72
    let pitch = 0.56
    let phase = 0
    let playing = true
    let dragging = false
    let lastX = 0
    let lastY = 0
    let rafId = null

    function resize() {
      const rect = canvas.parentElement ? canvas.parentElement.getBoundingClientRect() : canvas.getBoundingClientRect()
      width = Math.max(220, Math.round(rect.width))
      height = Math.max(160, Math.round(rect.height))
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    function project(x, y, z) {
      const cosY = Math.cos(yaw)
      const sinY = Math.sin(yaw)
      const cosP = Math.cos(pitch)
      const sinP = Math.sin(pitch)

      const x1 = x * cosY - z * sinY
      const z1 = x * sinY + z * cosY
      const y2 = y * cosP - z1 * sinP
      const z2 = y * sinP + z1 * cosP

      const fov = 7.2
      const scale = (Math.min(width, height) * 0.62) / (fov + z2 + 3.2)
      return {
        sx: width * 0.5 + x1 * scale,
        sy: height * 0.54 - y2 * scale,
        depth: z2
      }
    }

    function colorForHeight(norm) {
      const clamped = Math.max(0, Math.min(1, norm))
      if (clamped < 0.35) return '#67E8F9'
      if (clamped < 0.65) return '#7BF1A8'
      if (clamped < 0.85) return '#FFE566'
      return '#FF5E5B'
    }

    function renderFrame() {
      const freq = Number(freqInput.value) || 1.6
      const amp = Number(ampInput.value) || 1.0
      if (readout) {
        readout.textContent = `f=${freq.toFixed(1)} A=${amp.toFixed(1)}`
      }

      ctx.fillStyle = '#0F172A'
      ctx.fillRect(0, 0, width, height)

      const n = 16
      const span = 2.6
      const grid = []
      for (let i = 0; i <= n; i++) {
        const row = []
        const gx = -span + (2 * span * i) / n
        for (let j = 0; j <= n; j++) {
          const gz = -span + (2 * span * j) / n
          const dist = Math.hypot(gx, gz)
          const gy = Math.sin(dist * freq * 1.45 - phase) * amp * Math.exp(-dist * 0.22) * 0.95
          row.push({ p: project(gx, gy, gz), y: gy })
        }
        grid.push(row)
      }

      const quads = []
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const a = grid[i][j]
          const b = grid[i + 1][j]
          const c = grid[i + 1][j + 1]
          const d = grid[i][j + 1]
          const depth = (a.p.depth + b.p.depth + c.p.depth + d.p.depth) * 0.25
          const avgY = (a.y + b.y + c.y + d.y) * 0.25
          quads.push({ a: a.p, b: b.p, c: c.p, d: d.p, depth, avgY })
        }
      }
      quads.sort((q1, q2) => q2.depth - q1.depth)

      ctx.lineWidth = 0.8
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)'
      for (let k = 0; k < quads.length; k++) {
        const q = quads[k]
        const norm = (q.avgY / Math.max(0.3, amp) + 1) * 0.5
        ctx.fillStyle = colorForHeight(norm)
        ctx.beginPath()
        ctx.moveTo(q.a.sx, q.a.sy)
        ctx.lineTo(q.b.sx, q.b.sy)
        ctx.lineTo(q.c.sx, q.c.sy)
        ctx.lineTo(q.d.sx, q.d.sy)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
    }

    function tick() {
      if (playing) {
        phase += 0.045
      }
      renderFrame()
      if (playing) {
        rafId = requestAnimationFrame(tick)
      } else {
        rafId = null
      }
    }

    function ensureFrame() {
      if (rafId === null) {
        if (playing) {
          rafId = requestAnimationFrame(tick)
        } else {
          renderFrame()
        }
      }
    }

    canvas.addEventListener('pointerdown', (e) => {
      dragging = true
      lastX = e.clientX
      lastY = e.clientY
      canvas.setPointerCapture?.(e.pointerId)
    })

    window.addEventListener('pointermove', (e) => {
      if (!dragging) return
      const dx = e.clientX - lastX
      const dy = e.clientY - lastY
      lastX = e.clientX
      lastY = e.clientY
      yaw += dx * 0.0085
      pitch = Math.max(-0.25, Math.min(1.25, pitch + dy * 0.008))
      if (!playing) renderFrame()
    })

    window.addEventListener('pointerup', () => {
      dragging = false
    })

    freqInput.addEventListener('input', () => ensureFrame())
    ampInput.addEventListener('input', () => ensureFrame())

    playBtn.addEventListener('click', () => {
      playing = !playing
      playBtn.textContent = playing ? 'Pause' : 'Play'
      playBtn.style.background = playing ? '#7BF1A8' : '#FFE566'
      ensureFrame()
    })

    resize()
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      const ro = new ResizeObserver(() => {
        resize()
        renderFrame()
      })
      ro.observe(canvas.parentElement)
    } else {
      window.addEventListener('resize', () => {
        resize()
        renderFrame()
      })
    }

    rafId = requestAnimationFrame(tick)
  }

  /* ---------------- 5. User Guide Search & TOC Scroll-Spy ---------------- */
  function initDocsNavigation() {
    const searchInput = document.getElementById('doc-search')
    const matchCount = document.getElementById('doc-match-count')
    const emptyState = document.getElementById('docs-empty')
    const chapters = Array.from(document.querySelectorAll('.doc-chapter'))
    const tocLinks = Array.from(document.querySelectorAll('#docs-toc a'))

    function runFilter() {
      const q = (searchInput ? searchInput.value : '').trim().toLowerCase()
      let visible = 0
      chapters.forEach((chapter) => {
        const text = (chapter.textContent || '').toLowerCase()
        const show = !q || text.includes(q)
        chapter.classList.toggle('is-hidden', !show)
        if (show) visible += 1
        const link = tocLinks.find((a) => a.getAttribute('href') === `#${chapter.id}`)
        if (link) link.style.display = show ? 'block' : 'none'
      })
      if (matchCount) {
        matchCount.textContent = `${visible} chapter${visible === 1 ? '' : 's'}${q ? ' matched' : ''}`
      }
      if (emptyState) {
        emptyState.style.display = visible === 0 ? 'block' : 'none'
      }
    }

    if (searchInput) {
      searchInput.addEventListener('input', runFilter)
    }

    if (typeof IntersectionObserver !== 'undefined' && chapters.length > 0) {
      const io = new IntersectionObserver(
        (entries) => {
          const hit = entries.find((e) => e.isIntersecting)
          if (!hit) return
          const id = hit.target.id
          tocLinks.forEach((a) => {
            a.classList.toggle('active', a.getAttribute('href') === `#${id}`)
          })
        },
        { rootMargin: '-18% 0px -68% 0px', threshold: 0.05 }
      )
      chapters.forEach((c) => io.observe(c))
    }
  }

  /* ---------------- 6. Copy Buttons on Code Blocks ---------------- */
  function initCopyButtons() {
    document.querySelectorAll('.copy-btn[data-copy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const wrap = btn.closest('.code-wrap')
        const codeEl = wrap ? wrap.querySelector('pre code') : null
        const text = codeEl ? codeEl.textContent || '' : ''
        if (!text) return
        try {
          await navigator.clipboard.writeText(text)
          const prev = btn.textContent
          btn.textContent = 'Copied!'
          btn.style.background = '#7BF1A8'
          setTimeout(() => {
            btn.textContent = prev
            btn.style.background = ''
          }, 1500)
        } catch {
          btn.textContent = 'Select & Copy'
        }
      })
    })
  }

  applyPlatformHighlight()
  void loadLatestReleaseTag()
  initThemeSwitcher()
  initWaveDemo()
  initDocsNavigation()
  initCopyButtons()
})()
