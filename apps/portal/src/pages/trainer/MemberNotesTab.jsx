// 트레이너 앱 — 회원 상세 '메모' 탭 (109). 날짜별 메모(상담 · 부상/통증 · 목표 · 기타), 트레이너만 본다.
// 맨 위엔 회원이 회원 앱에서 직접 적는 '특이사항'(members.special_notes)을 고정으로 보여 준다 (칸은 그대로)
import { useEffect, useState } from 'react'
import { supabase } from '@trainer-log/shared/lib/supabase'

const CATS = {
  talk:   { label: '상담',        bg: '#F2F3EF', fg: '#374151' },
  injury: { label: '부상 · 통증', bg: '#FEE2E2', fg: '#991B1B' },
  goal:   { label: '목표',        bg: '#ECFCCB', fg: '#3F6212' },
  etc:    { label: '기타',        bg: '#F2F3EF', fg: '#374151' },
}
const md = s => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`

export default function MemberNotesTab({ member, trainer, showToast }) {
  const [notes, setNotes] = useState(null)
  const [cat, setCat] = useState('talk')
  const [body, setBody] = useState('')
  const [filter, setFilter] = useState('all')
  const [busy, setBusy] = useState(false)

  const load = () => supabase.from('member_notes').select('*').eq('member_id', member.id)
    .order('noted_on', { ascending: false }).order('created_at', { ascending: false })
    .then(({ data }) => setNotes(data || []))
  useEffect(() => { setFilter('all'); load() }, [member.id])  // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!body.trim()) { showToast('메모 내용을 입력해주세요'); return }
    setBusy(true)
    const { error } = await supabase.from('member_notes').insert({ member_id: member.id, trainer_id: trainer.id, category: cat, body: body.trim() })
    setBusy(false)
    if (error) { showToast('오류: ' + error.message); return }
    setBody(''); showToast('✓ 메모를 저장했어요'); load()
  }
  async function remove(n) {
    if (!window.confirm('이 메모를 삭제할까요?')) return
    const { error } = await supabase.from('member_notes').delete().eq('id', n.id)
    if (error) { showToast('오류: ' + error.message); return }
    load()
  }

  const chip = (on, h = 36) => ({ height: `${h}px`, padding: '0 12px', borderRadius: '999px', fontSize: h > 32 ? '13px' : '12px', fontWeight: on ? 700 : 600,
    cursor: 'pointer', fontFamily: 'inherit', border: on ? 'none' : '1px solid #E1E4D9', background: on ? '#111827' : '#fff', color: on ? '#fff' : '#374151' })
  const shown = (notes || []).filter(n => filter === 'all' || n.category === filter)
  const counts = Object.fromEntries(Object.keys(CATS).map(k => [k, (notes || []).filter(n => n.category === k).length]))

  return (
    <div>
      {member.special_notes && (
        <div style={{ background: '#FEF3C7', borderRadius: '16px', padding: '12px 14px', marginBottom: '12px' }}>
          <div style={{ fontSize: '12px', fontWeight: 800, color: '#92400E' }}>특이사항 · 회원이 직접 적은 내용</div>
          <div style={{ fontSize: '14px', color: '#111827', lineHeight: 1.5, marginTop: '4px', whiteSpace: 'pre-wrap' }}>{member.special_notes}</div>
        </div>
      )}

      <div style={{ background: '#fff', borderRadius: '20px', padding: '14px', marginBottom: '14px', boxShadow: '0 1px 2px rgba(17,24,39,0.04), 0 6px 20px rgba(17,24,39,0.04)' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
          {Object.entries(CATS).map(([k, v]) => <button key={k} type="button" style={chip(cat === k)} onClick={() => setCat(k)}>{v.label}</button>)}
        </div>
        <textarea rows={2} maxLength={1000} value={body} onChange={e => setBody(e.target.value)}
          placeholder="예: 왼쪽 무릎 통증 — 스쿼트 깊이 줄이기" style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginTop: '10px' }}>
          <span style={{ fontSize: '12px', color: '#4B5563' }}>오늘 날짜로 저장 · 회원에게는 안 보여요</span>
          <button type="button" disabled={busy} onClick={save}
            style={{ height: '40px', padding: '0 18px', borderRadius: '12px', border: 'none', background: '#c8f135', color: '#111827', fontSize: '14px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', opacity: busy ? 0.55 : 1 }}>
            {busy ? '저장 중…' : '메모 저장'}
          </button>
        </div>
      </div>

      {notes === null ? <div className="empty">불러오는 중...</div> : !notes.length ? (
        <div className="empty"><p>아직 메모가 없어요. 상담 내용 · 부상 이력 · 목표를 날짜별로 남겨 두세요.</p></div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
            <button type="button" style={chip(filter === 'all', 32)} onClick={() => setFilter('all')}>전체 {notes.length}</button>
            {Object.entries(CATS).filter(([k]) => counts[k]).map(([k, v]) => (
              <button key={k} type="button" style={chip(filter === k, 32)} onClick={() => setFilter(k)}>{v.label} {counts[k]}</button>
            ))}
          </div>
          {shown.map(n => (
            <div key={n.id} style={{ display: 'flex', gap: '12px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '44px', flexShrink: 0 }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#4B5563' }}>{md(n.noted_on)}</span>
                <span style={{ flex: 1, width: '2px', background: '#E1E4D9', marginTop: '6px' }} />
              </div>
              <div style={{ flex: 1, minWidth: 0, background: '#fff', borderRadius: '14px', padding: '12px 14px', border: '1px solid #EEF0EA', marginBottom: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, background: CATS[n.category].bg, color: CATS[n.category].fg }}>{CATS[n.category].label}</span>
                  <button type="button" onClick={() => remove(n)} style={{ background: 'none', border: 'none', color: '#B91C1C', fontSize: '12px', cursor: 'pointer', padding: '6px 2px', fontFamily: 'inherit' }}>삭제</button>
                </div>
                <div style={{ fontSize: '14px', lineHeight: 1.55, marginTop: '6px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{n.body}</div>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
