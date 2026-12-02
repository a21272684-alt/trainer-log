-- 109_member_notes.sql
-- 날짜별 회원 메모 (2026-12-02 대표 승인)
--   - 분류: 상담 talk · 부상/통증 injury · 목표 goal · 기타 etc
--   - 트레이너만 보고 쓴다 (회원에게 안 보임)
--   - 회원 · 트레이너가 삭제되면 같이 삭제

CREATE TABLE IF NOT EXISTS member_notes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id   uuid NOT NULL REFERENCES members(id)  ON DELETE CASCADE,
  trainer_id  uuid NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
  category    text NOT NULL DEFAULT 'etc' CHECK (category IN ('talk', 'injury', 'goal', 'etc')),
  body        text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1000),
  noted_on    date NOT NULL DEFAULT CURRENT_DATE,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_member_notes_member ON member_notes (member_id, noted_on DESC, created_at DESC);

ALTER TABLE member_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_notes_select ON member_notes;
CREATE POLICY member_notes_select ON member_notes FOR SELECT
  USING (app_is_trainer_of(trainer_id) OR app_is_service_role());
DROP POLICY IF EXISTS member_notes_insert ON member_notes;
CREATE POLICY member_notes_insert ON member_notes FOR INSERT
  WITH CHECK (app_is_trainer_of(trainer_id)
              AND EXISTS (SELECT 1 FROM members m WHERE m.id = member_id AND m.trainer_id = member_notes.trainer_id));
DROP POLICY IF EXISTS member_notes_update ON member_notes;
CREATE POLICY member_notes_update ON member_notes FOR UPDATE
  USING (app_is_trainer_of(trainer_id))
  WITH CHECK (app_is_trainer_of(trainer_id)
              AND EXISTS (SELECT 1 FROM members m WHERE m.id = member_id AND m.trainer_id = member_notes.trainer_id));
DROP POLICY IF EXISTS member_notes_delete ON member_notes;
CREATE POLICY member_notes_delete ON member_notes FOR DELETE
  USING (app_is_trainer_of(trainer_id));

REVOKE ALL ON member_notes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON member_notes TO authenticated;
