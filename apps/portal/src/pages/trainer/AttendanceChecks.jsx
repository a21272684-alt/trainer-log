// 회원 확인 요청 — 회원이 출결 내역에서 '수업을 받지 않았어요'를 누르면 회원 화면 맨 위에 뜬다 (111)
// 출석 취소(차감분 복원) / 수업했어요(유지) 로 답하면 회원에게 결과 알림이 간다.
import { useState, useEffect } from 'react'
import { supabase } from '@trainer-log/shared/lib/supabase'

const md = ds => { const [, m, d] = ds.split('-').map(Number); return `${m}월 ${d}일` }
const ago = iso => {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return '방금'
  if (min < 60) return `${min}분 전`
  if (min < 1440) return `${Math.floor(min / 60)}시간 전`
  return `${Math.floor(min / 1440)}일 전`
}

export default function AttendanceChecks({ trainerId, members, refreshKey, onResolved, showToast }) {
  const [checks, setChecks] = useState([])
  const [busy, setBusy] = useState('')

  async function load() {
    const { data, error } = await supabase.from('attendance_checks')
      .select('id, member_id, attended_date, note, created_at')
      .eq('trainer_id', trainerId).eq('status', 'open').order('created_at', { ascending: true })
    if (!error) setChecks(data || [])
  }
  useEffect(() => { if (trainerId) load() /* eslint-disable-next-line */ }, [trainerId, refreshKey])

  async function resolve(c, action) {
    if (busy) return
    setBusy(c.id)
    try {
      const { error } = await supabase.rpc('trainer_resolve_attendance_check', { p_check_id: c.id, p_action: action })
      if (error) throw error
      setChecks(prev => prev.filter(x => x.id !== c.id))
      showToast(action === 'restore' ? '출석을 취소했어요 · 수업 1회 복원' : '출석을 유지했어요')
      onResolved?.()
    } catch (e) { showToast('처리 실패: ' + e.message) }
    finally { setBusy('') }
  }

  if (!checks.length) return null
  return (
    <div style={{background:'#FFFBEB',border:'1px solid #FCD34D',borderRadius:'16px',padding:'14px',marginBottom:'14px',display:'flex',flexDirection:'column',gap:'10px'}}>
      <div style={{display:'flex',alignItems:'center',gap:'8px'}}>
        <span style={{fontSize:'12px',fontWeight:800,color:'#92400E',background:'#FEF3C7',borderRadius:'6px',padding:'2px 8px'}}>확인 요청 {checks.length}</span>
        <span style={{fontSize:'13px',color:'#92400E'}}>회원이 출석 기록을 확인해 달래요</span>
      </div>
      {checks.map(c => (
        <div key={c.id} style={{background:'#fff',borderRadius:'12px',padding:'12px',display:'flex',flexDirection:'column',gap:'6px'}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',gap:'8px'}}>
            <span style={{fontSize:'15px',fontWeight:800}}>{members.find(m => m.id === c.member_id)?.name || '회원'} · {md(c.attended_date)} 출석</span>
            <span style={{fontSize:'12px',color:'var(--text-muted)',flexShrink:0}}>{ago(c.created_at)}</span>
          </div>
          {c.note && <span style={{fontSize:'13px',color:'#374151',lineHeight:1.5}}>"{c.note}"</span>}
          <div style={{display:'flex',gap:'6px',marginTop:'4px'}}>
            <button type="button" disabled={!!busy} onClick={() => resolve(c, 'restore')}
              style={{flex:1,height:'44px',borderRadius:'10px',border:'none',background:'#111827',color:'#fff',fontSize:'13px',fontWeight:700,fontFamily:'inherit',cursor:'pointer',opacity: busy && busy !== c.id ? 0.5 : 1}}>
              출석 취소 (1회 복원)
            </button>
            <button type="button" disabled={!!busy} onClick={() => resolve(c, 'keep')}
              style={{flex:1,height:'44px',borderRadius:'10px',border:'1px solid #E6E8E0',background:'#fff',color:'#374151',fontSize:'13px',fontWeight:700,fontFamily:'inherit',cursor:'pointer',opacity: busy && busy !== c.id ? 0.5 : 1}}>
              수업했어요 (유지)
            </button>
          </div>
        </div>
      ))}
      <span style={{fontSize:'12px',color:'#92400E',lineHeight:1.5}}>'수업했어요'를 누르면 회원에게 출석을 유지했다고 알려요. 요청과 답은 모두 기록으로 남아요.</span>
    </div>
  )
}
