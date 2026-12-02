-- 105_trainer_pass_period.sql
-- 트레이너 앱 수강권 이용 기간 (2026-12-02 대표 승인)
--
--   - 상품에 이용 기간: 1~12개월(period_months) 또는 직접 입력 일수(period_days). 둘 다 NULL = 기간 없음(횟수만)
--   - 결제 등록 때 payments.start_date / end_date 기록 (칸은 044 에 이미 있음).
--     남은 기간이 있으면 그 다음 날부터 이어서 시작 — 앱에서 계산해 넣는다.
--   - 정지: 정지 일수만큼 기간을 뒤로 미루고, 해제하면 되돌린다.
--     CRM(086 crm_pause_membership)과 같은 규칙 · 같은 기록 칸(member_holds.shifts) 사용.
--       · 진행 중(시작일 < 정지 시작일): 만료일만 +N
--       · 정지 시작일 이후 시작(대기 중): 시작일 · 만료일 모두 +N
--     트레이너 앱 결제(gym_product_id IS NULL)만 옮긴다 (센터 회원권은 CRM 에서 따로 관리).
--   - 결제 취소: 취소한 수강권 뒤에 이어진 수강권을 그 기간만큼 앞으로 당긴다.
--
-- 권한: 해당 회원의 담당 트레이너 (app_is_trainer_of). SECURITY DEFINER.

ALTER TABLE products ADD COLUMN IF NOT EXISTS period_months integer
  CHECK (period_months BETWEEN 1 AND 12);
ALTER TABLE products ADD COLUMN IF NOT EXISTS period_days integer
  CHECK (period_days BETWEEN 1 AND 3650);
COMMENT ON COLUMN products.period_months IS '이용 기간(개월, 1~12). NULL 이면 period_days 또는 기간 없음';
COMMENT ON COLUMN products.period_days   IS '이용 기간(일, 직접 입력). NULL 이면 period_months 또는 기간 없음';

-- ── 정지 등록 (기간 자동 연장) ──────────────────────────────────
CREATE OR REPLACE FUNCTION trainer_add_hold(
  p_member_id uuid, p_start date, p_end date,
  p_product_id uuid DEFAULT NULL, p_product_name text DEFAULT NULL,
  p_reason text DEFAULT NULL, p_photo_url text DEFAULT NULL
)
RETURNS member_holds
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trainer uuid;
  v_days    integer;
  v_shifts  jsonb := '[]'::jsonb;
  v_p       record;
  v_ns      date;
  v_ne      date;
  v_row     member_holds%ROWTYPE;
BEGIN
  SELECT trainer_id INTO v_trainer FROM members WHERE id = p_member_id FOR UPDATE;
  IF v_trainer IS NULL OR NOT app_is_trainer_of(v_trainer) THEN
    RAISE EXCEPTION 'PERMISSION_DENIED' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN RAISE EXCEPTION 'INVALID_RANGE'; END IF;
  v_days := p_end - p_start + 1;
  IF v_days > 366 THEN RAISE EXCEPTION 'TOO_LONG'; END IF;
  IF EXISTS (SELECT 1 FROM member_holds
              WHERE member_id = p_member_id AND start_date <= p_end AND end_date >= p_start) THEN
    RAISE EXCEPTION 'OVERLAP';
  END IF;

  FOR v_p IN
    SELECT id, product_name, start_date, end_date FROM payments
     WHERE member_id = p_member_id AND gym_product_id IS NULL
       AND COALESCE(status, 'active') = 'active'
       AND start_date IS NOT NULL AND end_date IS NOT NULL
       AND end_date >= p_start
     ORDER BY start_date
     FOR UPDATE
  LOOP
    v_ns := CASE WHEN v_p.start_date >= p_start THEN v_p.start_date + v_days ELSE v_p.start_date END;
    v_ne := v_p.end_date + v_days;
    UPDATE payments SET start_date = v_ns, end_date = v_ne WHERE id = v_p.id;
    v_shifts := v_shifts || jsonb_build_object(
      'payment_id', v_p.id, 'name', v_p.product_name,
      'old_start', v_p.start_date, 'old_end', v_p.end_date,
      'new_start', v_ns, 'new_end', v_ne);
  END LOOP;

  INSERT INTO member_holds (member_id, trainer_id, product_id, product_name, start_date, end_date, reason, photo_url, shifts)
  VALUES (p_member_id, v_trainer, p_product_id, p_product_name, p_start, p_end,
          NULLIF(btrim(COALESCE(p_reason, '')), ''), p_photo_url, v_shifts)
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

-- ── 정지 해제 (옮긴 날짜 되돌리기) ──────────────────────────────
-- 등록 때와 같은 규칙을 거꾸로: 정지 기간에 걸친 수강권은 만료일만 -N, 정지 뒤에 시작하는 수강권은 시작 · 만료 -N.
-- (그 사이 결제 취소로 수강권이 당겨졌어도 맞게 되돌리려고 기록값 대신 규칙으로 계산)
-- 날짜를 옮긴 적 없는 정지(105 이전 기록 · 기간 없는 회원)는 기록만 삭제.
CREATE OR REPLACE FUNCTION trainer_cancel_hold(p_hold_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_h        member_holds%ROWTYPE;
  v_days     integer;
  v_reverted integer := 0;
BEGIN
  SELECT * INTO v_h FROM member_holds WHERE id = p_hold_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF NOT app_is_trainer_of(v_h.trainer_id) THEN
    RAISE EXCEPTION 'PERMISSION_DENIED' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM 1 FROM members WHERE id = v_h.member_id FOR UPDATE;

  IF v_h.shifts IS NOT NULL AND jsonb_array_length(v_h.shifts) > 0 THEN
    v_days := v_h.end_date - v_h.start_date + 1;
    UPDATE payments
       SET start_date = CASE WHEN start_date > v_h.end_date THEN start_date - v_days ELSE start_date END,
           end_date   = end_date - v_days
     WHERE member_id = v_h.member_id AND gym_product_id IS NULL
       AND COALESCE(status, 'active') = 'active'
       AND start_date IS NOT NULL AND end_date IS NOT NULL
       AND end_date >= v_h.start_date;
    GET DIAGNOSTICS v_reverted = ROW_COUNT;
  END IF;

  DELETE FROM member_holds WHERE id = p_hold_id;
  RETURN jsonb_build_object('reverted', v_reverted);
END;
$$;

-- ── 결제 취소 (뒤 수강권 앞당기기 + 횟수 되돌리기) ─────────────
-- 취소한 수강권 뒤의 수강권들을 그 자리로 당겨 다시 잇는다 (원래 사이의 빈 날은 유지).
-- 각 수강권 길이는 정지로 늘어난 날을 뺀 원래 길이로 계산하고, 새 기간 안에 정지가 있으면 그만큼 다시 늘린다.
CREATE OR REPLACE FUNCTION trainer_cancel_payment(p_payment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p        payments%ROWTYPE;
  v_q        record;
  v_cursor   date;
  v_prev_end date;
  v_base     integer;
  v_ns       date;
  v_ne       date;
  v_ext      integer;
  v_prev_ext integer;
  v_moved    integer := 0;
BEGIN
  SELECT * INTO v_p FROM payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF NOT app_is_trainer_of(v_p.trainer_id) THEN
    RAISE EXCEPTION 'PERMISSION_DENIED' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM 1 FROM members WHERE id = v_p.member_id FOR UPDATE;

  IF v_p.start_date IS NOT NULL AND v_p.end_date IS NOT NULL AND v_p.gym_product_id IS NULL THEN
    v_cursor   := v_p.start_date;
    v_prev_end := v_p.end_date;
    FOR v_q IN
      SELECT id, start_date, end_date FROM payments
       WHERE member_id = v_p.member_id AND id <> v_p.id AND gym_product_id IS NULL
         AND COALESCE(status, 'active') = 'active'
         AND start_date IS NOT NULL AND end_date IS NOT NULL
         AND start_date > v_p.end_date
       ORDER BY start_date
       FOR UPDATE
    LOOP
      -- 원래 길이 = 지금 길이 - 그 기간 안에 들어 있던 정지 일수
      v_base := (v_q.end_date - v_q.start_date + 1) - COALESCE((
        SELECT sum(end_date - start_date + 1) FROM member_holds
         WHERE member_id = v_p.member_id AND shifts IS NOT NULL AND jsonb_array_length(shifts) > 0
           AND start_date >= v_q.start_date AND end_date <= v_q.end_date), 0);
      v_ns := v_cursor + (v_q.start_date - (v_prev_end + 1));   -- 앞 수강권과의 빈 날 유지
      -- 새 기간 안에 시작하는 정지만큼 다시 늘린다 (늘어난 범위에 또 정지가 있으면 반복)
      v_ext := 0;
      LOOP
        v_prev_ext := v_ext;
        v_ext := COALESCE((
          SELECT sum(end_date - start_date + 1) FROM member_holds
           WHERE member_id = v_p.member_id AND shifts IS NOT NULL AND jsonb_array_length(shifts) > 0
             AND start_date >= v_ns AND start_date <= v_ns + v_base - 1 + v_prev_ext), 0);
        EXIT WHEN v_ext = v_prev_ext;
      END LOOP;
      v_ne := v_ns + v_base - 1 + v_ext;
      UPDATE payments SET start_date = v_ns, end_date = v_ne WHERE id = v_q.id;
      v_moved    := v_moved + 1;
      v_prev_end := v_q.end_date;
      v_cursor   := v_ne + 1;
    END LOOP;
  END IF;

  DELETE FROM payments WHERE id = v_p.id;
  UPDATE members
     SET total_sessions = GREATEST(0, COALESCE(total_sessions, 0) - COALESCE(v_p.session_count, 0))
   WHERE id = v_p.member_id;
  RETURN jsonb_build_object('moved', v_moved);
END;
$$;

REVOKE ALL ON FUNCTION trainer_add_hold(uuid, date, date, uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION trainer_cancel_hold(uuid)    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION trainer_cancel_payment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION trainer_add_hold(uuid, date, date, uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION trainer_cancel_hold(uuid)    TO authenticated;
GRANT EXECUTE ON FUNCTION trainer_cancel_payment(uuid) TO authenticated;
