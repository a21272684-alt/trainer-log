// 회원 앱 — 체중관리 탭 맨 위 '내 체성분 변화' (107). 트레이너가 기록한 값을 보기만 한다. 기록이 없으면 안 보인다.
import { useEffect, useState } from 'react'
import { supabase } from '@trainer-log/shared/lib/supabase'
import { BodyTiles, BodyChart, BodyLegend, SERIES_MAIN } from '../../components/BodyComp'

export default function MemberBodyCompCard({ memberId }) {
  const [rows, setRows] = useState([])
  useEffect(() => {
    supabase.from('body_compositions').select('measured_on,weight,muscle_kg,fat_pct,bmr,visceral_fat')
      .eq('member_id', memberId).order('measured_on', { ascending: true })
      .then(({ data }) => setRows(data || []))
  }, [memberId])

  if (!rows.length) return null
  const first = rows[0].measured_on
  return (
    <div style={{ background: '#fff', borderRadius: '20px', padding: '18px 16px', marginBottom: '14px', boxShadow: '0 1px 2px rgba(17,24,39,0.04), 0 6px 20px rgba(17,24,39,0.04)' }}>
      <div style={{ fontSize: '16px', fontWeight: 800 }}>내 체성분 변화</div>
      <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '4px', marginBottom: '12px' }}>
        트레이너가 측정해 기록해요 · {Number(first.slice(5, 7))}월 {Number(first.slice(8))}일부터 {rows.length}번 측정
      </div>
      <BodyTiles rows={rows} keys={['weight', 'muscle_kg', 'fat_pct']} tint />
      {rows.some(r => r.bmr != null || r.visceral_fat != null) && (
        <div style={{ marginTop: '8px' }}><BodyTiles rows={rows} keys={['bmr', 'visceral_fat']} tint /></div>
      )}
      {rows.length > 1 && (
        <div style={{ marginTop: '14px' }}>
          <BodyChart rows={rows} series={SERIES_MAIN} />
          <div style={{ marginTop: '8px' }}><BodyLegend series={SERIES_MAIN} /></div>
        </div>
      )}
    </div>
  )
}
