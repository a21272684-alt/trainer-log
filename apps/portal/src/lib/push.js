import { supabase } from '@trainer-log/shared/lib/supabase'

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = atob(base64)
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)))
}

export async function subscribeToPush(trainerId) {
  const reg = await navigator.serviceWorker.ready
  const existing = await reg.pushManager.getSubscription()
  const sub = existing || await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(import.meta.env.VITE_VAPID_PUBLIC_KEY)
  })
  const json = sub.toJSON()
  await supabase.from('push_subscriptions').upsert({
    trainer_id: trainerId,
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth
  }, { onConflict: 'trainer_id' })
  return sub
}

// ── 회원 알림 (104) ──────────────────────────────────────────
// 이 기기에서 웹 푸시를 받을 수 있는지 (iOS 앱 WKWebView · 홈 화면에 안 넣은 아이폰 Safari 는 불가)
export const memberPushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

// 권한 요청 → 구독 저장. 거절하면 false
export async function subscribeMemberPush(memberId) {
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return false
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(import.meta.env.VITE_VAPID_PUBLIC_KEY)
  })
  const json = sub.toJSON()
  const { error } = await supabase.from('member_push_subscriptions').upsert({
    member_id: memberId,
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    updated_at: new Date().toISOString()
  }, { onConflict: 'member_id' })
  if (error) throw error
  return true
}

// 저장된 구독 + 종류별 설정 (없으면 null)
export async function getMemberPush(memberId) {
  const { data } = await supabase.from('member_push_subscriptions')
    .select('notify_log, notify_booking, notify_reminder, notify_attendance')
    .eq('member_id', memberId).maybeSingle()
  return data || null
}

export async function setMemberPushPref(memberId, key, value) {
  const { error } = await supabase.from('member_push_subscriptions')
    .update({ [key]: value, updated_at: new Date().toISOString() })
    .eq('member_id', memberId)
  if (error) throw error
}

export async function scheduleNotification(trainerId, block, memberName, notifMinutes) {
  // B-001: block / block.start / block.date 가 undefined 면 .split / new Date 가
  // TypeError 던져 앱 크래시 가능 → 앞단 가드 추가.
  if (!block?.start || !block?.date) {
    console.warn('[scheduleNotification] block 정보 누락 — skip', block)
    return
  }
  const [h, m] = block.start.split(':').map(Number)
  const scheduledAt = new Date(block.date)
  scheduledAt.setHours(h, m - notifMinutes, 0, 0)
  if (scheduledAt <= new Date()) return
  await supabase.from('scheduled_notifications').upsert({
    trainer_id: trainerId,
    block_id: block.id,
    scheduled_at: scheduledAt.toISOString(),
    title: '🏋️ 오운',
    body: `${notifMinutes}분 후 ${memberName}님과 수업이 있어요`
  }, { onConflict: 'trainer_id,block_id' })
}

export async function deleteScheduledNotification(trainerId, blockId) {
  await supabase.from('scheduled_notifications')
    .delete()
    .eq('trainer_id', trainerId)
    .eq('block_id', blockId)
}
