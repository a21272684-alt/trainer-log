-- 111 — 출석 확인 (2026-12-02 대표 결정: B안)
--
-- 트레이너가 출석(또는 차감되는 노쇼)을 기록하면 회원에게 알림이 가고,
-- 회원은 출결 내역에서 '수업을 받지 않았어요'로 트레이너에게 확인을 요청할 수 있다.
-- 트레이너는 '출석 취소(1회 복원)' 또는 '수업했어요(유지)'로 답하고, 결과는 회원에게 알림으로 간다.
-- 요청 · 답은 attendance_checks 에 모두 남는다 (출석을 취소해 기록이 지워져도 날짜와 함께 남음).

-- 1. 알림 종류 '출석 기록' — 기본 켜짐
ALTER TABLE member_push_subscriptions ADD COLUMN IF NOT EXISTS notify_attendance boolean NOT NULL DEFAULT true;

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
           WHEN 'log'        THEN s.notify_log
           WHEN 'booking'    THEN s.notify_booking
           WHEN 'reminder'   THEN s.notify_reminder
           WHEN 'attendance' THEN s.notify_attendance
           ELSE false
         END
  ON CONFLICT (dedupe_key) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION _member_notify(uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- '12월 5일'
CREATE OR REPLACE FUNCTION _kr_md(p_date date)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT extract(month FROM p_date)::int || '월 ' || extract(day FROM p_date)::int || '일'
$$;

-- 2. 확인 요청 기록
CREATE TABLE IF NOT EXISTS attendance_checks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id uuid REFERENCES attendance(id) ON DELETE SET NULL,
  member_id     uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  trainer_id    uuid NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
  attended_date date NOT NULL,
  note          text,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'restored', 'kept')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_checks_open ON attendance_checks (attendance_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_attendance_checks_trainer ON attendance_checks (trainer_id, status);
CREATE INDEX IF NOT EXISTS idx_attendance_checks_member ON attendance_checks (member_id, created_at DESC);

ALTER TABLE attendance_checks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "attendance_checks_select" ON attendance_checks;
CREATE POLICY "attendance_checks_select" ON attendance_checks FOR SELECT TO authenticated
  USING (app_is_trainer_of(trainer_id) OR app_is_member(member_id) OR app_is_service_role());
-- 쓰기는 아래 두 함수로만 (직접 INSERT · UPDATE · DELETE 정책 없음)

-- 3. 출석 기록 알림 — 세션이 차감되는 기록(출석 · 차감 노쇼)이 새로 생기거나 그렇게 바뀔 때
CREATE OR REPLACE FUNCTION _trg_member_notify_attendance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_label text;
BEGIN
  IF NEW.member_id IS NULL OR NOT COALESCE(NEW.session_deducted, false) THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND COALESCE(OLD.session_deducted, false)
     AND COALESCE(OLD.status, 'attended') = COALESCE(NEW.status, 'attended') THEN RETURN NEW; END IF;
  v_label := CASE COALESCE(NEW.status, 'attended') WHEN 'noshow' THEN '노쇼' ELSE '출석' END;
  PERFORM _member_notify(NEW.member_id, 'attendance',
    'att_' || NEW.id::text || '_' || COALESCE(NEW.status, 'attended'),
    CASE v_label WHEN '노쇼' THEN '📋 노쇼로 기록됐어요' ELSE '✅ 출석이 기록됐어요' END,
    _kr_md(NEW.attended_date) || ' 수업이 ' || v_label || '으로 기록돼 1회 차감됐어요. 받지 않은 수업이면 알려 주세요',
    '/member?att=1');
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;  -- 알림 실패가 출결 기록을 막으면 안 된다
END;
$$;

DROP TRIGGER IF EXISTS trg_member_notify_attendance ON attendance;
CREATE TRIGGER trg_member_notify_attendance
  AFTER INSERT OR UPDATE OF status, session_deducted ON attendance
  FOR EACH ROW EXECUTE FUNCTION _trg_member_notify_attendance();

-- 4. 회원 — '수업을 받지 않았어요' 확인 요청
CREATE OR REPLACE FUNCTION member_request_attendance_check(p_attendance_id uuid, p_note text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a  attendance%ROWTYPE;
  v_id uuid;
BEGIN
  SELECT * INTO a FROM attendance WHERE id = p_attendance_id;
  IF NOT FOUND OR NOT app_is_member(a.member_id) THEN RAISE EXCEPTION '출결 기록을 찾을 수 없어요'; END IF;
  IF NOT COALESCE(a.session_deducted, false) THEN RAISE EXCEPTION '차감된 기록만 확인을 요청할 수 있어요'; END IF;
  IF EXISTS (SELECT 1 FROM attendance_checks WHERE attendance_id = a.id AND status = 'open') THEN
    RAISE EXCEPTION '이미 확인을 요청했어요';
  END IF;
  INSERT INTO attendance_checks (attendance_id, member_id, trainer_id, attended_date, note)
  VALUES (a.id, a.member_id, a.trainer_id, a.attended_date, NULLIF(left(trim(COALESCE(p_note, '')), 200), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION member_request_attendance_check(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION member_request_attendance_check(uuid, text) TO authenticated;

-- 5. 트레이너 — 답하기: 'restore' = 출석 취소(차감분 복원) / 'keep' = 수업했어요(유지)
CREATE OR REPLACE FUNCTION trainer_resolve_attendance_check(p_check_id uuid, p_action text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c attendance_checks%ROWTYPE;
  a attendance%ROWTYPE;
BEGIN
  IF p_action NOT IN ('restore', 'keep') THEN RAISE EXCEPTION '잘못된 요청이에요'; END IF;
  SELECT * INTO c FROM attendance_checks WHERE id = p_check_id FOR UPDATE;
  IF NOT FOUND OR NOT app_is_trainer_of(c.trainer_id) THEN RAISE EXCEPTION '확인 요청을 찾을 수 없어요'; END IF;
  IF c.status <> 'open' THEN RAISE EXCEPTION '이미 답한 요청이에요'; END IF;

  IF p_action = 'restore' THEN
    IF c.attendance_id IS NOT NULL THEN
      SELECT * INTO a FROM attendance WHERE id = c.attendance_id FOR UPDATE;
      IF FOUND THEN
        IF COALESCE(a.session_deducted, false) THEN
          UPDATE members SET done_sessions = GREATEST(0, COALESCE(done_sessions, 0) - 1) WHERE id = a.member_id;
        END IF;
        DELETE FROM attendance WHERE id = a.id;
      END IF;
    END IF;
    UPDATE attendance_checks SET status = 'restored', resolved_at = now() WHERE id = c.id;
    PERFORM _member_notify(c.member_id, 'attendance', 'chk_' || c.id::text,
      '↩️ 출석이 취소됐어요',
      _kr_md(c.attended_date) || ' 출석이 취소되고 수업 1회가 돌아왔어요', '/member?att=1');
  ELSE
    UPDATE attendance_checks SET status = 'kept', resolved_at = now() WHERE id = c.id;
    PERFORM _member_notify(c.member_id, 'attendance', 'chk_' || c.id::text,
      '📋 트레이너가 출석을 유지했어요',
      _kr_md(c.attended_date) || ' 수업은 출석 그대로예요. 궁금한 점은 트레이너에게 문의해 주세요', '/member?att=1');
  END IF;
  RETURN CASE p_action WHEN 'restore' THEN 'restored' ELSE 'kept' END;
END;
$$;
REVOKE ALL ON FUNCTION trainer_resolve_attendance_check(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION trainer_resolve_attendance_check(uuid, text) TO authenticated;
