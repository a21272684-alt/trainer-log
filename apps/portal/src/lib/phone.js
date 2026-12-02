// 회원에게 전화 · 문자할 번호 — '휴대폰 번호'(members.kakao_phone).
// members.phone 은 회원 앱 로그인용 뒷자리 4자리라 걸면 안 된다. 9자리 미만이면 '' (버튼 숨김).
export function callablePhone(m) {
  const n = (m?.kakao_phone || '').replace(/[^0-9+]/g, '')
  return n.replace(/\D/g, '').length >= 9 ? n : ''
}
