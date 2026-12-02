-- 107_body_compositions.sql
-- 체성분 기록 (2026-12-02 대표 승인)
--   - 트레이너만 입력 (회원은 자기 기록 보기만)
--   - 항목: 체중 · 골격근량 · 체지방률 · 기초대사량 · 내장지방 레벨 (아는 것만, 모두 선택)
--   - 인바디 결과지 사진은 다루지 않는다 (민감정보 — 숫자만)
--   - 회원 · 트레이너가 삭제되면 같이 삭제 (ON DELETE CASCADE)

CREATE TABLE IF NOT EXISTS body_compositions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id     uuid NOT NULL REFERENCES members(id)  ON DELETE CASCADE,
  trainer_id    uuid NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
  measured_on   date NOT NULL DEFAULT CURRENT_DATE,
  weight        numeric(5,1) CHECK (weight       BETWEEN 10 AND 400),
  muscle_kg     numeric(5,1) CHECK (muscle_kg    BETWEEN 1 AND 200),
  fat_pct       numeric(4,1) CHECK (fat_pct      BETWEEN 1 AND 80),
  bmr           integer      CHECK (bmr          BETWEEN 300 AND 6000),
  visceral_fat  integer      CHECK (visceral_fat BETWEEN 1 AND 30),
  memo          text CHECK (char_length(memo) <= 200),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (weight IS NOT NULL OR muscle_kg IS NOT NULL OR fat_pct IS NOT NULL OR bmr IS NOT NULL OR visceral_fat IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_body_comp_member ON body_compositions (member_id, measured_on DESC);

ALTER TABLE body_compositions ENABLE ROW LEVEL SECURITY;

-- 보기: 담당 트레이너 · 본인 회원
DROP POLICY IF EXISTS body_comp_select ON body_compositions;
CREATE POLICY body_comp_select ON body_compositions FOR SELECT
  USING (app_is_trainer_of(trainer_id) OR app_is_member(member_id) OR app_is_service_role());

-- 쓰기: 그 회원의 담당 트레이너만
DROP POLICY IF EXISTS body_comp_insert ON body_compositions;
CREATE POLICY body_comp_insert ON body_compositions FOR INSERT
  WITH CHECK (app_is_trainer_of(trainer_id)
              AND EXISTS (SELECT 1 FROM members m WHERE m.id = member_id AND m.trainer_id = body_compositions.trainer_id));
DROP POLICY IF EXISTS body_comp_update ON body_compositions;
CREATE POLICY body_comp_update ON body_compositions FOR UPDATE
  USING (app_is_trainer_of(trainer_id))
  WITH CHECK (app_is_trainer_of(trainer_id)
              AND EXISTS (SELECT 1 FROM members m WHERE m.id = member_id AND m.trainer_id = body_compositions.trainer_id));
DROP POLICY IF EXISTS body_comp_delete ON body_compositions;
CREATE POLICY body_comp_delete ON body_compositions FOR DELETE
  USING (app_is_trainer_of(trainer_id));

REVOKE ALL ON body_compositions FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON body_compositions TO authenticated;
