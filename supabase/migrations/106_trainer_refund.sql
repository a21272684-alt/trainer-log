-- 106_trainer_refund.sql
-- 트레이너 앱 환불 (2026-12-02 대표 승인)
--
--   - 쓴 만큼은 남기고 나머지만 환불: 환불일 · 환불 횟수 · 환불 금액(남은 횟수 × 회당 단가, 위약금 10% 선택)을 기록
--   - 결제 기록은 지우지 않는다: status = 'refunded' (045 제약) + refund_* 칸 (결제 기록 5년 보관)
--   - 남은 수업에서 환불 횟수만큼 뺀다 (members.total_sessions)
--   - 기간 있는 수강권: 만료일을 환불일로 줄이고, 뒤에 이어진 수강권을 그다음 날부터로 당긴다
--   - 매출 · 정산: 환불한 달에서 뺀다 → 정산 스냅샷에 같은 요율의 음수 행을 남긴다 (원래 결제 달은 그대로)
--   - 이미 환불한 결제는 등록 취소 · 다시 환불 불가
--
-- 105 의 '뒤 수강권 당기기'를 함수 하나(trainer_rechain_after)로 빼서 결제 취소 · 환불이 같이 쓴다.

ALTER TABLE payments ADD COLUMN IF NOT EXISTS refund_amount   integer;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS refund_sessions integer;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS refunded_at     date;
COMMENT ON COLUMN payments.refund_amount   IS '환불 금액(원). status=refunded 일 때만';
COMMENT ON COLUMN payments.refund_sessions IS '환불한 수업 횟수. status=refunded 일 때만';
COMMENT ON COLUMN payments.refunded_at     IS '환불일. 이 날이 속한 달 매출에서 refund_amount 를 뺀다';

-- ── 뒤 수강권 당기기 (105 결제 취소에서 분리) ─────────────────
-- p_after 다음에 시작하던 수강권들을 p_cursor 부터 다시 잇는다. 원래 사이의 빈 날은 유지,
-- 각 길이는 정지로 늘어난 날을 뺀 원래 길이, 새 기간 안에 정지가 있으면 그만큼 다시 늘린다.
CREATE OR REPLACE FUNCTION trainer_rechain_after(p_member_id uuid, p_exclude uuid, p_after date, p_cursor date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_q        record;
  v_cursor   date := p_cursor;
  v_prev_end date := p_after;
  v_base     integer;
  v_ns       date;
  v_ne       date;
  v_ext      integer;
  v_prev_ext integer;
  v_moved    integer := 0;
BEGIN
  FOR v_q IN
    SELECT id, start_date, end_date FROM payments
     WHERE member_id = p_member_id AND id <> p_exclude AND gym_product_id IS NULL
       AND COALESCE(status, 'active') = 'active'
       AND start_date IS NOT NULL AND end_date IS NOT NULL
       AND start_date > p_after
     ORDER BY start_date
     FOR UPDATE
  LOOP
    v_base := (v_q.end_date - v_q.start_date + 1) - COALESCE((
      SELECT sum(end_date - start_date + 1) FROM member_holds
       WHERE member_id = p_member_id AND shifts IS NOT NULL AND jsonb_array_length(shifts) > 0
         AND start_date >= v_q.start_date AND end_date <= v_q.end_date), 0);
    v_ns := v_cursor + (v_q.start_date - (v_prev_end + 1));
    v_ext := 0;
    LOOP
      v_prev_ext := v_ext;
      v_ext := COALESCE((
        SELECT sum(end_date - start_date + 1) FROM member_holds
         WHERE member_id = p_member_id AND shifts IS NOT NULL AND jsonb_array_length(shifts) > 0
           AND start_date >= v_ns AND start_date <= v_ns + v_base - 1 + v_prev_ext), 0);
      EXIT WHEN v_ext = v_prev_ext;
    END LOOP;
    v_ne := v_ns + v_base - 1 + v_ext;
    UPDATE payments SET start_date = v_ns, end_date = v_ne WHERE id = v_q.id;
    v_moved    := v_moved + 1;
    v_prev_end := v_q.end_date;
    v_cursor   := v_ne + 1;
  END LOOP;
  RETURN v_moved;
END;
$$;
REVOKE ALL ON FUNCTION trainer_rechain_after(uuid, uuid, date, date) FROM PUBLIC, anon, authenticated;

-- ── 결제 취소 (105 → 공통 함수 사용, 환불한 결제는 취소 불가) ──
CREATE OR REPLACE FUNCTION trainer_cancel_payment(p_payment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p     payments%ROWTYPE;
  v_moved integer := 0;
BEGIN
  SELECT * INTO v_p FROM payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF NOT app_is_trainer_of(v_p.trainer_id) THEN
    RAISE EXCEPTION 'PERMISSION_DENIED' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF COALESCE(v_p.status, 'active') = 'refunded' THEN RAISE EXCEPTION 'ALREADY_REFUNDED'; END IF;
  PERFORM 1 FROM members WHERE id = v_p.member_id FOR UPDATE;

  IF v_p.start_date IS NOT NULL AND v_p.end_date IS NOT NULL AND v_p.gym_product_id IS NULL THEN
    v_moved := trainer_rechain_after(v_p.member_id, v_p.id, v_p.end_date, v_p.start_date);
  END IF;

  DELETE FROM payments WHERE id = v_p.id;
  UPDATE members
     SET total_sessions = GREATEST(0, COALESCE(total_sessions, 0) - COALESCE(v_p.session_count, 0))
   WHERE id = v_p.member_id;
  RETURN jsonb_build_object('moved', v_moved);
END;
$$;

-- ── 환불 ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION trainer_refund_payment(
  p_payment_id uuid, p_refund_date date, p_sessions integer, p_amount integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p       payments%ROWTYPE;
  v_m       members%ROWTYPE;
  v_new_end date;
  v_cursor  date;
  v_moved   integer := 0;
BEGIN
  SELECT * INTO v_p FROM payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF NOT app_is_trainer_of(v_p.trainer_id) THEN
    RAISE EXCEPTION 'PERMISSION_DENIED' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF COALESCE(v_p.status, 'active') = 'refunded' THEN RAISE EXCEPTION 'ALREADY_REFUNDED'; END IF;
  IF p_refund_date IS NULL THEN RAISE EXCEPTION 'INVALID_DATE'; END IF;
  IF p_sessions IS NULL OR p_sessions < 0 OR p_sessions > COALESCE(v_p.session_count, 0) THEN
    RAISE EXCEPTION 'INVALID_SESSIONS';
  END IF;
  IF p_amount IS NULL OR p_amount < 0 OR p_amount > COALESCE(v_p.amount, 0) THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  SELECT * INTO v_m FROM members WHERE id = v_p.member_id FOR UPDATE;
  IF COALESCE(v_m.total_sessions, 0) - p_sessions < COALESCE(v_m.done_sessions, 0) THEN
    RAISE EXCEPTION 'SESSIONS_EXCEED_REMAINING';   -- 남은 수업보다 많이 뺄 수 없음
  END IF;

  -- 기간 있는 수강권: 만료일 = 환불일 (아직 시작 전이면 시작 전날 — 쓰지 않은 수강권)
  IF v_p.start_date IS NOT NULL AND v_p.end_date IS NOT NULL AND v_p.gym_product_id IS NULL THEN
    IF p_refund_date < v_p.start_date THEN
      v_new_end := v_p.start_date - 1;
      v_cursor  := v_p.start_date;
    ELSE
      v_new_end := LEAST(v_p.end_date, p_refund_date);
      v_cursor  := v_new_end + 1;
    END IF;
  END IF;

  UPDATE payments
     SET status = 'refunded', refund_amount = p_amount, refund_sessions = p_sessions,
         refunded_at = p_refund_date, end_date = COALESCE(v_new_end, end_date)
   WHERE id = v_p.id;

  IF v_new_end IS NOT NULL THEN
    v_moved := trainer_rechain_after(v_p.member_id, v_p.id, v_p.end_date, v_cursor);
  END IF;

  UPDATE members SET total_sessions = COALESCE(total_sessions, 0) - p_sessions WHERE id = v_p.member_id;

  -- 정산: 환불한 달에 같은 요율의 음수 행 (원래 결제 달은 그대로)
  IF p_amount > 0 THEN
    INSERT INTO settlement_snapshots (
      trainer_id, member_id, gym_id, snapshot_type, payment_id, snapped_at,
      period_year, period_month, trainer_rank, trainer_rank_label, trainer_incentive_rate,
      base_amount, incentive_amount)
    SELECT s.trainer_id, s.member_id, s.gym_id, 'payment', s.payment_id, now(),
           extract(year FROM p_refund_date)::integer, extract(month FROM p_refund_date)::integer,
           s.trainer_rank, s.trainer_rank_label, s.trainer_incentive_rate,
           -p_amount, -round(p_amount * s.trainer_incentive_rate)::integer
      FROM settlement_snapshots s
     WHERE s.payment_id = v_p.id AND s.snapshot_type = 'payment' AND s.base_amount > 0
     ORDER BY s.created_at
     LIMIT 1;
  END IF;

  RETURN jsonb_build_object('moved', v_moved);
END;
$$;

REVOKE ALL ON FUNCTION trainer_refund_payment(uuid, date, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION trainer_refund_payment(uuid, date, integer, integer) TO authenticated;
