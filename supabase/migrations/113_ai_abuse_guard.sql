-- 113_ai_abuse_guard.sql
-- AI 남용 막기 2단계 (대표 승인 2026-12-04)
--   1. 수업일지 하루 상한 100번(서울 기준) — 유료 '무제한' 플랜도 적용. 사람이 하루에 쓰는 양의 몇 배.
--      (기존: 1분 6번 · 1시간 60번 · 같은 수업 다시 만들기 3번 · 무료 월 15번은 그대로)
--   2. 관리자 홈 'AI 사용 점검' 카드용 admin_ai_usage_watch
-- ai_gate_begin 본문은 101 그대로 + ①-2 블록만 추가.

-- ─────────────────────────────────────────────
-- 1. ai_gate_begin — 수업일지 하루 상한 추가
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION ai_gate_begin(p_purpose text, p_member_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c_rate_minute  constant integer := 6;   -- 모든 AI: 1분에 6번째부터 차단 (사람 속도 아님)
  c_rate_hour    constant integer := 60;  -- 수업일지: 1시간에 60번째부터 차단
  c_daily_other  constant integer := 30;  -- 인사이트 · 주간 리포트 · 음식 사진: 하루 30번
  c_daily_legacy constant integer := 60;  -- 예전 앱(목적 정보 없음): 24시간 60번
  c_regen_max    constant integer := 3;   -- 같은 수업 다시 만들기
  c_daily_journal constant integer := 100; -- 수업일지: 하루(서울) 100번 — 유료 포함 모든 플랜 (113)
  v_uid     uuid := auth.uid();
  v_purpose text := lower(COALESCE(NULLIF(btrim(p_purpose), ''), 'legacy'));
  v_caller  text;
  v_tid     uuid;
  v_mid     uuid;
  v_member  members%ROWTYPE;
  t         trainers%ROWTYPE;
  v_session text;
  v_prior   integer := 0;
  v_charge  text := 'none';
  v_tier    text;
  v_n       integer;
  p         record;
  v_used    integer;
  v_flag    jsonb;
  v_row     ai_call_log%ROWTYPE;
  v_reason  text;
  v_msg     text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'login_required', 'message', '로그인 후 이용해 주세요');
  END IF;

  -- 같은 사람이 동시에 여러 번 보내 제한을 피하지 못하게 한 줄로 세움
  PERFORM pg_advisory_xact_lock(hashtext('ai_gate:' || v_uid::text));

  SELECT * INTO t FROM trainers WHERE auth_id = v_uid LIMIT 1;
  IF FOUND THEN
    v_caller := 'trainer'; v_tid := t.id;
  ELSE
    SELECT * INTO v_member FROM members WHERE auth_id = v_uid LIMIT 1;
    IF FOUND THEN
      v_caller := 'member'; v_mid := v_member.id; v_tid := v_member.trainer_id;
    ELSE
      RETURN jsonb_build_object('ok', false, 'reason', 'no_profile', 'message', '트레이너·회원 계정에서만 AI를 사용할 수 있어요');
    END IF;
  END IF;

  IF NOT ((v_caller = 'trainer' AND v_purpose IN ('journal', 'insight', 'weekly_report', 'legacy'))
       OR (v_caller = 'member'  AND v_purpose IN ('food_vision', 'legacy'))) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'bad_purpose', 'message', '지원하지 않는 AI 요청이에요');
  END IF;

  -- 예전 앱 호출 허용 여부 (새 앱 배포 뒤 false 로)
  IF v_purpose = 'legacy' THEN
    SELECT value INTO v_flag FROM app_settings WHERE key = 'ai_legacy_allowed';
    IF v_flag IS NOT NULL AND (v_flag = 'false'::jsonb OR v_flag = '"false"'::jsonb) THEN
      v_reason := 'app_update';
      v_msg := '앱이 업데이트됐어요. 앱을 완전히 닫았다가 다시 열어 주세요';
    END IF;
  END IF;

  -- ① 속도 제한 — 1분 안에 너무 많은 요청은 기록도 남기지 않고 바로 거절 (기록이 쌓이는 것 방지)
  IF v_reason IS NULL THEN
    SELECT count(*) INTO v_n FROM ai_call_log
     WHERE auth_uid = v_uid AND status <> 'rejected' AND created_at > now() - interval '1 minute';
    IF v_n >= c_rate_minute THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'too_fast', 'message', '요청이 너무 빨라요. 잠시 후 다시 시도해 주세요');
    END IF;
  END IF;

  IF v_reason IS NULL AND v_purpose = 'journal' THEN
    SELECT count(*) INTO v_n FROM ai_call_log
     WHERE auth_uid = v_uid AND purpose = 'journal' AND status <> 'rejected' AND created_at > now() - interval '1 hour';
    IF v_n >= c_rate_hour THEN
      v_reason := 'too_fast'; v_msg := '짧은 시간에 요청이 너무 많아요. 잠시 후 다시 시도해 주세요';
    END IF;
  ELSIF v_reason IS NULL AND v_purpose = 'legacy' THEN
    SELECT count(*) INTO v_n FROM ai_call_log
     WHERE auth_uid = v_uid AND purpose = 'legacy' AND status <> 'rejected' AND created_at > now() - interval '1 day';
    IF v_n >= c_daily_legacy THEN
      v_reason := 'daily_limit'; v_msg := '오늘 쓸 수 있는 AI 횟수를 모두 썼어요. 내일 다시 시도해 주세요';
    END IF;
  ELSIF v_reason IS NULL THEN
    SELECT count(*) INTO v_n FROM ai_call_log
     WHERE auth_uid = v_uid AND purpose = v_purpose AND status <> 'rejected'
       AND created_at >= (((now() AT TIME ZONE 'Asia/Seoul')::date)::timestamp AT TIME ZONE 'Asia/Seoul');
    IF v_n >= c_daily_other THEN
      v_reason := 'daily_limit'; v_msg := '오늘 쓸 수 있는 횟수를 모두 썼어요. 내일 다시 시도해 주세요';
    END IF;
  END IF;

  -- ①-2 수업일지 하루 상한 (113) — 유료 '무제한'도 사람이 쓸 수 있는 양의 몇 배에서 멈춤 (자동 호출 · 남용 비용 차단)
  IF v_reason IS NULL AND v_purpose = 'journal' THEN
    SELECT count(*) INTO v_n FROM ai_call_log
     WHERE auth_uid = v_uid AND purpose = 'journal' AND status <> 'rejected'
       AND created_at >= (((now() AT TIME ZONE 'Asia/Seoul')::date)::timestamp AT TIME ZONE 'Asia/Seoul');
    IF v_n >= c_daily_journal THEN
      v_reason := 'daily_limit'; v_msg := '오늘 쓸 수 있는 AI 수업일지 횟수를 모두 썼어요. 내일 다시 시도해 주세요';
    END IF;
  END IF;

  -- ② 수업일지: 같은 수업(회원 + 다음 회차) 기준으로 판단
  IF v_reason IS NULL AND v_purpose = 'journal' THEN
    IF p_member_id IS NULL THEN
      v_reason := 'member_required'; v_msg := '회원을 먼저 골라 주세요';
    ELSE
      SELECT * INTO v_member FROM members WHERE id = p_member_id AND trainer_id = t.id;
      IF NOT FOUND THEN
        v_reason := 'member_not_found'; v_msg := '회원 정보를 찾을 수 없어요';
      ELSE
        v_mid := v_member.id;
        v_session := v_member.id::text || ':' || (COALESCE(v_member.done_sessions, 0) + 1)::text;
        SELECT count(*) INTO v_prior FROM ai_call_log
         WHERE trainer_id = t.id AND purpose = 'journal' AND session_key = v_session AND status IN ('pending', 'ok');

        IF v_prior > c_regen_max THEN
          v_reason := 'regen_limit';
          v_msg := '같은 수업은 다시 만들기 ' || c_regen_max || '번까지 할 수 있어요. 직접 수정하기로 다듬어 주세요';
        ELSIF v_prior >= 1 THEN
          v_charge := 'regen';                              -- 다시 만들기: 차감 없음
        ELSE
          v_tier := _trainer_paid_tier(t.id);
          IF v_tier IS NOT NULL THEN
            v_charge := 'unlimited';                        -- 유료: 차감 없음
          ELSE
            SELECT * INTO t FROM trainers WHERE id = t.id FOR UPDATE;
            IF t.free_ai_quota IS NOT NULL THEN             -- 무료 플랜: 월 횟수 먼저
              SELECT * INTO p FROM _free_ai_period(t.free_ai_anchor);
              v_used := CASE WHEN t.free_ai_period_start IS DISTINCT FROM p.period_start THEN 0 ELSE t.free_ai_used END;
              IF v_used < t.free_ai_quota THEN
                UPDATE trainers SET free_ai_used = v_used + 1, free_ai_period_start = p.period_start WHERE id = t.id;
                v_charge := 'quota';
              END IF;
            END IF;
            IF v_charge = 'none' AND COALESCE(t.credits, 0) > 0 THEN   -- 그다음 크레딧
              UPDATE trainers SET credits = credits - 1 WHERE id = t.id;
              v_charge := 'credits';
            END IF;
            IF v_charge = 'none' THEN
              v_reason := 'limit';
              v_msg := CASE WHEN t.free_ai_quota IS NOT NULL
                            THEN '이번 달 AI 수업일지 ' || t.free_ai_quota || '회를 모두 사용했어요'
                            ELSE '사용할 수 있는 AI 수업일지 횟수가 없어요' END;
            END IF;
          END IF;
        END IF;
      END IF;
    END IF;
  END IF;

  IF v_reason IS NOT NULL THEN
    INSERT INTO ai_call_log (auth_uid, trainer_id, member_id, caller, purpose, session_key, charge, status, reason, finished_at)
    VALUES (v_uid, v_tid, v_mid, v_caller, v_purpose, v_session, 'none', 'rejected', v_reason, now());
    RETURN jsonb_build_object('ok', false, 'reason', v_reason, 'message', v_msg,
                              'status', CASE WHEN v_caller = 'trainer' THEN _ai_plan_status(v_tid) END);
  END IF;

  INSERT INTO ai_call_log (auth_uid, trainer_id, member_id, caller, purpose, session_key, charge, status)
  VALUES (v_uid, v_tid, v_mid, v_caller, v_purpose, v_session, v_charge, 'pending')
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('ok', true, 'call_id', v_row.id, 'nonce', v_row.nonce, 'charge', v_charge,
                            'regen_left', CASE WHEN v_purpose = 'journal' THEN c_regen_max - v_prior END,
                            'status', CASE WHEN v_caller = 'trainer' THEN _ai_plan_status(v_tid) END);
END;
$$;

REVOKE ALL ON FUNCTION ai_gate_begin(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION ai_gate_begin(text, uuid) TO authenticated;

-- ─────────────────────────────────────────────
-- 2. 관리자 홈 'AI 사용 점검' 카드 (최근 7일)
--    · 많이 쓴 계정 상위 10 (하루 최고 · 거절 · 속도/하루 제한에 걸린 횟수)
--    · 가입 14일 안에 무료 횟수를 다 쓴 계정 (이메일 바꿔 계정 여러 개 만드는 패턴 점검용)
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION admin_ai_usage_watch(p_admin_token text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_since timestamptz := now() - interval '7 days';
  v_today_start timestamptz := (((now() AT TIME ZONE 'Asia/Seoul')::date)::timestamp AT TIME ZONE 'Asia/Seoul');
  v_res jsonb;
BEGIN
  PERFORM _admin_assert(p_admin_token);

  WITH recent AS (
    SELECT * FROM ai_call_log WHERE created_at >= v_since
  ), per_day AS (
    SELECT auth_uid, (created_at AT TIME ZONE 'Asia/Seoul')::date AS d, count(*) AS n
      FROM recent WHERE status <> 'rejected' GROUP BY 1, 2
  ), per_user AS (
    SELECT r.auth_uid,
           max(r.trainer_id::text) FILTER (WHERE r.caller = 'trainer')::uuid AS trainer_id,
           max(r.member_id::text)  FILTER (WHERE r.caller = 'member')::uuid  AS member_id,
           max(r.caller) AS caller,
           count(*) FILTER (WHERE r.status <> 'rejected')                      AS calls,
           count(*) FILTER (WHERE r.status = 'rejected')                       AS rejected,
           count(*) FILTER (WHERE r.reason IN ('too_fast', 'daily_limit'))     AS limit_hits,
           count(*) FILTER (WHERE r.status = 'failed')                         AS failed
      FROM recent r GROUP BY r.auth_uid
  ), top AS (
    SELECT u.*, (SELECT max(n) FROM per_day pd WHERE pd.auth_uid = u.auth_uid) AS day_max,
           COALESCE(t.name, m.name) AS name, _trainer_paid_tier(COALESCE(u.trainer_id, m.trainer_id)) AS tier
      FROM per_user u
      LEFT JOIN trainers t ON t.id = u.trainer_id
      LEFT JOIN members  m ON m.id = u.member_id
     ORDER BY u.calls DESC, u.rejected DESC
     LIMIT 10
  )
  SELECT jsonb_build_object(
    'calls_today', (SELECT count(*) FROM ai_call_log WHERE created_at >= v_today_start AND status <> 'rejected'),
    'calls_7d',    (SELECT count(*) FROM recent WHERE status <> 'rejected'),
    'rejected_7d', (SELECT count(*) FROM recent WHERE status = 'rejected'),
    'limit_hits_7d', (SELECT count(*) FROM recent WHERE reason IN ('too_fast', 'daily_limit')),
    'top', COALESCE((SELECT jsonb_agg(jsonb_build_object(
              'trainer_id', COALESCE(trainer_id, (SELECT trainer_id FROM members WHERE id = top.member_id)),
              'caller', caller, 'name', name, 'tier', tier,
              'calls', calls, 'rejected', rejected, 'limit_hits', limit_hits, 'failed', failed, 'day_max', day_max) ORDER BY calls DESC, rejected DESC)
            FROM top), '[]'::jsonb),
    'new_quota_out', COALESCE((SELECT jsonb_agg(jsonb_build_object('trainer_id', t.id, 'name', t.name, 'created_at', t.created_at,
                                   'quota', t.free_ai_quota, 'used', t.free_ai_used) ORDER BY t.created_at DESC)
            FROM trainers t
           WHERE t.free_ai_quota IS NOT NULL
             AND t.created_at > (now() AT TIME ZONE 'UTC') - interval '14 days'
             AND t.free_ai_used >= t.free_ai_quota), '[]'::jsonb)
  ) INTO v_res;
  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION admin_ai_usage_watch(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_ai_usage_watch(text) TO anon, authenticated;
