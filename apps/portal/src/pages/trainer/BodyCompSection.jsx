// 트레이너 앱 — 회원 상세 '건강' 탭의 체성분 (107). 트레이너만 입력, 회원은 회원 앱에서 보기만.
// 인바디 결과지 사진은 다루지 않는다 (민감정보 — 숫자만)
import { useEffect, useState } from 'react'
import { supabase } from '@trainer-log/shared/lib/supabase'
import Modal from '@trainer-log/shared/components/common/Modal'
import { BODY_FIELDS, BodyTiles, BodyChart, BodyLegend, SERIES_MAIN, SERIES_WEIGHT, bodyRowText } from '../../components/BodyComp'

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const md = s => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`
const EMPTY = { measured_on: '', weight: '', muscle_kg: '', fat_pct: '', bmr: '', visceral_fat: '', memo: '' }

export default function BodyCompSection({ member, trainer, showToast }) {
  const [rows, setRows] = useState(null)   // 측정일 오름차순
  const [view, setView] = useState('main')
  const [form, setForm] = useState(null)   // null = 닫힘
  const [busy, setBusy] = useState(false)

  const load = () => supabase.from('body_compositions').select('*').eq('member_id', member.id)
    .order('measured_on', { ascending: true }).order('created_at', { ascending: true })
    .then(({ data }) => setRows(data || []))
  useEffect(() => { load() }, [member.id])  // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    const f = form
    const n = (k, int) => { const v = String(f[k]).trim(); if (!v) return null; const x = int ? parseInt(v, 10) : Math.round(parseFloat(v) * 10) / 10; return Number.isFinite(x) ? x : null }
    const payload = { member_id: member.id, trainer_id: trainer.id, measured_on: f.measured_on || today(),
      weight: n('weight'), muscle_kg: n('muscle_kg'), fat_pct: n('fat_pct'), bmr: n('bmr', true), visceral_fat: n('visceral_fat', true),
      memo: f.memo.trim() || null }
    if (BODY_FIELDS.every(x => payload[x.key] == null)) { showToast('항목을 하나 이상 입력해주세요'); return }
    setBusy(true)
    const { error } = await supabase.from('body_compositions').insert(payload)
    setBusy(false)
    if (error) { showToast(/check constraint/i.test(error.message) ? '값이 범위를 벗어났어요. 숫자를 확인해주세요' : '오류: ' + error.message); return }
    setForm(null); showToast('✓ 체성분을 기록했어요'); load()
  }
  async function remove(r) {
    if (!window.confirm(`${r.measured_on} 체성분 기록을 삭제할까요?`)) return
    const { error } = await supabase.from('body_compositions').delete().eq('id', r.id)
    if (error) { showToast('오류: ' + error.message); return }
    load()
  }

  if (!rows) return <div className="empty">불러오는 중...</div>
  const last = rows[rows.length - 1]
  const card = { background: '#fff', borderRadius: '20px', padding: '16px', marginBottom: '12px', boxShadow: '0 1px 2px rgba(17,24,39,0.04), 0 6px 20px rgba(17,24,39,0.04)' }
  const chip = on => ({ height: '32px', padding: '0 12px', borderRadius: '999px', fontSize: '12px', fontWeight: on ? 700 : 600, cursor: 'pointer', fontFamily: 'inherit',
    border: on ? 'none' : '1px solid #E1E4D9', background: on ? '#111827' : '#fff', color: on ? '#fff' : '#374151' })
  const series = view === 'main' ? SERIES_MAIN : SERIES_WEIGHT

  // 지난 측정 대비 (입력 중 미리보기)
  const preview = form && last ? BODY_FIELDS.filter(f => String(form[f.key]).trim() && last[f.key] != null).map(f => {
    const d = Math.round((parseFloat(form[f.key]) - +last[f.key]) * 10) / 10
    return Number.isFinite(d) ? `${f.label} ${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)}${f.delta || f.unit}` : null
  }).filter(Boolean) : []

  return (
    <div style={{ marginBottom: '18px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', margin: '4px 2px 10px' }}>
        <span style={{ fontSize: '16px', fontWeight: 800 }}>체성분</span>
        {last && <span style={{ fontSize: '12px', color: '#4B5563' }}>마지막 측정 {md(last.measured_on)}{rows.length > 1 ? ' · 첫 측정 대비' : ''}</span>}
      </div>

      {rows.length > 0 ? (
        <>
          <div style={card}>
            <BodyTiles rows={rows} keys={['weight', 'muscle_kg', 'fat_pct']} />
            {rows.some(r => r.bmr != null || r.visceral_fat != null) && (
              <div style={{ borderTop: '1px solid #EEF0EA', marginTop: '12px', paddingTop: '12px' }}>
                <BodyTiles rows={rows} keys={['bmr', 'visceral_fat']} />
              </div>
            )}
          </div>
          <div style={card}>
            <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
              <button type="button" style={chip(view === 'main')} onClick={() => setView('main')}>골격근량 · 체지방률</button>
              <button type="button" style={chip(view === 'weight')} onClick={() => setView('weight')}>체중</button>
            </div>
            <BodyChart rows={rows} series={series} />
            <div style={{ marginTop: '8px' }}><BodyLegend series={series} /></div>
          </div>
        </>
      ) : (
        <div style={{ ...card, fontSize: '13px', color: '#4B5563', lineHeight: 1.6 }}>
          아직 체성분 기록이 없어요. 인바디 등으로 잰 숫자를 기록하면 회원 앱에서도 변화를 볼 수 있어요.
        </div>
      )}

      <button type="button" onClick={() => setForm({ ...EMPTY, measured_on: today() })}
        style={{ width: '100%', height: '48px', borderRadius: '14px', border: 'none', background: '#c8f135', color: '#111827', fontSize: '15px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', marginBottom: '12px' }}>
        체성분 기록 추가
      </button>

      {rows.length > 0 && (
        <>
          <div style={{ fontSize: '13px', fontWeight: 800, color: '#374151', margin: '4px 2px 8px' }}>측정 기록</div>
          {[...rows].reverse().map(r => (
            <div key={r.id} style={{ background: '#fff', borderRadius: '14px', padding: '10px 12px', marginBottom: '6px', border: '1px solid #EEF0EA', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#4B5563', minWidth: '44px' }}>{md(r.measured_on)}</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: '13px', fontVariantNumeric: 'tabular-nums', lineHeight: 1.5 }}>
                {bodyRowText(r)}{r.memo && <span style={{ color: '#4B5563' }}> · {r.memo}</span>}
              </span>
              <button type="button" onClick={() => remove(r)}
                style={{ background: 'none', border: 'none', color: '#B91C1C', fontSize: '12px', cursor: 'pointer', padding: '8px 2px', fontFamily: 'inherit' }}>삭제</button>
            </div>
          ))}
        </>
      )}

      {form && (
        <Modal sheet open onClose={() => setForm(null)} title={`체성분 기록 — ${member.name}`} zIndex={2000}>
          <div className="form-group"><label>측정일</label>
            <input type="date" value={form.measured_on} onChange={e => setForm({ ...form, measured_on: e.target.value })} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: '8px' }}>
            {BODY_FIELDS.slice(0, 3).map(f => (
              <div key={f.key} className="form-group" style={{ minWidth: 0 }}><label>{f.label} ({f.unit})</label>
                <input type="number" inputMode="decimal" step="0.1" value={form[f.key]} onChange={e => setForm({ ...form, [f.key]: e.target.value })} />
              </div>
            ))}
          </div>
          <div className="two-col">
            <div className="form-group"><label>기초대사량 (kcal)</label>
              <input type="number" inputMode="numeric" value={form.bmr} onChange={e => setForm({ ...form, bmr: e.target.value })} />
            </div>
            <div className="form-group"><label>내장지방 레벨</label>
              <input type="number" inputMode="numeric" value={form.visceral_fat} onChange={e => setForm({ ...form, visceral_fat: e.target.value })} />
            </div>
          </div>
          <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '-4px', marginBottom: '10px' }}>아는 항목만 넣어도 돼요.</div>
          {preview.length > 0 && (
            <div style={{ background: '#F4F9E6', borderRadius: '14px', padding: '12px 14px', marginBottom: '12px' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, color: '#3f6212' }}>지난 측정({md(last.measured_on)})보다</div>
              <div style={{ fontSize: '13px', marginTop: '4px' }}>{preview.join(' · ')}</div>
            </div>
          )}
          <div className="form-group"><label>메모 (선택)</label>
            <input type="text" maxLength={200} value={form.memo} onChange={e => setForm({ ...form, memo: e.target.value })} placeholder="예: 인바디 · 오전 공복" />
          </div>
          <button type="button" disabled={busy} onClick={save}
            style={{ width: '100%', height: '52px', borderRadius: '14px', border: 'none', background: '#c8f135', color: '#111827', fontSize: '15px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', opacity: busy ? 0.55 : 1 }}>
            {busy ? '저장 중…' : '저장'}
          </button>
        </Modal>
      )}
    </div>
  )
}
