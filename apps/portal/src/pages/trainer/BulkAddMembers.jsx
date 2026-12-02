// 트레이너 앱 — 회원 여러 명 한꺼번에 등록 (엑셀 · 구글 시트에서 복사해 붙여넣기)
// 한 줄 = 회원 한 명, 칸 순서: 이름 · 전화번호 · 총 횟수 · 사용한 횟수 · 회당 단가 · 메모 (탭 또는 쉼표로 구분)
// 전화번호 → kakao_phone(전체), phone(뒷 4자리, 회원 앱 로그인용) — 회원 추가 화면과 같은 규칙
// 무료 플랜 회원 수 제한이 있으면 남은 자리만큼만 등록한다 (서버 트리거도 같은 제한을 건다)
import { useState } from 'react'
import { supabase } from '@trainer-log/shared/lib/supabase'

const TEMPLATE = '이름\t전화번호\t총 횟수\t사용한 횟수\t회당 단가\t메모'
const num = v => { const n = parseInt(String(v || '').replace(/[^0-9]/g, ''), 10); return Number.isFinite(n) ? n : null }
const digitsOf = v => String(v || '').replace(/\D/g, '')
const formatPhone = d => d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`

function parse(text, members) {
  const existing = new Map(members.map(m => [digitsOf(m.kakao_phone), m.name]).filter(([d]) => d))
  const seen = new Map()
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    .filter(l => !/^이름[\t,]/.test(l))   // 양식 제목 줄은 건너뜀
    .map(line => {
      const c = (line.includes('\t') ? line.split('\t') : line.split(',')).map(s => s.trim())
      const name = c[0] || ''
      const d = digitsOf(c[1])
      const total = num(c[2]) ?? 0
      const done = num(c[3]) ?? 0
      const price = num(c[4]) ?? 0
      const memo = c.slice(5).join(' ').trim()
      let issue = ''
      if (!name) issue = '이름이 없어요'
      else if (!d) issue = '전화번호가 필요해요'
      else if (!/^01\d{8,9}$/.test(d)) issue = '전화번호 형식을 확인해 주세요'
      else if (existing.has(d)) issue = `이미 등록된 ${existing.get(d)} 회원과 같은 번호예요`
      else if (seen.has(d)) issue = `${seen.get(d)}와 같은 번호예요`
      else if (done > total) issue = '사용한 횟수가 총 횟수보다 많아요'
      if (d && !seen.has(d)) seen.set(d, name)
      return { name, d, total, done, price, memo, issue }
    })
}

export default function BulkAddMembers({ trainer, members, memberLimit, onBack, onDone, showToast }) {
  const [text, setText] = useState('')
  const [rows, setRows] = useState(null)   // null = 붙여넣기 단계
  const [busy, setBusy] = useState(false)

  const ok = (rows || []).filter(r => !r.issue)
  const bad = (rows || []).filter(r => r.issue)
  const room = Math.max(0, memberLimit - members.length)
  const toAdd = ok.slice(0, room)
  const overLimit = ok.length - toAdd.length

  async function copyTemplate() {
    try { await navigator.clipboard.writeText(TEMPLATE); showToast('양식을 복사했어요. 엑셀에 붙여넣어 쓰세요') }
    catch { setText(t => t || TEMPLATE + '\n'); showToast('복사가 안 돼서 입력칸에 양식을 넣었어요') }
  }

  async function submit() {
    if (busy || !toAdd.length) return
    setBusy(true)
    try {
      const { error } = await supabase.from('members').insert(toAdd.map(r => ({
        trainer_id: trainer.id, name: r.name,
        kakao_phone: formatPhone(r.d), phone: r.d.slice(-4),
        total_sessions: r.total, done_sessions: r.done, session_price: r.price,
        memo: r.memo || null,
      })))
      if (error) throw error
      onDone(toAdd.length)
    } catch (e) {
      showToast(e?.hint === 'member_limit' ? e.message : '오류: ' + e.message)
    } finally {
      setBusy(false)
    }
  }

  const header = (title, back) => (
    <div className="record-header"><button className="back-btn" onClick={back}>←</button><div style={{ fontSize: '15px', fontWeight: 700 }}>{title}</div></div>
  )
  const card = { background: '#fff', borderRadius: '20px', padding: '16px', boxShadow: '0 1px 2px rgba(17,24,39,0.04), 0 6px 20px rgba(17,24,39,0.04)' }
  const primaryBtn = on => ({ width: '100%', height: '52px', borderRadius: '14px', border: 'none', background: '#c8f135', color: '#111827',
    fontSize: '15px', fontWeight: 800, cursor: on ? 'pointer' : 'not-allowed', opacity: on ? 1 : 0.5, fontFamily: 'inherit' })

  if (!rows) {
    const lineCount = text.split(/\r?\n/).filter(l => l.trim()).length
    return (
      <div className="page-t">
        {header('여러 명 한꺼번에 등록', onBack)}
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
          <b style={{ fontSize: '15px' }}>엑셀 · 구글 시트에서 복사해 붙여넣으세요</b>
          <span style={{ fontSize: '13px', lineHeight: 1.6, color: '#4B5563' }}>한 줄에 회원 한 명. 칸 순서는 아래와 같아요. 이름 · 전화번호만 있어도 돼요.</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {['이름', '전화번호'].map(t => <span key={t} style={{ padding: '4px 10px', borderRadius: '999px', background: '#111827', color: '#fff', fontSize: '12px', fontWeight: 700 }}>{t}</span>)}
            {['총 횟수', '사용한 횟수', '회당 단가', '메모'].map(t => <span key={t} style={{ padding: '4px 10px', borderRadius: '999px', background: '#F2F3EF', color: '#374151', fontSize: '12px', fontWeight: 600 }}>{t}</span>)}
          </div>
          <button type="button" onClick={copyTemplate}
            style={{ height: '44px', borderRadius: '12px', border: '1px solid #E1E4D9', background: '#fff', color: '#374151', fontSize: '14px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
            양식 복사 (엑셀에 붙여넣어 쓰기)
          </button>
        </div>
        <div className="form-group">
          <label>회원 목록</label>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={12} spellCheck={false}
            placeholder={'김민지\t010-1234-5678\t30\t12\t50000\n박준서\t010-2345-6789\t20\t3'}
            style={{ resize: 'vertical', lineHeight: 1.7, fontVariantNumeric: 'tabular-nums' }} />
          <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '6px' }}>{lineCount}줄 · 쉼표(,)로 나눈 것도 돼요</div>
        </div>
        <button type="button" disabled={!lineCount} onClick={() => setRows(parse(text, members))} style={primaryBtn(!!lineCount)}>확인하기</button>
      </div>
    )
  }

  return (
    <div className="page-t">
      {header('등록할 회원 확인', () => setRows(null))}
      <div style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: '12px', marginBottom: '12px' }}>
        <div>
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#4B5563' }}>등록할 수 있어요</div>
          <div style={{ fontSize: '24px', fontWeight: 900, color: '#4d7c0f', marginTop: '2px' }}>{toAdd.length}명</div>
        </div>
        <div style={{ borderLeft: '1px solid #EEF0EA', paddingLeft: '14px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#4B5563' }}>확인 필요 · 빼고 등록</div>
          <div style={{ fontSize: '24px', fontWeight: 900, color: '#B91C1C', marginTop: '2px' }}>{bad.length + overLimit}명</div>
        </div>
      </div>
      {overLimit > 0 && (
        <div style={{ background: '#FEF3C7', color: '#92400E', borderRadius: '14px', padding: '12px 14px', fontSize: '13px', lineHeight: 1.55, marginBottom: '12px' }}>
          지금 플랜은 회원을 {memberLimit}명까지 등록할 수 있어요. 남은 {room}명만 등록하고, 아래 {overLimit}명은 빼요.
        </div>
      )}
      {rows.map((r, i) => {
        const skipped = !r.issue && !toAdd.includes(r)
        const issue = r.issue || (skipped ? '회원 수 제한으로 이번엔 빼요' : '')
        const sub = [r.d ? formatPhone(r.d) : '전화번호 없음',
          r.total ? `남은 ${Math.max(0, r.total - r.done)} / ${r.total}회` : '횟수 나중에 입력',
          r.price ? `회당 ${r.price.toLocaleString()}원` : '', r.memo].filter(Boolean).join(' · ')
        return (
          <div key={i} style={{ background: '#fff', borderRadius: '14px', padding: '12px 14px', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '12px',
            border: `1px solid ${issue ? '#FECACA' : '#EEF0EA'}` }}>
            <span aria-hidden="true" style={{ width: '28px', height: '28px', borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '14px', fontWeight: 900, background: issue ? '#FEE2E2' : '#ECFCCB', color: issue ? '#B91C1C' : '#3F6212' }}>{issue ? '!' : '✓'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '15px', fontWeight: 800 }}>{r.name || '(이름 없음)'}</div>
              <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '2px' }}>{sub}</div>
              {issue && <div style={{ fontSize: '12px', fontWeight: 700, color: '#B91C1C', marginTop: '2px' }}>{issue}</div>}
            </div>
          </div>
        )
      })}
      <div style={{ fontSize: '12px', color: '#4B5563', lineHeight: 1.5, margin: '12px 2px' }}>
        확인 필요한 줄은 앞 화면에서 고치거나, 빼고 등록할 수 있어요. 이메일 · 생년월일 같은 나머지 정보는 회원별 수정에서 넣어요.
      </div>
      <button type="button" disabled={!toAdd.length || busy} onClick={submit} style={primaryBtn(!!toAdd.length && !busy)}>
        {busy ? '등록 중…' : `${toAdd.length}명 등록하기`}
      </button>
    </div>
  )
}
