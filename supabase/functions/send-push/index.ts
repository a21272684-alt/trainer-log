import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
// @ts-ignore
import * as webpushModule from 'npm:web-push@3.6.7'
// 재배포 때 기본 내보내기(default)가 없어 부팅 실패했던 적 있음 → 둘 다 받는다
// deno-lint-ignore no-explicit-any
const webpush = (webpushModule as any).default ?? webpushModule

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
// 2026-08: 레거시 service_role 키 비활성화 → 새 secret 키(SB_SECRET_KEY) 우선 사용, 없으면 기존값 폴백
// 시크릿 붙여넣기 때 섞인 공백 · 줄바꿈 제거 (운영 배포본과 동일)
const SERVICE_ROLE_KEY = (Deno.env.get('SB_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim()
const VAPID_PUBLIC_KEY = (Deno.env.get('VAPID_PUBLIC_KEY') ?? '').replace(/\s/g, '')
const VAPID_PRIVATE_KEY = (Deno.env.get('VAPID_PRIVATE_KEY') ?? '').replace(/\s/g, '')
const VAPID_SUBJECT = (Deno.env.get('VAPID_SUBJECT') ?? '').trim()

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)

Deno.serve(async () => {
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

  // 발송 대상: scheduled_at <= now, sent = false
  const { data: notifications } = await supabase
    .from('scheduled_notifications')
    .select('*, push_subscriptions!inner(endpoint, p256dh, auth)')
    .eq('sent', false)
    .lte('scheduled_at', new Date().toISOString())

  let sent = 0
  for (const notif of notifications ?? []) {
    const sub = notif.push_subscriptions
    if (!sub) continue
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({ title: notif.title, body: notif.body, tag: notif.block_id })
      )
      await supabase.from('scheduled_notifications').update({ sent: true }).eq('id', notif.id)
      sent++
    } catch (err) {
      console.error('push failed', notif.id, err)
    }
  }

  // 회원 알림 (104) — 새 수업일지 · 수업 신청 결과 · 수업 전날
  const { data: memberNotifs } = await supabase
    .from('member_notifications')
    .select('*, member_push_subscriptions!inner(endpoint, p256dh, auth)')
    .eq('sent', false)
    .lte('scheduled_at', new Date().toISOString())

  let memberSent = 0
  for (const notif of memberNotifs ?? []) {
    const sub = notif.member_push_subscriptions
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({ title: notif.title, body: notif.body, tag: notif.dedupe_key, data: { url: notif.url } })
      )
      await supabase.from('member_notifications').update({ sent: true }).eq('id', notif.id)
      memberSent++
    } catch (err) {
      // 구독이 만료됐으면(앱 삭제 · 권한 해제) 구독을 지운다 → 대기 알림도 같이 지워짐
      // deno-lint-ignore no-explicit-any
      const code = (err as any)?.statusCode
      if (code === 404 || code === 410) {
        await supabase.from('member_push_subscriptions').delete().eq('member_id', notif.member_id)
      } else {
        console.error('member push failed', notif.id, err)
      }
    }
  }

  return new Response(JSON.stringify({ sent, memberSent }), { headers: { 'Content-Type': 'application/json' } })
})
