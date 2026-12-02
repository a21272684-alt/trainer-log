// 수강권 이용 기간 계산 (105) — 날짜는 모두 'YYYY-MM-DD' 문자열(한국 시간 기준 그날)로 다룬다.

const pad = n => String(n).padStart(2, '0')
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const todayYmd = () => ymd(new Date())
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d) }
export const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000)   // b - a
export const shortDate = s => { const d = parseYmd(s); return `${d.getMonth() + 1}월 ${d.getDate()}일` }

// 상품의 기간 표시 — '3개월' · '45일' · '' (기간 없음)
export function periodLabel(prod) {
  if (prod?.period_months) return `${prod.period_months}개월`
  if (prod?.period_days) return `${prod.period_days}일`
  return ''
}

// 시작일 + 상품 기간 → 만료일 (3개월이면 12/2 → 3/1). 말일 넘침은 그달 말일로 맞춘다.
export function calcEnd(start, prod) {
  if (prod?.period_months) {
    const s = parseYmd(start)
    const target = new Date(s.getFullYear(), s.getMonth() + prod.period_months, 1)
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
    target.setDate(Math.min(s.getDate(), last))
    return addDays(ymd(target), -1)
  }
  if (prod?.period_days) return addDays(start, prod.period_days - 1)
  return null
}

// 트레이너 앱 결제 중 기간이 있는 유효한 것
const dated = pays => (pays || []).filter(p => p.start_date && p.end_date && !p.gym_product_id && (p.status || 'active') === 'active')

// 회원의 마지막 만료일 (기간 있는 결제가 없으면 null)
export function lastEnd(pays) {
  return dated(pays).reduce((max, p) => (!max || p.end_date > max ? p.end_date : max), null)
}

// 새 결제의 기본 시작일 — 남은 기간이 있으면 그 다음 날, 없으면 오늘
export function defaultStart(pays) {
  const end = lastEnd(pays)
  const today = todayYmd()
  return end && end >= today ? addDays(end, 1) : today
}

// 만료일까지 남은 날 (오늘 만료 = 0, 지났으면 음수)
export const dDay = end => daysBetween(todayYmd(), end)
export const SOON_DAYS = 7   // 이 날 이하로 남으면 '기간 곧 끝남'
