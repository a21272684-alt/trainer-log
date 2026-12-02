// 수업 블록의 회원 — 1:1 은 memberId 하나, 2:1 수업은 memberIds(2명).
// memberId 는 늘 첫 회원으로 같이 둔다 (예전 코드 · 서버 함수 · CRM 이 memberId 만 읽어도 깨지지 않게).
export const lessonMemberIds = b =>
  Array.isArray(b?.memberIds) && b.memberIds.length ? b.memberIds : (b?.memberId ? [b.memberId] : [])

export const isGroupLesson = b => lessonMemberIds(b).length > 1

export const lessonLabel = (b, members) =>
  lessonMemberIds(b).map(id => members.find(m => m.id === id)?.name || '회원').join(' · ')
