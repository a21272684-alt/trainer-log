// 트레이너 앱 — 회원 탭 '상담' 필터 (108). 등록 전 상담 · 체험한 사람을 회원과 따로 관리 (회원 수에 안 들어감).
// 연락할 사람(다음 연락일이 오늘이거나 지남)을 위로, '회원으로 등록'은 회원 추가 화면을 채워서 연다.
import { useEffect, useState } from 'react'
import { supabase } from '@trainer-log/shared/lib/supabase'
import Modal from '@trainer-log/shared/components/common/Modal'
import Icon from '../../components/Icon'

export const CONSULT_STATUS = {
  talk:       { label: '상담함', bg: '#F2F3EF', fg: '#374151' },
  trial:      { label: '체험함', bg: '#ECFCCB', fg: '#3F6212' },
  hold:       { label: '고민 중', bg: '#FEF3C7', fg: '#92400E' },
  lost:       { label: '안 함',  bg: '#FEE2E2', fg: '#991B1B' },
  registered: { label: '등록함', bg: '#111827', fg: '#fff' },
}
const SOURCES = ['인스타그램', '네이버', '지인 소개', '당근', '지나가다', '기타']
const PURPOSES = ['체형교정', '근비대', '다이어트', '체력향상', '재활', '스포츠퍼포먼스', '유지관리', '기타']
const pad = n => String(n).padStart(2, '0')
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const md = s => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`
const EMPTY = () => ({ id: null, name: '', phone: '', status: 'talk', source: '', purpose: '', consulted_on: ymd(new Date()), next_contact_on: '', memo: '' })

export default function ConsultList({ trainer, onRegister, showToast, onChanged }) {
  const [list, setList] = useState(null)
  const [form, setForm] = useState(null)
  const [stats, setStats] = useState(null)   // null = 목록, 'this' | 'last' | '3m' = 요약 화면
  const [busy, setBusy] = useState(false)

  const load = () => supabase.from('consultations').select('*').eq('trainer_id', trainer.id)
    .order('consulted_on', { ascending: false }).limit(1000)
    .then(({ data }) => setList(data || []))
  useEffect(() => { load() }, [trainer.id])  // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    const f = form
    if (!f.name.trim()) { showToast('이름을 입력해주세요'); return }
    const payload = { trainer_id: trainer.id, name: f.name.trim(), phone: f.phone.trim() || null, status: f.status,
      source: f.source || null, purpose: f.purpose || null, consulted_on: f.consulted_on || ymd(new Date()),
      next_contact_on: f.next_contact_on || null, memo: f.memo.trim() || null }
    setBusy(true)
    const { error } = f.id
      ? await supabase.from('consultations').update(payload).eq('id', f.id)
      : await supabase.from('consultations').insert(payload)
    setBusy(false)
    if (error) { showToast('오류: ' + error.message); return }
    setForm(null); showToast(f.id ? '✓ 상담 기록을 고쳤어요' : '✓ 상담을 기록했어요'); load(); onChanged?.()
  }
  async function remove() {
    if (!window.confirm(`${form.name} 상담 기록을 삭제할까요?`)) return
    const { error } = await supabase.from('consultations').delete().eq('id', form.id)
    if (error) { showToast('오류: ' + error.message); return }
    setForm(null); load(); onChanged?.()
  }

  if (!list) return <div className="empty">불러오는 중...</div>

  const today = ymd(new Date())
  const now = new Date()
  const monthStart = ymd(new Date(now.getFullYear(), now.getMonth(), 1))
  const open = list.filter(c => c.status !== 'registered' && c.status !== 'lost')
  const todo = open.filter(c => c.next_contact_on && c.next_contact_on <= today).sort((a, b) => a.next_contact_on.localeCompare(b.next_contact_on))
  const rest = list.filter(c => !todo.includes(c) && c.status !== 'registered')
  const inRange = (c, from, to) => c.consulted_on >= from && (!to || c.consulted_on < to)
  const thisMonth = list.filter(c => inRange(c, monthStart))
  const thisReg = thisMonth.filter(c => c.status === 'registered').length
  const rate = (n, d) => d ? Math.round((n / d) * 100) : 0

  const card = { background: '#fff', borderRadius: '20px', padding: '16px', marginBottom: '10px', boxShadow: '0 1px 2px rgba(17,24,39,0.04), 0 6px 20px rgba(17,24,39,0.04)' }
  const chip = (on, h = 36) => ({ height: `${h}px`, padding: '0 14px', borderRadius: '999px', fontSize: '13px', fontWeight: on ? 700 : 600, cursor: 'pointer', fontFamily: 'inherit',
    border: on ? 'none' : '1px solid #E1E4D9', background: on ? '#111827' : '#fff', color: on ? '#fff' : '#374151' })
  const badge = s => { const v = CONSULT_STATUS[s]; return <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, background: v.bg, color: v.fg, flexShrink: 0 }}>{v.label}</span> }
  const meta = c => [`${md(c.consulted_on)} ${c.status === 'trial' ? '체험' : '상담'}`, c.source, c.purpose,
    c.next_contact_on && c.status !== 'registered' && c.status !== 'lost'
      ? (c.next_contact_on === today ? '오늘 연락' : c.next_contact_on < today ? `${Math.round((new Date(today) - new Date(c.next_contact_on)) / 86400000)}일 지남` : `${md(c.next_contact_on)} 연락`)
      : null].filter(Boolean).join(' · ')
  const openEdit = c => setForm({ ...EMPTY(), ...c, phone: c.phone || '', source: c.source || '', purpose: c.purpose || '', next_contact_on: c.next_contact_on || '', memo: c.memo || '' })

  // ── 등록 전환 요약 화면 ──
  if (stats) {
    const ranges = {
      this: [monthStart, null],
      last: [ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), monthStart],
      '3m': [ymd(new Date(now.getFullYear(), now.getMonth() - 2, 1)), null],
    }
    const [from, to] = ranges[stats]
    const rows = list.filter(c => inRange(c, from, to))
    const reg = rows.filter(c => c.status === 'registered').length
    const bySrc = SOURCES.map(s => { const r = rows.filter(c => (c.source || '기타') === s); return { s, talk: r.length, reg: r.filter(c => c.status === 'registered').length } }).filter(x => x.talk)
    const max = Math.max(1, ...bySrc.map(x => x.talk))
    return (
      <div>
        <div className="record-header"><button className="back-btn" onClick={() => setStats(null)}>←</button><div style={{ fontSize: '15px', fontWeight: 700 }}>상담 → 등록</div></div>
        <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
          {[['this', '이번 달'], ['last', '지난달'], ['3m', '최근 3개월']].map(([k, l]) => <button key={k} type="button" style={chip(stats === k)} onClick={() => setStats(k)}>{l}</button>)}
        </div>
        <div style={{ ...card, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: '8px' }}>
          {[['상담', `${rows.length}명`], ['등록', `${reg}명`], ['등록률', `${rate(reg, rows.length)}%`]].map(([l, v], i) => (
            <div key={l} style={i ? { borderLeft: '1px solid #EEF0EA', paddingLeft: '10px' } : null}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#4B5563' }}>{l}</div>
              <div style={{ fontSize: '22px', fontWeight: 900, marginTop: '2px', color: i === 2 ? '#4d7c0f' : '#111827' }}>{v}</div>
            </div>
          ))}
        </div>
        <div style={card}>
          <div style={{ fontSize: '15px', fontWeight: 800, marginBottom: '12px' }}>어떻게 알고 왔나요</div>
          {!bySrc.length && <div style={{ fontSize: '13px', color: '#4B5563' }}>이 기간 상담 기록이 없어요.</div>}
          {bySrc.map(x => (
            <div key={x.s} style={{ marginBottom: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                <b>{x.s}</b><span style={{ color: '#4B5563' }}>상담 {x.talk} · 등록 {x.reg}</span>
              </div>
              <div style={{ height: '8px', borderRadius: '4px', background: '#EEF0EA', overflow: 'hidden', display: 'flex' }}>
                <div style={{ width: `${(x.reg / max) * 100}%`, background: '#84CC16' }} />
                <div style={{ width: `${((x.talk - x.reg) / max) * 100}%`, background: '#D9E7B8' }} />
              </div>
            </div>
          ))}
          {bySrc.length > 0 && (
            <div style={{ display: 'flex', gap: '16px', fontSize: '12px', color: '#374151' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><span style={{ width: '12px', height: '8px', borderRadius: '2px', background: '#84CC16' }} />등록</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><span style={{ width: '12px', height: '8px', borderRadius: '2px', background: '#D9E7B8' }} />상담만</span>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ── 목록 화면 ──
  const contactBtns = c => {
    const phone = (c.phone || '').replace(/[^0-9+]/g, '')
    const ib = { height: '44px', borderRadius: '12px', border: '1px solid #E6E8E0', background: '#fff', color: '#374151', display: 'flex', alignItems: 'center', justifyContent: 'center' }
    return phone ? <>
      <a href={`tel:${phone}`} aria-label={`${c.name}에게 전화`} style={ib}><Icon name="phone" size={18} /></a>
      <a href={`sms:${phone}`} aria-label={`${c.name}에게 문자`} style={ib}><Icon name="message" size={18} /></a>
    </> : <span style={{ gridColumn: 'span 2', fontSize: '12px', color: '#6B7280', display: 'flex', alignItems: 'center' }}>전화번호 없음</span>
  }
  return (
    <div>
      <button type="button" onClick={() => setForm(EMPTY())}
        style={{ width: '100%', height: '48px', borderRadius: '14px', border: 'none', background: '#c8f135', color: '#111827', fontSize: '15px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', marginBottom: '12px' }}>
        상담 추가
      </button>
      <div style={{ ...card, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '14px 16px' }}>
        <div>
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#4B5563' }}>이번 달 상담 → 등록</div>
          <div style={{ fontSize: '20px', fontWeight: 900, marginTop: '2px' }}>{thisMonth.length}명 → {thisReg}명 <span style={{ fontSize: '14px', color: '#4d7c0f' }}>{rate(thisReg, thisMonth.length)}%</span></div>
        </div>
        <button type="button" onClick={() => setStats('this')} style={{ background: 'none', border: 'none', fontSize: '13px', fontWeight: 700, color: '#374151', padding: '12px 0', cursor: 'pointer', fontFamily: 'inherit' }}>자세히</button>
      </div>

      {!list.length && <div className="empty"><p>아직 상담 기록이 없어요. 상담 · 체험한 사람을 기록해 두면 연락할 날을 챙겨 드려요.</p></div>}

      {todo.length > 0 && <>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', padding: '6px 2px 10px' }}>
          <span style={{ fontSize: '15px', fontWeight: 800 }}>연락할 사람</span>
          <span style={{ fontSize: '12px', color: '#4B5563' }}>다음 연락일이 오늘이거나 지남 · {todo.length}명</span>
        </div>
        {todo.map(c => (
          <div key={c.id} style={{ ...card, display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <button type="button" onClick={() => openEdit(c)} style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', background: 'none', border: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: '#111827' }}>
              <span style={{ width: '44px', height: '44px', borderRadius: '50%', background: '#F2F3EF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '16px', flexShrink: 0 }}>{c.name[0]}</span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}><b style={{ fontSize: '16px' }}>{c.name}</b>{badge(c.status)}</span>
                <span style={{ fontSize: '12px', color: '#4B5563' }}>{meta(c)}</span>
                {c.memo && <span style={{ fontSize: '13px', lineHeight: 1.5 }}>{c.memo}</span>}
              </span>
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: '44px 44px minmax(0,1fr)', gap: '8px' }}>
              {contactBtns(c)}
              <button type="button" onClick={() => onRegister(c)}
                style={{ height: '44px', borderRadius: '12px', border: 'none', background: '#111827', color: '#fff', fontSize: '14px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>회원으로 등록</button>
            </div>
          </div>
        ))}
      </>}

      {rest.length > 0 && <>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '6px 2px 10px' }}>
          <span style={{ fontSize: '15px', fontWeight: 800 }}>{todo.length ? '나머지 상담' : '상담'}</span>
          <span style={{ fontSize: '12px', color: '#4B5563' }}>{rest.length}명</span>
        </div>
        {rest.map(c => (
          <button key={c.id} type="button" onClick={() => openEdit(c)}
            style={{ width: '100%', background: '#fff', borderRadius: '14px', padding: '12px 14px', marginBottom: '8px', border: '1px solid #EEF0EA', display: 'flex', alignItems: 'center', gap: '12px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: '#111827' }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><b style={{ fontSize: '15px' }}>{c.name}</b>{badge(c.status)}</span>
              <span style={{ display: 'block', fontSize: '12px', color: '#4B5563', marginTop: '2px' }}>{meta(c)}{c.memo ? ` · ${c.memo}` : ''}</span>
            </span>
            <Icon name="chevronRight" size={18} />
          </button>
        ))}
      </>}
      {list.length > 0 && <p style={{ margin: '4px 2px 0', fontSize: '12px', lineHeight: 1.6, color: '#4B5563' }}>상담 회원은 회원 수에 들어가지 않아요. '회원으로 등록'을 누르면 이름 · 전화번호가 채워진 회원 추가 화면이 열려요.</p>}

      {form && (
        <Modal sheet open onClose={() => setForm(null)} title={form.id ? '상담 기록' : '상담 추가'} zIndex={2000}>
          <div className="two-col">
            <div className="form-group"><label>이름 *</label><input type="text" maxLength={50} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div className="form-group"><label>전화번호</label><input type="text" inputMode="tel" maxLength={20} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="010-0000-0000" /></div>
          </div>
          {[['상태', 'status', ['talk', 'trial', 'hold', 'lost'].map(k => [k, CONSULT_STATUS[k].label]), false],
            ['어떻게 알고 왔나요', 'source', SOURCES.map(s => [s, s]), true],
            ['운동 목적', 'purpose', PURPOSES.map(s => [s, s]), true]].map(([label, key, opts, toggle]) => (
            <div key={key} className="form-group">
              <label>{label}</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {opts.map(([v, l]) => (
                  <button key={v} type="button" style={chip(form[key] === v, 40)}
                    onClick={() => setForm({ ...form, [key]: toggle && form[key] === v ? '' : v })}>{l}</button>
                ))}
              </div>
            </div>
          ))}
          {form.status === 'registered' && <div style={{ fontSize: '12px', color: '#3f6212', marginBottom: '10px' }}>회원으로 등록된 상담이에요.</div>}
          <div className="two-col">
            <div className="form-group"><label>상담일</label><input type="date" value={form.consulted_on} onChange={e => setForm({ ...form, consulted_on: e.target.value })} /></div>
            <div className="form-group"><label>다음 연락일</label><input type="date" value={form.next_contact_on} onChange={e => setForm({ ...form, next_contact_on: e.target.value })} /></div>
          </div>
          <div className="form-group"><label>메모</label>
            <textarea rows={2} maxLength={500} value={form.memo} onChange={e => setForm({ ...form, memo: e.target.value })} placeholder="원하는 시간대, 가격 고민 등" style={{ resize: 'vertical' }} />
          </div>
          <button type="button" disabled={busy} onClick={save}
            style={{ width: '100%', height: '52px', borderRadius: '14px', border: 'none', background: '#c8f135', color: '#111827', fontSize: '15px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', opacity: busy ? 0.55 : 1 }}>
            {busy ? '저장 중…' : '저장'}
          </button>
          {form.id && (
            <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
              {form.status !== 'registered' && (
                <button type="button" onClick={() => { const c = form; setForm(null); onRegister(c) }}
                  style={{ flex: 1, height: '44px', borderRadius: '12px', border: 'none', background: '#111827', color: '#fff', fontSize: '14px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>회원으로 등록</button>
              )}
              <button type="button" onClick={remove}
                style={{ flex: 1, height: '44px', borderRadius: '12px', border: '1px solid #FECACA', background: '#fff', color: '#B91C1C', fontSize: '14px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>삭제</button>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
