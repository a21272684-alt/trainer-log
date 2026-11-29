// SNS 공유 카드 — 인스타 스토리 크기(1080×1920) 이미지를 canvas 로 그리고 폰 공유 창으로 보낸다.
// 시안: https://claude.ai/artifact/8uLkASMftoNr99tV1nTU6v (다크 바탕 · 라임 포인트, 2026-11-29 확정)
// 개인정보: 회원 이름은 성만(김**), 체중은 숫자 없이 변화량 · 추이만.

const W = 1080, H = 1920, S = W / 405   // 시안(405px 폭) 기준 치수를 그대로 쓰려고 배율을 곱한다
const LIME = '#c8f135', BG = '#111111', BOX = '#1c1c1c', LINE = '#2c2c2c'
const FONT = "'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif"

// ── 데이터 정리 ─────────────────────────────────────────────

export function maskName(name) {
  const n = (name || '').trim()
  if (!n) return '회원'
  return n[0] + '*'.repeat(Math.max(1, Math.min(n.length - 1, 2)))
}

export function formatVolume(kg) {
  const v = Math.round(kg || 0)
  if (v >= 1000) return { num: (v / 1000).toFixed(1), unit: '톤', short: (v / 1000).toFixed(1) + 't' }
  return { num: String(v), unit: 'kg', short: v + 'kg' }
}

// 운동 배열 → 종목 수 · 세트 수 · 총 볼륨 · 종목별 가장 무거운 세트
export function summarizeExercises(exercises) {
  const list = (Array.isArray(exercises) ? exercises : []).filter(e => e && (e.name || '').trim())
  let volume = 0, sets = 0, topWeight = 0, topName = ''
  const rows = list.map(ex => {
    const ss = Array.isArray(ex.sets) ? ex.sets : []
    let best = null
    ss.forEach(s => {
      const w = parseFloat(s?.weight) || 0, r = parseInt(s?.reps) || 0
      volume += w * r
      if (!best || w > best.w || (w === best.w && r > best.r)) best = { w, r }
      if (w > topWeight) { topWeight = w; topName = ex.name }
    })
    sets += ss.length
    const bestText = best ? [best.w ? `${best.w}kg` : null, best.r ? `${best.r}회` : null].filter(Boolean).join(' × ') : ''
    return { name: ex.name.trim(), best: bestText, sets: ss.length }
  })
  return { rows, count: list.length, sets, volume, topWeight, topName }
}

// AI 일지에서 '트레이너 코멘트' 첫 문장을 뽑는다 (없으면 본문 첫 문장). 회원 실명은 가린다.
export function firstCommentSentence(content, memberName) {
  const lines = (content || '').split('\n').map(s => s.trim())
  const isHeader = s => /^[\u{1F300}-\u{1FAFF}☀-➿—-]/u.test(s)
  let start = lines.findIndex(s => s.includes('트레이너 코멘트'))
  let body = []
  if (start >= 0) {
    for (let i = start + 1; i < lines.length; i++) {
      if (!lines[i]) { if (body.length) break; else continue }
      if (isHeader(lines[i])) break
      body.push(lines[i])
    }
  }
  if (!body.length) body = lines.filter(s => s && !isHeader(s)).slice(0, 2)
  let text = body.join(' ')
  const m = text.match(/^.+?[.!?](?=\s|$)/)
  if (m) text = m[0]
  if (text.length > 90) text = text.slice(0, 88) + '…'
  const n = (memberName || '').trim()
  if (n.length >= 2) {
    text = text.split(n).join(maskName(n))
    if (n.length >= 3) text = text.split(n.slice(1)).join(maskName(n))   // 성 빼고 부르는 경우(민수 회원님)
  }
  return text
}

// 출석 날짜들 → 그 날짜가 든 주부터 거꾸로 몇 주 연속 출석했는지
export function weekStreak(dates, untilDate) {
  // 날짜 문자열은 한국 날짜 그대로 — toISOString 은 UTC 라 하루 밀려서 쓰지 않는다
  const ymd = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  const weekKey = d => {
    const x = new Date(d + 'T00:00:00')
    x.setDate(x.getDate() - (x.getDay() + 6) % 7)   // 그 주 월요일
    return ymd(x)
  }
  const weeks = new Set((dates || []).map(weekKey))
  const cur = new Date(weekKey(untilDate) + 'T00:00:00')
  let n = 0
  while (weeks.has(ymd(cur))) { n++; cur.setDate(cur.getDate() - 7) }
  return n
}

// ── 그리기 ──────────────────────────────────────────────────

function font(px, weight) { return `${weight} ${Math.round(px * S)}px ${FONT}` }

function roundRect(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath()
  ctx.roundRect(x * S, y * S, w * S, h * S, r * S)
  if (fill) { ctx.fillStyle = fill; ctx.fill() }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = S; ctx.stroke() }
}

function text(ctx, str, x, y, px, weight, color, align = 'left') {
  ctx.font = font(px, weight); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'
  ctx.fillText(str, x * S, y * S)
  return ctx.measureText(str).width / S
}

// 한글은 띄어쓰기 단위로, 너무 긴 낱말은 글자 단위로 줄바꿈
function wrap(ctx, str, maxW, px, weight) {
  ctx.font = font(px, weight)
  const out = []
  let line = ''
  for (const word of str.split(' ')) {
    const tryLine = line ? line + ' ' + word : word
    if (ctx.measureText(tryLine).width / S <= maxW) { line = tryLine; continue }
    if (line) out.push(line)
    line = ''
    for (const ch of word) {
      if (ctx.measureText(line + ch).width / S > maxW) { out.push(line); line = ch } else line += ch
    }
  }
  if (line) out.push(line)
  return out
}

function pill(ctx, label, x, y) {
  ctx.font = font(12, 700)
  const w = ctx.measureText(label).width / S + 22
  roundRect(ctx, x, y, w, 25, 12.5, LIME)
  text(ctx, label, x + 11, y + 17, 12, 700, BG)
}

function logo(ctx, x, y) {
  const s = 34 / 512
  ctx.save(); ctx.translate(x * S, y * S); ctx.scale(s * S, s * S)
  ctx.fillStyle = '#1f1f1f'; ctx.beginPath(); ctx.roundRect(0, 0, 512, 512, 112); ctx.fill()
  ctx.save(); ctx.translate(256, 176); ctx.scale(0.5, 0.5); ctx.translate(-256, -256); ctx.fillStyle = LIME
  ;[[186,238,140,36,18],[150,196,36,120,14],[116,216,34,80,14],[94,232,22,48,10],[326,196,36,120,14],[362,216,34,80,14],[396,232,22,48,10]]
    .forEach(([a,b,c,d,r]) => { ctx.beginPath(); ctx.roundRect(a,b,c,d,r); ctx.fill() })
  ctx.restore()
  ctx.fillStyle = LIME; ctx.font = `900 190px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('오운', 256, 398)
  ctx.restore()
}

function header(ctx, tag, dateStr) {
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H)
  pill(ctx, tag, 30, 44)
  text(ctx, dateStr, 375, 61, 12, 400, '#a3a3a3', 'right')
}

function drawTrainer(ctx, d) {
  header(ctx, 'AI 수업일지', d.dateStr)
  let y = 120
  text(ctx, `${d.maskedName} 회원님과 함께한`, 30, y, 15, 400, '#d4d4d4'); y += 48
  text(ctx, `${d.sessionNumber}회차 수업`, 30, y, 40, 900, '#ffffff'); y += 32
  if (d.summary) { text(ctx, d.summary, 30, y, 15, 500, LIME); y += 10 }
  y += 22
  const rows = d.rows.slice(0, 3)
  if (rows.length) {
    const rowH = 46, boxH = rows.length * rowH + 12
    roundRect(ctx, 30, y, 345, boxH, 18, BOX)
    rows.forEach((r, i) => {
      const ry = y + 6 + i * rowH
      const right = [r.best, r.sets ? `${r.sets}세트` : ''].filter(Boolean).join(' · ')
      ctx.font = font(15, 400)
      const rw = ctx.measureText(right).width / S
      let name = r.name
      ctx.font = font(16, 700)
      while (name.length > 1 && ctx.measureText(name).width / S > 345 - 36 - rw - 14) name = name.slice(0, -1)
      if (name !== r.name) name = name.slice(0, -1) + '…'
      text(ctx, name, 48, ry + 29, 16, 700, '#ffffff')
      text(ctx, right, 357, ry + 29, 15, 400, '#e5e5e5', 'right')
      if (i < rows.length - 1) { ctx.fillStyle = LINE; ctx.fillRect(48 * S, (ry + rowH) * S, 309 * S, S) }
    })
    y += boxH + 22
  }
  if (d.comment) {
    const lines = wrap(ctx, d.comment, 309, 16, 400).slice(0, 5)
    const boxH = 18 + 20 + 10 + lines.length * 25.6 + 10 + 20 + 14
    roundRect(ctx, 30, y, 345, boxH, 18, '#161a0c', '#3a4a12')
    text(ctx, '오늘의 코치 코멘트', 48, y + 32, 13, 700, LIME)
    lines.forEach((ln, i) => text(ctx, ln, 48, y + 64 + i * 25.6, 16, 400, '#f5f5f5'))
    if (d.coachName) text(ctx, `— ${d.coachName} 코치`, 48, y + 64 + lines.length * 25.6 + 12, 13, 400, '#a3a3a3')
  }
  logo(ctx, 30, 656)
  text(ctx, '오운', 74, 680, 18, 900, '#ffffff')
  text(ctx, 'ownapp.kr', 375, 679, 14, 700, LIME, 'right')
}

function drawMember(ctx, d) {
  header(ctx, '오운완 ✓', d.dateStr)
  text(ctx, '오늘 들어 올린 무게', 30, 120, 15, 400, '#d4d4d4')
  const numW = text(ctx, d.volume.num, 30, 204, 84, 900, LIME)
  text(ctx, d.volume.unit, 30 + numW + 6, 204, 30, 900, '#ffffff')
  text(ctx, d.sub, 30, 236, 15, 500, '#e5e5e5')
  let y = 262
  const stats = d.stats.slice(0, 4)
  stats.forEach((st, i) => {
    const x = 30 + (i % 2) * 177.5, sy = y + Math.floor(i / 2) * 94
    roundRect(ctx, x, sy, 167.5, 84, 16, BOX)
    text(ctx, st.label, x + 16, sy + 30, 12, 400, '#a3a3a3')
    text(ctx, st.value, x + 16, sy + 66, 26, 900, st.accent ? LIME : '#ffffff')
  })
  y += Math.ceil(stats.length / 2) * 94
  if (d.trend && d.trend.length >= 2) {
    roundRect(ctx, 30, y, 345, 110, 16, BOX)
    text(ctx, d.trendLabel, 46, y + 30, 12, 400, '#a3a3a3')
    const vs = d.trend, min = Math.min(...vs), max = Math.max(...vs), span = max - min || 1
    ctx.strokeStyle = LIME; ctx.lineWidth = 3 * S; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.beginPath()
    vs.forEach((v, i) => {
      const px = (50 + (i / (vs.length - 1)) * 305) * S, py = (y + 46 + ((max - v) / span) * 44) * S
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)
    })
    ctx.stroke()
  }
  logo(ctx, 30, 656)
  text(ctx, '#오운완', 74, 670, 14, 700, '#ffffff')
  text(ctx, '나도 시작 ownapp.kr', 74, 688, 12, 400, '#a3a3a3')
}

// kind: 'trainer' | 'member' → PNG Blob
export async function renderShareCard(kind, data) {
  try { await Promise.all([document.fonts.load(font(16, 400)), document.fonts.load(font(16, 900)), document.fonts.load(font(16, 700))]) } catch { /* 글꼴을 못 불러도 기본 글꼴로 그린다 */ }
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')
  if (kind === 'trainer') drawTrainer(ctx, data); else drawMember(ctx, data)
  return new Promise(res => canvas.toBlob(b => res(b), 'image/png'))
}

// 폰 공유 창(인스타 · 카톡 등). 공유 창이 없는 환경이면 'unsupported'
export async function shareImage(blob, fileName) {
  const file = new File([blob], fileName, { type: 'image/png' })
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared' }
    catch (e) { return e?.name === 'AbortError' ? 'cancelled' : 'error' }
  }
  return 'unsupported'
}

export function saveImage(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = fileName
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export function cardDateStr(iso) {
  const d = new Date(iso)
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}`
}
