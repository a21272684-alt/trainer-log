// 생일 — 회원 생년월일(members.birthdate 'YYYY-MM-DD')로 다음 생일까지 남은 날 계산
export const BIRTHDAY_SOON_DAYS = 7

// 오늘 = 0, 내일 = 1 … (생년월일 없으면 null). 2월 29일생은 평년엔 2월 28일로 본다
export function daysToBirthday(birthdate, now = new Date()) {
  if (!birthdate || !/^\d{4}-\d{2}-\d{2}/.test(birthdate)) return null
  const m = Number(birthdate.slice(5, 7)) - 1, d = Number(birthdate.slice(8, 10))
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const at = y => { const last = new Date(y, m + 1, 0).getDate(); return new Date(y, m, Math.min(d, last)) }
  let next = at(today.getFullYear())
  if (next < today) next = at(today.getFullYear() + 1)
  return Math.round((next - today) / 86400000)
}

export function birthdayLabel(days) {
  if (days == null || days > BIRTHDAY_SOON_DAYS) return ''
  return days === 0 ? '오늘 생일' : `생일 D-${days}`
}

export function birthLabel(birthdate) {
  if (!birthdate) return ''
  return `${birthdate.slice(0, 4)}년 ${Number(birthdate.slice(5, 7))}월 ${Number(birthdate.slice(8, 10))}일생`
}
