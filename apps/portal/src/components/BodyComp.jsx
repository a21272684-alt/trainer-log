// 체성분 (107) — 트레이너 회원 상세 · 회원 앱이 같이 쓰는 표시 조각: 항목 정의, 요약 타일, 변화 그래프
// 그래프는 의존성 없이 SVG 로 — 항목마다 자기 최소~최대 범위로 그려 단위가 달라도 한 칸에 겹쳐 본다

export const BODY_FIELDS = [
  { key: 'weight',       label: '체중',          unit: 'kg' },
  { key: 'muscle_kg',    label: '골격근량',      unit: 'kg' },
  { key: 'fat_pct',      label: '체지방률',      unit: '%', delta: '%p' },
  { key: 'bmr',          label: '기초대사량',    unit: 'kcal' },
  { key: 'visceral_fat', label: '내장지방 레벨', unit: '' },
]

const fmt = v => (Number.isInteger(+v) ? String(+v) : (+v).toFixed(1))
const shortDate = s => { const [, m, d] = s.split('-').map(Number); return `${m}/${d}` }

// 항목별 최근 값과 첫 측정 대비 변화 (값이 있는 기록만으로)
export function bodySummary(rows) {   // rows: 측정일 오름차순
  const out = {}
  for (const f of BODY_FIELDS) {
    const has = rows.filter(r => r[f.key] != null)
    if (!has.length) continue
    const last = +has[has.length - 1][f.key]
    const first = +has[0][f.key]
    out[f.key] = { value: last, diff: has.length > 1 ? +(last - first).toFixed(1) : null }
  }
  return out
}

export function BodyTiles({ rows, keys, tint }) {
  const sum = bodySummary(rows)
  const fields = BODY_FIELDS.filter(f => keys.includes(f.key) && sum[f.key])
  if (!fields.length) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${fields.length}, minmax(0,1fr))`, gap: '8px' }}>
      {fields.map(f => {
        const s = sum[f.key]
        return (
          <div key={f.key} style={{ background: tint ? '#F7F8F4' : 'transparent', borderRadius: '14px', padding: tint ? '12px 10px' : '2px 0', minWidth: 0 }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#4B5563' }}>{f.label}</div>
            <div style={{ fontSize: '19px', fontWeight: 900, letterSpacing: '-0.4px', marginTop: '2px' }}>
              {fmt(s.value)}<span style={{ fontSize: '12px', fontWeight: 600 }}>{f.unit}</span>
            </div>
            {s.diff != null && (
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#3f6212', marginTop: '2px' }}>
                {s.diff > 0 ? '+' : s.diff < 0 ? '−' : '±'}{fmt(Math.abs(s.diff))}{f.delta || f.unit}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// series: [{ key, color, dashed }]
export function BodyChart({ rows, series }) {
  const W = 320, H = 130, PX = 14, TOP = 12, BOT = 24
  const lines = series.map(s => {
    const pts = rows.map((r, i) => ({ i, v: r[s.key] })).filter(p => p.v != null)
    if (pts.length < 2) return null
    const vs = pts.map(p => +p.v)
    const min = Math.min(...vs), max = Math.max(...vs), span = max - min || 1
    const x = i => rows.length === 1 ? W / 2 : PX + (i * (W - PX * 2)) / (rows.length - 1)
    const y = v => TOP + (1 - (v - min) / span) * (H - TOP - BOT)
    return { ...s, pts: pts.map(p => [x(p.i), y(+p.v)]) }
  }).filter(Boolean)
  if (!lines.length) return <div style={{ fontSize: '12px', color: '#4B5563', padding: '12px 0' }}>측정이 2번 이상 쌓이면 변화 그래프가 보여요.</div>
  const ticks = rows.length <= 5 ? rows.map((r, i) => i) : [0, Math.round((rows.length - 1) / 2), rows.length - 1]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="체성분 변화 그래프" style={{ display: 'block' }}>
      {[TOP, (TOP + H - BOT) / 2, H - BOT].map(yy => <line key={yy} x1="0" x2={W} y1={yy} y2={yy} stroke="#EEF0EA" />)}
      {lines.map(l => (
        <g key={l.key}>
          <polyline points={l.pts.map(p => p.join(',')).join(' ')} fill="none" stroke={l.color} strokeWidth="3"
            strokeDasharray={l.dashed ? '6 5' : undefined} strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={l.pts[l.pts.length - 1][0]} cy={l.pts[l.pts.length - 1][1]} r="4.5" fill={l.color} />
        </g>
      ))}
      {ticks.map(i => {
        const xx = rows.length === 1 ? W / 2 : PX + (i * (W - PX * 2)) / (rows.length - 1)
        return <text key={i} x={xx} y={H - 6} fontSize="11" fill="#4B5563" textAnchor={i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle'}>{shortDate(rows[i].measured_on)}</text>
      })}
    </svg>
  )
}

export function BodyLegend({ series }) {
  return (
    <div style={{ display: 'flex', gap: '16px', fontSize: '12px', color: '#374151', flexWrap: 'wrap' }}>
      {series.map(s => (
        <span key={s.key} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '16px', height: 0, borderTop: `3px ${s.dashed ? 'dashed' : 'solid'} ${s.color}` }} />
          {BODY_FIELDS.find(f => f.key === s.key)?.label}
        </span>
      ))}
    </div>
  )
}

export const SERIES_MAIN = [{ key: 'muscle_kg', color: '#65A30D' }, { key: 'fat_pct', color: '#111827', dashed: true }]
export const SERIES_WEIGHT = [{ key: 'weight', color: '#111827' }]

export function bodyRowText(r) {
  return BODY_FIELDS.filter(f => r[f.key] != null)
    .map(f => f.key === 'weight' ? `${fmt(r.weight)}kg` : `${f.label} ${fmt(r[f.key])}${f.unit}`).join(' · ')
}
