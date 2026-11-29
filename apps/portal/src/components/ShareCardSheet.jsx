// SNS 공유 카드 — 미리보기 + 고르기 + 공유/저장 아래 창 (트레이너 · 회원 공용)
// trainer: base = { dateStr, maskedName, sessionNumber, summary, rows, coachName, autoComment }
// member:  base = { dateStr, volume, sub, sessionsValue, streakValue, topValue, weightValue, trend, trendLabel }
import { useEffect, useState } from 'react'
import { renderShareCard, shareImage, saveImage } from '../lib/shareCard'
import { isNativeApp } from '../lib/nativeAuth'
import { useToast } from '@trainer-log/shared/components/common/Toast'
import { trackEvent } from '@trainer-log/shared/lib/analytics'

const INK = '#111827', SUB = '#4B5563', LIME = '#c8f135'

function buildData(kind, base, o) {
  if (kind === 'trainer') {
    const comment = o.commentMode === 'auto' ? base.autoComment : o.customText.trim()
    return { ...base, comment }
  }
  const stats = []
  if (o.showSessions) {
    stats.push({ label: '누적 수업', value: base.sessionsValue })
    if (base.streakValue) stats.push({ label: '연속 출석', value: base.streakValue })
  }
  if (o.showTop && base.topValue) stats.push({ label: base.topLabel, value: base.topValue })
  if (o.showWeight && base.weightValue) stats.push({ label: '시작 후 체중', value: base.weightValue, accent: true })
  return { ...base, stats, trend: o.showWeight ? base.trend : null }
}

export default function ShareCardSheet({ kind, base, fileName, onClose }) {
  const showToast = useToast()
  const [o, setO] = useState({ commentMode: 'auto', customText: '', showSessions: true, showTop: true, showWeight: false })
  const [blob, setBlob] = useState(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    const t = setTimeout(async () => {
      const b = await renderShareCard(kind, buildData(kind, base, o))
      if (!alive || !b) return
      setBlob(b)
      setUrl(prev => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(b) })
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [kind, base, o])

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  async function onShare() {
    if (!blob || busy) return
    setBusy(true)
    const r = await shareImage(blob, fileName)
    setBusy(false)
    if (r === 'shared') track('share')
    if (r === 'unsupported') showToast(isNativeApp() ? '이 기기에선 공유 창을 열 수 없어요' : '이 기기에선 공유 창을 열 수 없어요. 이미지로 저장해 주세요')
    else if (r === 'error') showToast('공유하지 못했어요. 다시 시도해 주세요')
  }

  // GA4: 이미 등록된 맞춤 측정기준(feature · cta)만 써서 보고서에 바로 보이게
  const track = cta => trackEvent('share', { feature: kind === 'trainer' ? 'trainer_card' : 'member_card', cta })

  const set = (k, v) => setO(prev => ({ ...prev, [k]: v }))
  const seg = (active) => ({
    flex: 1, height: '36px', borderRadius: '9px', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
    fontSize: '13px', fontWeight: 700, background: active ? '#ffffff' : 'transparent', color: active ? INK : SUB,
    boxShadow: active ? '0 1px 3px rgba(17,24,39,0.12)' : 'none',
  })
  const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: '44px', fontSize: '14px', color: INK, borderBottom: '1px solid #EEF0EA', gap: '10px' }
  const box = { width: '20px', height: '20px', accentColor: '#65A30D', flexShrink: 0 }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(17,24,39,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label={kind === 'trainer' ? '공유 이미지 만들기' : '오운완 공유'}
        style={{ width: '100%', maxWidth: '480px', maxHeight: '92vh', overflowY: 'auto', background: '#ffffff', borderRadius: '22px 22px 0 0',
          padding: '12px 18px calc(22px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '14px', color: INK }}>
        <span style={{ alignSelf: 'center', width: '40px', height: '4px', borderRadius: '4px', background: '#D1D5DB' }} />
        <div>
          <div style={{ fontSize: '18px', fontWeight: 700 }}>{kind === 'trainer' ? '공유 이미지 만들기' : '오운완 공유'}</div>
          <div style={{ fontSize: '13px', color: SUB, marginTop: '2px' }}>
            {kind === 'trainer' ? '회원 이름은 성만 보이고 나머지는 가려져요.' : '이미지에 넣을 기록을 고르세요. 체중 숫자는 나오지 않아요.'}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
          <div style={{ width: '120px', aspectRatio: '9 / 16', flexShrink: 0, borderRadius: '12px', background: '#111111', overflow: 'hidden' }}>
            {url && <img src={url} alt="공유 이미지 미리보기" style={{ width: '100%', height: '100%', display: 'block' }} />}
          </div>

          {kind === 'trainer' ? (
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '13px', fontWeight: 700 }}>오늘의 코치 코멘트</div>
              <div style={{ display: 'flex', gap: '4px', padding: '3px', borderRadius: '11px', background: '#F2F3EF' }}>
                <button type="button" onClick={() => set('commentMode', 'auto')} style={seg(o.commentMode === 'auto')}>일지 첫 문장</button>
                <button type="button" onClick={() => set('commentMode', 'custom')} style={seg(o.commentMode === 'custom')}>직접 쓰기</button>
              </div>
              {o.commentMode === 'auto' ? (
                <div style={{ fontSize: '13px', lineHeight: 1.55, color: base.autoComment ? INK : SUB, background: '#F7F8F4', borderRadius: '10px', padding: '9px' }}>
                  {base.autoComment || '일지에서 가져올 문장이 없어요. 직접 써 주세요.'}
                </div>
              ) : (
                <textarea value={o.customText} onChange={e => set('customText', e.target.value.slice(0, 90))} rows={4}
                  placeholder="회원에게 해 주고 싶은 한마디 (비우면 코멘트 없이 만들어요)" aria-label="코치 코멘트 직접 쓰기"
                  style={{ fontFamily: 'inherit', fontSize: '13px', lineHeight: 1.5, color: INK, border: '1px solid #D1D5DB', borderRadius: '10px', padding: '9px', resize: 'none', boxSizing: 'border-box', width: '100%' }} />
              )}
            </div>
          ) : (
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <label style={row}>누적 수업 · 연속 출석<input type="checkbox" checked={o.showSessions} onChange={e => set('showSessions', e.target.checked)} style={box} /></label>
              {base.topValue && <label style={row}>최고 중량<input type="checkbox" checked={o.showTop} onChange={e => set('showTop', e.target.checked)} style={box} /></label>}
              {base.weightValue && <label style={{ ...row, borderBottom: 'none' }}>감량 추이<input type="checkbox" checked={o.showWeight} onChange={e => set('showWeight', e.target.checked)} style={box} /></label>}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <button type="button" onClick={onShare} disabled={!blob || busy}
            style={{ height: '50px', border: 'none', borderRadius: '12px', background: LIME, color: INK, fontFamily: 'inherit', fontSize: '16px', fontWeight: 700, cursor: 'pointer', opacity: blob ? 1 : 0.6 }}>
            인스타 · 카톡으로 공유
          </button>
          {/* iOS 앱(WKWebView)은 파일 내려받기가 안 돼서 저장 버튼을 숨긴다 */}
          {!isNativeApp() && (
            <button type="button" onClick={() => { if (!blob) return; saveImage(blob, fileName); track('save') }} disabled={!blob}
              style={{ height: '46px', border: '1px solid #D1D5DB', borderRadius: '12px', background: '#ffffff', color: INK, fontFamily: 'inherit', fontSize: '15px', fontWeight: 500, cursor: 'pointer' }}>
              이미지로 저장
            </button>
          )}
          <button type="button" onClick={onClose} style={{ height: '40px', border: 'none', background: 'none', color: SUB, fontFamily: 'inherit', fontSize: '14px', cursor: 'pointer' }}>닫기</button>
        </div>
      </div>
    </div>
  )
}
