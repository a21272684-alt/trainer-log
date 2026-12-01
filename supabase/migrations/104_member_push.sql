-- 104_member_push.sql
-- 회원 푸시 알림 (2026-11-30)
--
-- 알림 3종류 — 회원이 종류별로 끄고 켠다
--   1) 새 수업일지       : logs INSERT 시
--   2) 수업 신청 결과     : schedule_requests 가 pending → approved / declined 로 바뀔 때
--   3) 수업 전날 알림     : 매일 20:00(KST) 내일 시간표 수업을 찾아 보낸다
--
-- 발송은 기존 send-push 엣지 함수(매분 cron)가 member_notifications 도 같이 처리한다.
-- 트레이너 알림(push_subscriptions · scheduled_notifications)은 그대로 둔다.

-- ─────────────────────────────────────────────
-- 1. 회원 구독 + 알림 종류별 설정 (회원당 1행)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS member_push_subscriptions (
  member_id       uuid PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  endpoint        text NOT NULL,
  p256dh          text NOT NULL,
  auth            text NOT NULL,
  notify_log      boolean NOT NULL DEFAULT true,
  notify_booking  boolean NOT NULL DEFAULT true,
  notify_reminder boolean NOT NULL DEFAULT true,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE member_push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mps_owner_all" ON member_push_subscriptions;
CREATE POLICY "mps_owner_all" ON member_push_subscriptions
  FOR ALL TO authenticated
  USING      (member_id IN (SELECT id FROM members WHERE auth_id = auth.uid()))
  WITH CHECK (member_id IN (SELECT id FROM members WHERE auth_id = auth.uid()));

-- ─────────────────────────────────────────────
-- 2. 발송 대기열 (서버 전용 — 정책 없음 = 클라이언트 접근 불가)
--    구독을 지우면 대기 알림도 같이 지워지게 구독 행을 참조한다
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS member_notifications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id    uuid NOT NULL REFERENCES member_push_subscriptions(member_id) ON DELETE CASCADE,
  dedupe_key   text NOT NULL UNIQUE,
  scheduled_at timestamptz NOT NULL DEFAULT now(),
  title        text NOT NULL,
  body         text NOT NULL,
  url          text NOT NULL DEFAULT '/member',
  sent         boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_member_notif_pending ON member_notifications (scheduled_at) WHERE sent = false;

ALTER TABLE member_notifications ENABLE ROW LEVEL SECURITY;

-- ─────────────────────────────────────────────
-- 3. 헬퍼
-- ─────────────────────────────────────────────
-- '12월 3일 (수) 오후 7:00'
CREATE OR REPLACE FUNCTION _kr_when(p_date date, p_time text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT extract(month FROM p_date)::int || '월 ' || extract(day FROM p_date)::int || '일 ('
      || (ARRAY['월','화','수','목','금','토','일'])[extract(isodow FROM p_date)::int] || ') '
      || CASE WHEN split_part(p_time, ':', 1)::int < 12 THEN '오전 ' ELSE '오후 ' END
      || CASE WHEN split_part(p_time, ':', 1)::int % 12 = 0 THEN 12 ELSE split_part(p_time, ':', 1)::int % 12 END
      || ':' || split_part(p_time, ':', 2)
$$;

-- 구독이 있고 그 종류를 켜 둔 회원에게만 대기열에 넣는다 (같은 key 는 한 번만)
CREATE OR REPLACE FUNCTION _member_notify(
  p_member uuid, p_kind text, p_key text, p_title text, p_body text, p_url text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO member_notifications (member_id, dedupe_key, title, body, url)
  SELECT s.member_id, p_key, p_title, p_body, p_url
    FROM member_push_subscriptions s
   WHERE s.member_id = p_member
     AND CASE p_kind
           WHEN 'log'      THEN s.notify_log
           WHEN 'booking'  THEN s.notify_booking
           WHEN 'reminder' THEN s.notify_reminder
           ELSE false
         END
  ON CONFLICT (dedupe_key) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION _member_notify(uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- ─────────────────────────────────────────────
-- 4. 새 수업일지
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION _trg_member_notify_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_trainer text;
BEGIN
  IF NEW.member_id IS NULL THEN RETURN NEW; END IF;
  SELECT name INTO v_trainer FROM trainers WHERE id = NEW.trainer_id;
  PERFORM _member_notify(
    NEW.member_id, 'log', 'log_' || NEW.id::text,
    '📝 새 수업일지가 도착했어요',
    COALESCE(v_trainer, '담당') || ' 트레이너가 '
      || CASE WHEN NEW.session_number IS NOT NULL THEN NEW.session_number || '회차 ' ELSE '' END
      || '수업일지를 보냈어요. 오늘도 수고 많았어요 🔥',
    '/member?tab=logs');
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;  -- 알림 실패가 일지 저장을 막으면 안 된다
END;
$$;

DROP TRIGGER IF EXISTS trg_member_notify_log ON logs;
CREATE TRIGGER trg_member_notify_log
  AFTER INSERT ON logs
  FOR EACH ROW EXECUTE FUNCTION _trg_member_notify_log();

-- ─────────────────────────────────────────────
-- 5. 수업 신청 결과 (확정 · 거절)
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION _trg_member_notify_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_trainer text;
  v_when    text;
BEGIN
  IF OLD.status <> 'pending' OR NEW.status NOT IN ('approved', 'declined') THEN RETURN NEW; END IF;
  SELECT name INTO v_trainer FROM trainers WHERE id = NEW.trainer_id;
  v_when := _kr_when(NEW.start_date, NEW.start_time)
         || CASE WHEN NEW.weeks > 1 THEN '부터 ' || NEW.weeks || '주' ELSE '' END;
  IF NEW.status = 'approved' THEN
    PERFORM _member_notify(NEW.member_id, 'booking', 'req_' || NEW.id::text,
      '✅ 수업 신청이 확정됐어요',
      v_when || ' · ' || COALESCE(v_trainer, '담당') || ' 트레이너와 만나요 🙌',
      '/member?tab=booking');
  ELSE
    PERFORM _member_notify(NEW.member_id, 'booking', 'req_' || NEW.id::text,
      '📅 수업 신청이 거절됐어요',
      v_when || ' · 다른 시간으로 다시 신청해 주세요 🙏',
      '/member?tab=booking');
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_member_notify_request ON schedule_requests;
CREATE TRIGGER trg_member_notify_request
  AFTER UPDATE OF status ON schedule_requests
  FOR EACH ROW EXECUTE FUNCTION _trg_member_notify_request();

-- ─────────────────────────────────────────────
-- 6. 수업 전날 알림 — 매일 20:00(KST) cron 이 부른다
--    시간표(trainer_schedules.blocks)의 내일 수업. 그 트레이너의 회원일 때만.
--    보낸 지 7일 지난 알림도 여기서 정리한다.
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION enqueue_member_class_reminders()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tomorrow date := (now() AT TIME ZONE 'Asia/Seoul')::date + 1;
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT m.id AS member_id, b->>'start' AS start_time, t.name AS trainer_name
      FROM trainer_schedules ts
      JOIN trainers t ON t.id = ts.trainer_id
      CROSS JOIN LATERAL jsonb_array_elements(ts.blocks) b
      JOIN members m ON m.id::text = b->>'memberId' AND m.trainer_id = ts.trainer_id
     WHERE b->>'type' = 'lesson'
       AND b->>'date' = to_char(v_tomorrow, 'YYYY-MM-DD')
       AND COALESCE((b->>'cancelled')::boolean, false) = false
       AND (b->>'start') ~ '^[0-2][0-9]:[0-5][0-9]$'
  LOOP
    PERFORM _member_notify(r.member_id, 'reminder',
      'rem_' || r.member_id::text || '_' || to_char(v_tomorrow, 'YYYY-MM-DD') || '_' || r.start_time,
      '💪 내일 수업이 있어요',
      _kr_when(v_tomorrow, r.start_time) || ' · ' || COALESCE(r.trainer_name, '담당') || ' 트레이너. 컨디션 잘 챙기세요 😊',
      '/member?tab=logs');
    n := n + 1;
  END LOOP;

  DELETE FROM member_notifications WHERE sent = true AND scheduled_at < now() - interval '7 days';
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION enqueue_member_class_reminders() FROM PUBLIC, anon, authenticated;

-- cron (11:00 UTC = 20:00 KST). SQL Editor 에서 한 번 실행:
-- SELECT cron.schedule('member_class_reminders', '0 11 * * *', $$SELECT enqueue_member_class_reminders()$$);
