// 회원 알림 설정 아래 창 — 위쪽 '알림' 버튼에서 연다
// prefs: { notify_log, notify_booking, notify_reminder, notify_attendance } | null(아직 안 켬)
import { useState } from 'react'
import { memberPushSupported, setMemberPushPref } from '../lib/push'

const INK = '#111827', SUB = '#4B5563', LIME = '#c8f135'
const IS_IOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent)

function Switch({ on, label, onChange }) {
  return (
    <button type="button" aria-pressed={on} aria-label={label} onClick={() => onChange(!on)}
      style={{ width: '48px', height: '28px', borderRadius: '14px', border: 'none', padding: 0, position: 'relative', flexShrink: 0, cursor: 'pointer',
        background: on ? '#65A30D' : '#D1D5DB', transition: 'background 0.2s' }}>
      <span style={{ position: 'absolute', top: '3px', left: on ? '23px' : '3px', width: '22px', height: '22px', borderRadius: '50%', background: '#ffffff', transition: 'left 0.2s' }} />
    </button>
  )
}

export default function MemberNotifySheet({ memberId, prefs, showBooking, onEnable, onPrefsChange, onClose, showToast }) {
  const [busy, setBusy] = useState(false)
  const supported = memberPushSupported()
  const denied = supported && Notification.permission === 'denied'

  async function toggle(key, value) {
    onPrefsChange({ ...prefs, [key]: value })
    try { await setMemberPushPref(memberId, key, value) }
    catch { onPrefsChange({ ...prefs, [key]: !value }); showToast('설정을 저장하지 못했어요. 다시 시도해 주세요') }
  }

  async function enable() {
    setBusy(true)
    await onEnable()
    setBusy(false)
  }

  const rows = [
    { key: 'notify_log', title: '새 수업일지', desc: '트레이너가 수업일지를 보내면 알려드려요' },
    ...(showBooking ? [{ key: 'notify_booking', title: '수업 신청 결과', desc: '신청한 수업이 확정되거나 거절되면 알려드려요' }] : []),
    { key: 'notify_reminder', title: '수업 전날 알림', desc: '내일 수업이 있으면 전날 저녁 8시에 알려드려요' },
    { key: 'notify_attendance', title: '출석 기록', desc: '출석 · 노쇼로 수업이 차감되면 알려드려요' },
  ]
  const note = { fontSize: '12px', lineHeight: 1.55, color: SUB, background: '#F7F8F4', borderRadius: '10px', padding: '10px 12px' }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(17,24,39,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label="알림 설정"
        style={{ width: '100%', maxWidth: '480px', background: '#ffffff', borderRadius: '22px 22px 0 0', color: INK,
          padding: '12px 18px calc(22px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <span style={{ alignSelf: 'center', width: '40px', height: '4px', borderRadius: '4px', background: '#D1D5DB' }} />
        <div style={{ fontSize: '18px', fontWeight: 700, marginTop: '6px' }}>알림 설정</div>

        {!supported ? (
          <div style={{ ...note, marginTop: '6px' }}>
            {IS_IOS ? '아이폰은 Safari 공유 → "홈 화면에 추가" 후 그 아이콘으로 열어야 알림을 켤 수 있어요.' : '이 브라우저는 알림을 지원하지 않아요.'}
          </div>
        ) : denied ? (
          <div style={{ ...note, marginTop: '6px' }}>알림이 차단돼 있어요. 휴대폰(브라우저) 설정에서 오운 알림을 허용해 주세요.</div>
        ) : !prefs ? (
          <>
            <div style={{ fontSize: '13px', color: SUB, marginBottom: '6px' }}>알림이 꺼져 있어요. 켜면 새 수업일지 · 수업 소식을 바로 알려드려요.</div>
            <button type="button" onClick={enable} disabled={busy}
              style={{ height: '48px', border: 'none', borderRadius: '12px', background: LIME, color: INK, fontFamily: 'inherit', fontSize: '15px', fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
              알림 켜기
            </button>
          </>
        ) : (
          <>
            <div style={{ fontSize: '13px', color: SUB, marginBottom: '6px' }}>받고 싶은 알림만 켜 두세요.</div>
            {rows.map((r, i) => (
              <div key={r.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', minHeight: '64px', borderBottom: i < rows.length - 1 ? '1px solid #EEF0EA' : 'none' }}>
                <div>
                  <div style={{ fontSize: '15px', fontWeight: 600 }}>{r.title}</div>
                  <div style={{ fontSize: '12.5px', color: SUB, marginTop: '2px' }}>{r.desc}</div>
                </div>
                <Switch on={!!prefs[r.key]} label={r.title + ' 알림'} onChange={v => toggle(r.key, v)} />
              </div>
            ))}
            <div style={{ ...note, marginTop: '8px' }}>휴대폰 설정에서 오운 알림을 끄면 여기 설정과 상관없이 알림이 오지 않아요.</div>
          </>
        )}
        <button type="button" onClick={onClose} style={{ height: '44px', border: 'none', background: 'none', color: SUB, fontSize: '14px', fontFamily: 'inherit', cursor: 'pointer', marginTop: '4px' }}>닫기</button>
      </div>
    </div>
  )
}
