// 트레이너 앱 — 회원 탭 '재등록' 필터 화면.
// 곧 끝나는 회원(남은 수업 3회 이하)과 끝난 회원(0회 · 아직 재등록 전)을 모아 보여 주고,
// 트레이너가 직접 전화 · 문자하거나 재등록 결제를 연다. 자동 발송은 하지 않는다.
// DB 변경 없음 — 결제(payments) · 출석(attendance) · 일지(logs) 기록으로 계산한다.
import { useEffect, useState } from 'react'
import Icon from '../../components/Icon'
import { supabase } from '@trainer-log/shared/lib/supabase'
import { dDay, shortDate, SOON_DAYS } from '../../lib/passPeriod'
import { callablePhone } from '../../lib/phone'

const SOON_MAX = 3   // 남은 수업 이 횟수 이하면 '곧 끝나요'

const DAY = 24 * 60 * 60 * 1000
const won = n => (n || 0).toLocaleString() + '원'
const dateLabel = d => `${d.getMonth() + 1}월 ${d.getDate()}일`
// 출석 날짜('YYYY-MM-DD')는 그날 자정, 일지는 작성 시각
const toDate = v => (typeof v === 'string' && v.length === 10 ? new Date(v + 'T00:00:00') : new Date(v))

// 대상: 남은 수업 3회 이하, 또는 수강권 기간이 7일 이하로 남았거나 지난 회원
export function reRegisterTargets(members, periodEnds = {}) {
  return members.filter(m => {
    const byCount = (m.total_sessions || 0) > 0 && m.total_sessions - (m.done_sessions || 0) <= SOON_MAX
    const byPeriod = periodEnds[m.id] && dDay(periodEnds[m.id]) <= SOON_DAYS
    return byCount || byPeriod
  })
}

export default function ReRegisterList({ trainer, members, targets, onOpenPayment, periodEnds = {} }) {
  const [data, setData] = useState(null)   // { pays, attend, logs }

  const targetKey = targets.map(m => m.id).join(',')
  useEffect(() => {
    let alive = true
    const ids = targets.map(m => m.id)
    const yearAgo = new Date(Date.now() - 365 * DAY).toISOString().split('T')[0]
    Promise.all([
      supabase.from('payments').select('member_id,paid_at,amount')
        .eq('trainer_id', trainer.id).is('gym_product_id', null).limit(5000),
      ids.length ? supabase.from('attendance').select('member_id,attended_date,status')
        .in('member_id', ids).gte('attended_date', yearAgo)
        .order('attended_date', { ascending: false }).limit(2000) : { data: [] },
      ids.length ? supabase.from('logs').select('member_id,created_at')
        .in('member_id', ids).order('created_at', { ascending: false }).limit(1000) : { data: [] },
    ]).then(([p, a, l]) => {
      if (alive) setData({ pays: p.data || [], attend: a.data || [], logs: l.data || [] })
    }).catch(() => { if (alive) setData({ pays: [], attend: [], logs: [] }) })
    return () => { alive = false }
  }, [trainer.id, targetKey])  // eslint-disable-line react-hooks/exhaustive-deps

  // ── 요약: 이번 달 재등록 · 재등록률 ──────────────────────────
  const memberIds = new Set(members.map(m => m.id))
  const paysByMember = {}
  for (const p of data?.pays || []) {
    if (!memberIds.has(p.member_id)) continue
    ;(paysByMember[p.member_id] ||= []).push(p)
  }
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  let monthCount = 0, monthAmount = 0
  for (const list of Object.values(paysByMember)) {
    list.sort((a, b) => new Date(a.paid_at) - new Date(b.paid_at))
    const re = list.slice(1).filter(p => new Date(p.paid_at) >= monthStart)   // 첫 결제는 재등록 아님
    if (re.length) { monthCount++; monthAmount += re.reduce((s, p) => s + (p.amount || 0), 0) }
  }
  const paidMembers = Object.keys(paysByMember).length
  const rePaidMembers = Object.values(paysByMember).filter(l => l.length >= 2).length
  const rate = paidMembers ? Math.round((rePaidMembers / paidMembers) * 100) : null

  // ── 회원별 정보: 마지막 수업 · 몇 번째 등록 · 최근 출석 빈도 ──────
  const info = m => {
    const attended = (data?.attend || []).filter(a => a.member_id === m.id && !['noshow', 'cancelled', 'scheduled'].includes(a.status))
    const lastAttend = attended[0] ? toDate(attended[0].attended_date) : null
    const lastLog = (data?.logs || []).find(l => l.member_id === m.id)
    const lastLogDate = lastLog ? toDate(lastLog.created_at) : null
    const last = lastAttend && lastLogDate ? (lastAttend > lastLogDate ? lastAttend : lastLogDate) : (lastAttend || lastLogDate)
    const recent = attended.filter(a => now - toDate(a.attended_date) <= 28 * DAY).length
    const perWeek = Math.round((recent / 4) * 2) / 2
    const nth = (paysByMember[m.id] || []).length
    return { last, perWeek, nth }
  }

  const rows = targets.map(m => {
    const pEnd = periodEnds[m.id] || null
    return { m, remain: m.total_sessions - (m.done_sessions || 0), pEnd, pd: pEnd ? dDay(pEnd) : null, ...info(m) }
  })
  const isEnded = r => r.remain <= 0 || (r.pd != null && r.pd < 0)
  const soon = rows.filter(r => !isEnded(r)).sort((a, b) => a.remain - b.remain)
  const ended = rows.filter(isEnded).sort((a, b) => (b.last || 0) - (a.last || 0))

  const card = (r, isEnded) => {
    const { m, remain, last, perWeek, nth, pEnd, pd } = r
    const days = last ? Math.max(0, Math.floor((now - last) / DAY)) : null
    const badge = isEnded
      ? (remain > 0 && pd != null && pd < 0 ? '기간 만료' : days == null ? '끝남' : days === 0 ? '오늘 끝남' : `끝난 지 ${days}일`)
      : (remain <= SOON_MAX ? `${remain}회 남음` : pd === 0 ? '오늘 만료' : `D-${pd}`)
    const meta = [
      last ? `마지막 수업 ${dateLabel(last)}` : '수업 기록 없음',
      nth >= 2 ? `${nth}번째 등록` : '첫 등록',
      pEnd && (pd < 0 ? `${shortDate(pEnd)} 만료${remain > 0 ? ` · ${remain}회 남음` : ''}` : `${shortDate(pEnd)}까지`),
      !isEnded && (perWeek > 0 ? `주 ${perWeek}회 출석` : '최근 4주 출석 없음'),
    ].filter(Boolean).join(' · ')
    // 전화 · 문자는 '휴대폰 번호'(kakao_phone) — phone 칸은 회원 앱 로그인용 뒷자리 4자리라 걸면 안 된다
    const phone = callablePhone(m)
    const iconBtn = { height: '44px', borderRadius: '12px', border: '1px solid #E6E8E0', background: '#fff', color: '#374151',
      display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }
    return (
      <div key={m.id} style={{ background: '#fff', borderRadius: '20px', padding: '16px', marginBottom: '10px',
        boxShadow: '0 1px 2px rgba(17,24,39,0.04), 0 6px 20px rgba(17,24,39,0.04)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '50%', flexShrink: 0, background: '#F2F3EF', color: '#111827',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '16px' }}>{m.name[0]}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
              <span style={{ fontSize: '16px', fontWeight: 800, letterSpacing: '-0.3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</span>
              <span style={{ flexShrink: 0, padding: '2px 8px', borderRadius: '999px', fontSize: '12px', fontWeight: 700,
                background: isEnded ? '#FEE2E2' : '#FEF3C7', color: isEnded ? '#991B1B' : '#92400E' }}>{badge}</span>
            </div>
            <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '4px' }}>{meta}</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '44px 44px minmax(0,1fr)', gap: '8px' }}>
          {phone ? (
            <>
              <a href={`tel:${phone}`} aria-label={`${m.name} 회원에게 전화`} style={iconBtn}><Icon name="phone" size={18} /></a>
              <a href={`sms:${phone}`} aria-label={`${m.name} 회원에게 문자`} style={iconBtn}><Icon name="message" size={18} /></a>
            </>
          ) : (
            <span style={{ gridColumn: 'span 2', fontSize: '12px', color: '#6B7280', display: 'flex', alignItems: 'center' }}>전화번호 없음</span>
          )}
          <button onClick={() => onOpenPayment(m.id)}
            style={{ height: '44px', borderRadius: '12px', border: 'none', background: '#111827', color: '#fff', fontSize: '14px', fontWeight: 700,
              cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
            <Icon name="card" size={17} color="#C8F135" />재등록 결제
          </button>
        </div>
      </div>
    )
  }

  const section = (title, sub) => (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', padding: '8px 2px 10px' }}>
      <span style={{ fontSize: '15px', fontWeight: 800 }}>{title}</span>
      <span style={{ fontSize: '12px', color: '#4B5563', textAlign: 'right' }}>{sub}</span>
    </div>
  )

  return (
    <>
      <div style={{ background: '#fff', borderRadius: '20px', padding: '16px', marginBottom: '6px',
        boxShadow: '0 1px 2px rgba(17,24,39,0.04), 0 6px 20px rgba(17,24,39,0.04)',
        display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#4B5563' }}>이번 달 재등록</div>
          <div style={{ fontSize: '24px', fontWeight: 900, letterSpacing: '-0.5px', marginTop: '4px' }}>{data ? `${monthCount}명` : '…'}</div>
          <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '4px' }}>{data ? won(monthAmount) : ''}</div>
        </div>
        <div style={{ borderLeft: '1px solid #EEF0EA', paddingLeft: '14px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#4B5563' }}>재등록률</div>
          <div style={{ fontSize: '24px', fontWeight: 900, letterSpacing: '-0.5px', marginTop: '4px', color: '#4d7c0f' }}>{data ? (rate == null ? '-' : `${rate}%`) : '…'}</div>
          <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '4px' }}>{data ? (paidMembers ? `회원 ${paidMembers}명 중 ${rePaidMembers}명` : '결제 기록이 없어요') : ''}</div>
        </div>
      </div>

      {!targets.length && (
        <div className="empty"><p>곧 끝나거나 끝난 회원이 없어요</p></div>
      )}
      {soon.length > 0 && <>
        {section('곧 끝나요', `남은 수업 ${SOON_MAX}회 · 기간 ${SOON_DAYS}일 이하 · ${soon.length}명`)}
        {soon.map(r => card(r, false))}
      </>}
      {ended.length > 0 && <>
        {section('끝났어요', `수업 · 기간 끝남 · 아직 재등록 전 · ${ended.length}명`)}
        {ended.map(r => card(r, true))}
      </>}
      {targets.length > 0 && (
        <p style={{ margin: '4px 2px 0', fontSize: '12px', lineHeight: 1.6, color: '#4B5563' }}>
          전화 · 문자 버튼은 폰의 기본 전화 · 문자 앱을 열어요. 앱이 자동으로 보내지 않아요.
        </p>
      )}
    </>
  )
}
