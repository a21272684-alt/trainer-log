-- 110 — 2:1 수업: 수업 전날 알림을 두 회원 모두에게
--
-- 시간표 블록에 2:1 수업은 memberIds(회원 id 2개)가 있고, memberId 는 첫 회원이다.
-- 104 의 enqueue_member_class_reminders 는 memberId 만 봐서 두 번째 회원이 알림을 못 받았다.
-- memberIds 가 있으면 그 목록을, 없으면 memberId 하나를 대상으로 한다. (나머지는 104 그대로)

CREATE OR REPLACE FUNCTION enqueue_member_class_reminders()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tomorrow date := (now() AT TIME ZONE 'Asia/Seoul')::date + 1;
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT DISTINCT m.id AS member_id, b->>'start' AS start_time, t.name AS trainer_name
      FROM trainer_schedules ts
      JOIN trainers t ON t.id = ts.trainer_id
      CROSS JOIN LATERAL jsonb_array_elements(ts.blocks) b
      -- memberIds 가 비어 있지 않은 배열이면 그 목록, 아니면 memberId 하나 (CASE 를 겹쳐 배열일 때만 길이를 잰다)
      CROSS JOIN LATERAL jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(b->'memberIds') = 'array'
             THEN CASE WHEN jsonb_array_length(b->'memberIds') > 0 THEN b->'memberIds' ELSE jsonb_build_array(b->>'memberId') END
             ELSE jsonb_build_array(b->>'memberId') END
      ) AS who(mid)
      JOIN members m ON m.id::text = who.mid AND m.trainer_id = ts.trainer_id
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
