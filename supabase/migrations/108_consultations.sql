-- 108_consultations.sql
-- 상담 회원 (등록 전) 관리 (2026-12-02 대표 승인)
--   - 상담 · 체험만 한 사람을 회원과 따로 저장 → 회원 수(무료 플랜 제한)에 들어가지 않음
--   - 상태: 상담함 talk · 체험함 trial · 고민 중 hold · 안 함 lost · 등록함 registered
--   - 방문 경로: 인스타그램 · 네이버 · 지인 소개 · 당근 · 지나가다 · 기타
--   - '회원으로 등록' 하면 status = registered, member_id 연결 (회원이 지워지면 연결만 끊김)
--   - 담당 트레이너만 보고 쓴다

CREATE TABLE IF NOT EXISTS consultations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id       uuid NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
  name             text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 50),
  phone            text CHECK (char_length(phone) <= 20),
  status           text NOT NULL DEFAULT 'talk' CHECK (status IN ('talk', 'trial', 'hold', 'lost', 'registered')),
  source           text CHECK (source IN ('인스타그램', '네이버', '지인 소개', '당근', '지나가다', '기타')),
  purpose          text CHECK (char_length(purpose) <= 30),
  consulted_on     date NOT NULL DEFAULT CURRENT_DATE,
  next_contact_on  date,
  memo             text CHECK (char_length(memo) <= 500),
  member_id        uuid REFERENCES members(id) ON DELETE SET NULL,
  registered_at    timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_consultations_trainer ON consultations (trainer_id, consulted_on DESC);

ALTER TABLE consultations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS consult_select ON consultations;
CREATE POLICY consult_select ON consultations FOR SELECT
  USING (app_is_trainer_of(trainer_id) OR app_is_service_role());
DROP POLICY IF EXISTS consult_insert ON consultations;
CREATE POLICY consult_insert ON consultations FOR INSERT
  WITH CHECK (app_is_trainer_of(trainer_id));
DROP POLICY IF EXISTS consult_update ON consultations;
CREATE POLICY consult_update ON consultations FOR UPDATE
  USING (app_is_trainer_of(trainer_id))
  WITH CHECK (app_is_trainer_of(trainer_id)
              AND (member_id IS NULL OR EXISTS (SELECT 1 FROM members m WHERE m.id = member_id AND m.trainer_id = consultations.trainer_id)));
DROP POLICY IF EXISTS consult_delete ON consultations;
CREATE POLICY consult_delete ON consultations FOR DELETE
  USING (app_is_trainer_of(trainer_id));

REVOKE ALL ON consultations FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON consultations TO authenticated;
