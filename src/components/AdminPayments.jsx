import { useState, useEffect } from 'react'
import { supabase } from '../supabase'

const MONTHS = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月']
const YEAR = new Date().getFullYear()
// 部費の年度タブ：2026年（運用開始）から来年分まで。12月に翌年分を集めるため、来年のタブも常に用意する
const YEARS = Array.from({ length: YEAR + 2 - 2026 }, (_, i) => 2026 + i)

// UTCではなくローカル時間（ベトナム時間）基準で「今日」の日付文字列を作る
const todayLocalStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function AdminPayments({ members }) {
  const [duesByYear, setDuesByYear] = useState({}) // 年ごとの入金データ { 2026: {...}, 2027: {...} }
  const [uniforms, setUniforms] = useState({})
  const [loading, setLoading] = useState(true)
  const [subTab, setSubTab] = useState('dues')
  const [year, setYear] = useState(YEAR)
  const dues = duesByYear[year] || {}
  const duesLoaded = !!duesByYear[year]
  const updateDues = (updater) => setDuesByYear(prev => ({ ...prev, [year]: updater(prev[year] || {}) }))

  useEffect(() => {
    if (members.length > 0) {
      fetchDues(year)
      fetchUniforms()
    }
  }, [members, year])

  const fetchDues = async (targetYear) => {
    const { data } = await supabase.from('dues').select('*').eq('year', targetYear)
    if (data) {
      const map = {}
      data.forEach(d => {
        if (!map[d.member_id]) map[d.member_id] = {}
        map[d.member_id][d.month] = { paid: d.paid, id: d.id }
      })
      setDuesByYear(prev => ({ ...prev, [targetYear]: map }))
    }
    setLoading(false)
  }

  const fetchUniforms = async () => {
    const { data } = await supabase.from('uniforms').select('*')
    if (data) {
      const map = {}
      data.forEach(u => { map[u.member_id] = u })
      setUniforms(map)
    }
  }

  const toggleDues = async (memberId, month) => {
    if (!duesByYear[year]) return // 読み込み前は操作しない（既存の入金済みデータと二重登録になるのを防ぐ）
    const existing = dues[memberId]?.[month]
    if (existing) {
      const newPaid = !existing.paid
      await supabase.from('dues').update({ paid: newPaid, paid_at: newPaid ? todayLocalStr() : null }).eq('id', existing.id)
      updateDues(prev => ({
        ...prev,
        [memberId]: { ...prev[memberId], [month]: { ...existing, paid: newPaid } }
      }))
    } else {
      const { data } = await supabase.from('dues').insert({ member_id: memberId, year, month, paid: true, paid_at: todayLocalStr() }).select().single()
      if (data) {
        updateDues(prev => ({
          ...prev,
          [memberId]: { ...(prev[memberId] || {}), [month]: { paid: true, id: data.id } }
        }))
      }
    }
  }

  // 半年分まとめて入金済みにする（半年払いの運用向け）。既に入金済みの月はそのまま、未入金・記録なしの月だけを更新する
  const markHalfYear = async (m, half) => {
    if (!duesLoaded) return
    const months = half === 'first' ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12]
    const label = half === 'first' ? '1〜6月' : '7〜12月'
    const memberDues = dues[m.id] || {}
    const targets = months.filter(mo => !memberDues[mo]?.paid)
    if (targets.length === 0) return alert(m.name + 'さんの' + year + '年' + label + 'は、すでにすべて入金済みです')
    if (!window.confirm(m.name + 'さんの' + year + '年' + label + '（' + targets.length + 'か月分）を、入金済みにしますか？\n\n※ 間違えた月は、表の月をクリックして個別に戻せます')) return
    const today = todayLocalStr()
    const existingMonths = targets.filter(mo => memberDues[mo])
    const newMonths = targets.filter(mo => !memberDues[mo])
    const doneUpdated = []
    let inserted = []
    let failed = false
    if (existingMonths.length > 0) {
      const ids = existingMonths.map(mo => memberDues[mo].id)
      const { data, error } = await supabase.from('dues').update({ paid: true, paid_at: today }).in('id', ids).select()
      if (error || !data || data.length !== ids.length) failed = true
      else doneUpdated.push(...existingMonths)
    }
    if (newMonths.length > 0) {
      const { data, error } = await supabase.from('dues').insert(newMonths.map(mo => ({ member_id: m.id, year, month: mo, paid: true, paid_at: today }))).select()
      if (error || !data) failed = true
      else inserted = data
    }
    updateDues(prev => {
      const cur = { ...(prev[m.id] || {}) }
      doneUpdated.forEach(mo => { cur[mo] = { ...cur[mo], paid: true } })
      inserted.forEach(r => { cur[r.month] = { paid: true, id: r.id } })
      return { ...prev, [m.id]: cur }
    })
    if (failed) alert('一部の月を保存できませんでした。表を確認して、もう一度お試しください。')
  }

  const toggleUniform = async (memberId, type) => {
    const existing = uniforms[memberId]
    const field = type === 'home' ? 'home_collected' : 'away_collected'
    const dateField = type === 'home' ? 'home_collected_at' : 'away_collected_at'
    const newVal = !existing?.[field]
    const today = todayLocalStr()

    if (existing) {
      await supabase.from('uniforms').update({ [field]: newVal, [dateField]: newVal ? today : null }).eq('member_id', memberId)
      setUniforms(prev => ({ ...prev, [memberId]: { ...prev[memberId], [field]: newVal } }))
    } else {
      const { data } = await supabase.from('uniforms').insert({ member_id: memberId, [field]: true, [dateField]: today }).select().single()
      if (data) setUniforms(prev => ({ ...prev, [memberId]: data }))
    }
  }

  const teamBadge = (team) => (
    <span style={{ background: team === 'u40' ? '#ede8f7' : '#dceeff', color: team === 'u40' ? '#7b5ea7' : '#2a5fa5', fontSize: '10.5px', fontWeight: '700', padding: '2px 7px', borderRadius: '4px' }}>
      {team === 'u40' ? 'U-40' : 'O-40'}
    </span>
  )

  const leftBadge = (m) => m.status === 'left'
    ? <span style={{ marginLeft: '6px', background: '#f0ebe5', color: '#8a7f7a', fontSize: '10px', fontWeight: '700', padding: '1px 6px', borderRadius: '3px' }}>退会</span>
    : null

  const subTabStyle = (t) => ({
    padding: '7px 18px', fontSize: '12.5px', fontWeight: '600', cursor: 'pointer',
    border: 'none', borderBottom: subTab === t ? '2px solid #2a2220' : '2px solid transparent',
    background: 'transparent', color: subTab === t ? '#2a2220' : '#8a7f7a'
  })

  // 退会者は表の最後にまとめる（並びは元の順番のまま）
  const orderedMembers = [...members].sort((a, b) => (a.status === 'left') - (b.status === 'left'))
  // 部費表：退会者は「その年の入金記録がある人」だけ表示（過去の履歴は残す／記録のない退会者は出さない）
  const duesRows = orderedMembers.filter(m => m.status !== 'left' || Object.keys(dues[m.id] || {}).length > 0)
  const hiddenLeftCount = members.length - duesRows.length

  if (loading) return <div style={{ color: '#8a7f7a', fontSize: '13px' }}>読み込み中...</div>

  return (
    <div>
      <div style={{ display: 'flex', gap: '0', marginBottom: '16px', borderBottom: '1px solid #e0dbd5' }}>
        <button style={subTabStyle('dues')} onClick={() => setSubTab('dues')}>💴 部費入金確認（{year}年）</button>
        <button style={subTabStyle('uniforms')} onClick={() => setSubTab('uniforms')}>👕 ユニフォーム代徴収</button>
      </div>

      {/* 部費入金確認 */}
      {subTab === 'dues' && (
        <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
          <div style={{ fontSize: '12px', color: '#8a7f7a', marginBottom: '12px' }}>
            月をクリックして入金済み（緑）↔ 未入金を切替。都度払いの方は「－」表示。「上半期」「下半期」ボタンで、その半年分（6か月）をまとめて入金済みにできます。
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', color: '#8a7f7a', fontWeight: '600' }}>年度</span>
            {YEARS.map(y => (
              <button key={y} onClick={() => setYear(y)}
                style={{ padding: '6px 16px', borderRadius: '6px', fontSize: '13px', fontWeight: '700', cursor: 'pointer', border: y === year ? '1.5px solid #2a2220' : '1.5px solid #e0dbd5', background: y === year ? '#2a2220' : 'white', color: y === year ? '#e8c84a' : '#8a7f7a' }}>
                {y}年
              </button>
            ))}
            {!duesLoaded && <span style={{ fontSize: '12px', color: '#8a7f7a' }}>読み込み中...</span>}
            {duesLoaded && hiddenLeftCount > 0 && <span style={{ fontSize: '11.5px', color: '#8a7f7a', marginLeft: '8px' }}>※ 退会者{hiddenLeftCount}名は、この年の入金記録がないため非表示</span>}
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', minWidth: '900px' }}>
              <thead>
                <tr>
                  <th style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 12px', textAlign: 'left', whiteSpace: 'nowrap', position: 'sticky', left: 0, zIndex: 3 }}>名前</th>
                  <th style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 12px', textAlign: 'left', whiteSpace: 'nowrap' }}>チーム</th>
                  {MONTHS.map(m => (
                    <th key={m} style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 6px', textAlign: 'center', fontSize: '11px', whiteSpace: 'nowrap' }}>{m}</th>
                  ))}
                  <th style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 12px', textAlign: 'left', whiteSpace: 'nowrap' }}>区分</th>
                </tr>
              </thead>
              <tbody>
                {duesRows.map(m => {
                  const memberDues = dues[m.id] || {}
                  const paidCount = Object.values(memberDues).filter(d => d.paid).length
                  return (
                    <tr key={m.id} style={{ borderBottom: '1px solid #f0ebe5', ...(m.status === 'left' ? { opacity: 0.6 } : {}) }}>
                      <td style={{ padding: '9px 12px', fontWeight: '500', whiteSpace: 'nowrap', position: 'sticky', left: 0, zIndex: 1, background: 'white', boxShadow: '2px 0 4px rgba(0,0,0,0.06)' }}>{m.name}{leftBadge(m)}</td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>{teamBadge(m.team)}</td>
                      {Array.from({ length: 12 }, (_, i) => {
                        const month = i + 1
                        const dueInfo = memberDues[month]
                        const paid = dueInfo?.paid || false
                        return (
                          <td key={month} style={{ padding: '3px 3px', textAlign: 'center' }}>
                            {m.dues_type === 'spot' ? (
                              <span style={{ color: '#ccc', fontSize: '11px' }}>－</span>
                            ) : (
                              <div
                                onClick={() => toggleDues(m.id, month)}
                                style={{
                                  width: '30px', height: '24px', borderRadius: '5px', cursor: 'pointer',
                                  margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                  fontSize: '12px', transition: 'all .15s',
                                  background: paid ? '#d4f4e0' : '#f0ebe5',
                                  border: paid ? '1.5px solid #27ae60' : '1.5px solid #e0dbd5',
                                  color: paid ? '#1a7a40' : '#ccc'
                                }}
                              >
                                {paid ? '✓' : ''}
                              </div>
                            )}
                          </td>
                        )
                      })}
                      <td style={{ padding: '9px 12px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span style={{ background: m.dues_type === 'spot' ? '#fff3cd' : '#e8e0d8', color: m.dues_type === 'spot' ? '#856404' : '#8a7f7a', fontSize: '10px', fontWeight: '600', padding: '1px 5px', borderRadius: '3px' }}>
                            {m.dues_type === 'spot' ? '都度' : '月額'}
                          </span>
                          {m.dues_type === 'monthly' && (
                            <><span style={{ fontSize: '10px', color: '#8a7f7a' }}>{paidCount}/12</span><div style={{ display: 'flex', gap: '4px', marginTop: '2px' }}><button onClick={() => markHalfYear(m, 'first')} title="1〜6月をまとめて入金済みにする" style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', border: '1px solid #e0dbd5', background: 'white', color: '#2a2220', cursor: 'pointer', whiteSpace: 'nowrap' }}>上半期</button><button onClick={() => markHalfYear(m, 'second')} title="7〜12月をまとめて入金済みにする" style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', border: '1px solid #e0dbd5', background: 'white', color: '#2a2220', cursor: 'pointer', whiteSpace: 'nowrap' }}>下半期</button></div></>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ユニフォーム代 */}
      {subTab === 'uniforms' && (
        <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
          <div style={{ fontSize: '12px', color: '#8a7f7a', marginBottom: '12px' }}>
            クリックして徴収済み（緑）↔ 未徴収を切替。
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr>
                  {['名前','チーム','ホーム（白）','アウェイ（緑）','状況'].map((h, i) => (
                    <th key={h} style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 12px', textAlign: 'left', fontSize: '12px', whiteSpace: 'nowrap', ...(i === 0 ? { position: 'sticky', left: 0, zIndex: 3 } : {}) }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {orderedMembers.map(m => {
                  const u = uniforms[m.id] || {}
                  const homeOk = u.home_collected || false
                  const awayOk = u.away_collected || false
                  const bothOk = homeOk && awayOk
                  const noneOk = !homeOk && !awayOk
                  return (
                    <tr key={m.id} style={{ borderBottom: '1px solid #f0ebe5', ...(m.status === 'left' ? { opacity: 0.6 } : {}) }}>
                      <td style={{ padding: '9px 12px', fontWeight: '500', whiteSpace: 'nowrap', position: 'sticky', left: 0, zIndex: 1, background: 'white', boxShadow: '2px 0 4px rgba(0,0,0,0.06)' }}>{m.name}{leftBadge(m)}</td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>{teamBadge(m.team)}</td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                        <div onClick={() => toggleUniform(m.id, 'home')}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', padding: '5px 12px', borderRadius: '6px', border: `1.5px solid ${homeOk ? '#27ae60' : '#e0dbd5'}`, background: homeOk ? '#d4f4e0' : '#fafafa', fontSize: '12.5px', fontWeight: '600', color: homeOk ? '#1a7a40' : '#8a7f7a' }}>
                          {homeOk ? '✅ 徴収済' : '⬜ 未徴収'}
                        </div>
                      </td>
                      <td style={{ padding: '9px 12px' }}>
                        <div onClick={() => toggleUniform(m.id, 'away')}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', padding: '5px 12px', borderRadius: '6px', border: `1.5px solid ${awayOk ? '#27ae60' : '#e0dbd5'}`, background: awayOk ? '#d4f4e0' : '#fafafa', fontSize: '12.5px', fontWeight: '600', color: awayOk ? '#1a7a40' : '#8a7f7a' }}>
                          {awayOk ? '✅ 徴収済' : '⬜ 未徴収'}
                        </div>
                      </td>
                      <td style={{ padding: '9px 12px' }}>
                        <span style={{ background: bothOk ? '#d4f4e0' : noneOk ? '#fde8e6' : '#fff3cd', color: bothOk ? '#1a7a40' : noneOk ? '#c0392b' : '#856404', fontSize: '11px', fontWeight: '600', padding: '2px 8px', borderRadius: '4px' }}>
                          {bothOk ? '完了' : noneOk ? '未徴収' : '一部済'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
