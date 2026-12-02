-- 112 — 식단 · 정지 사진 저장소 권한 (2026-12-03)
--
-- diet-photos · hold-photos 버킷에 storage 정책이 하나도 없어(029 · 011 의 정책이 사라짐)
-- 사진 올리기 · 목록 · 지우기가 모두 조용히 실패하던 상태. 보기는 public 버킷이라 주소로 계속 됨.
-- 두 버킷 모두 경로 첫 폴더 = 올린 사람 auth.uid() (MemberPortal 식단 · TrainerApp 정지 사진).
--   diet-photos : 회원 본인 + 그 회원의 담당 트레이너(회원 삭제 때 정리, storageCleanup.js)
--   hold-photos : 올린 트레이너 본인

CREATE OR REPLACE FUNCTION storage_trainer_of_member_folder(p_folder text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM members m
     WHERE m.auth_id::text = p_folder
       AND app_is_trainer_of(m.trainer_id)
  );
$$;
REVOKE ALL ON FUNCTION storage_trainer_of_member_folder(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION storage_trainer_of_member_folder(text) TO authenticated;

-- 식단 사진
DROP POLICY IF EXISTS "diet_photos_insert_own" ON storage.objects;
CREATE POLICY "diet_photos_insert_own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'diet-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "diet_photos_select_own" ON storage.objects;
CREATE POLICY "diet_photos_select_own" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'diet-photos' AND ((storage.foldername(name))[1] = auth.uid()::text
         OR storage_trainer_of_member_folder((storage.foldername(name))[1])));

DROP POLICY IF EXISTS "diet_photos_delete_own" ON storage.objects;
CREATE POLICY "diet_photos_delete_own" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'diet-photos' AND ((storage.foldername(name))[1] = auth.uid()::text
         OR storage_trainer_of_member_folder((storage.foldername(name))[1])));

-- 정지 사진
DROP POLICY IF EXISTS "hold_photos_insert_own" ON storage.objects;
CREATE POLICY "hold_photos_insert_own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'hold-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "hold_photos_select_own" ON storage.objects;
CREATE POLICY "hold_photos_select_own" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'hold-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "hold_photos_delete_own" ON storage.objects;
CREATE POLICY "hold_photos_delete_own" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'hold-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
