import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import { fetchAllRows } from '../fetchAllRows'
import AdminPayments from '../components/AdminPayments'
import AdminMatchLineup from '../components/AdminMatchLineup'
import AdminEquipment from '../components/AdminEquipment'
import AdminEntries from '../components/AdminEntries'
import AdminRoster from '../components/AdminRoster'

const btn = (bg, color, extra = {}) => ({
  padding: '7px 14px', background: bg, color, border: 'none',
  borderRadius: '6px', fontSize: '12.5px', fontWeight: '600', cursor: 'pointer', ...extra
})

const inputStyle = {
  width: '100%', padding: '8px 10px', border: '1.5px solid #e0dbd5',
  borderRadius: '6px', fontSize: '13px', outline: 'none', fontFamily: 'inherit'
}

const labelStyle = {
  fontSize: '11.5px', fontWeight: '600', color: '#8a7f7a', display: 'block', marginBottom: '4px'
}

const RETIRED_NUMBERS = [3, 5] // 永久欠番

// ステータス表示（在籍／休止中／退会）
const statusInfo = (status) => {
  if (status === 'active') return { label: '在籍', bg: '#d4f4e0', color: '#1a7a40' }
  if (status === 'left') return { label: '退会', bg: '#f0ebe5', color: '#8a7f7a' }
  return { label: '休止中', bg: '#fff3cd', color: '#856404' }
}

// UTCではなくローカル時間（ベトナム時間）基準で「今日」の日付文字列を作る
const todayLocalStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const TIME_OPTIONS = []
for (let h = 0; h < 24; h++) {
  for (let m of [0, 30]) {
    TIME_OPTIONS.push(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`)
  }
}

const TimeInput = ({ value, onChange }) => (
  <div>
    <input list="time-options" style={inputStyle} value={value}
      onChange={e => onChange(e.target.value)} placeholder="例：07:00" />
    <datalist id="time-options">
      {TIME_OPTIONS.map(t => <option key={t} value={t} />)}
    </datalist>
  </div>
)

export default function Admin() {
  const [tab, setTab] = useState('schedule')
  const [members, setMembers] = useState([])
  const [events, setEvents] = useState([])
  const [matches, setMatches] = useState([])
  const [masters, setMasters] = useState({ event_type: [], venue: [], meetup_place: [] })
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)

  // Member modal
  const [memberModal, setMemberModal] = useState(false)
  const [editMember, setEditMember] = useState(null)
  const [memberForm, setMemberForm] = useState({
    name: '', name_romaji: '', team: 'u40', position1: 'MF', position2: '',
    birth_year: '', birth_month: '', birth_day: '', joined_at: '', status: 'active', dues_type: 'monthly',
    jersey_home: '', jersey_away: '', email: '', password: '', dual_team: false
  })

  // Event modal
  const [eventModal, setEventModal] = useState(false)
  const [editEvent, setEditEvent] = useState(null)
  const [showAllEvents, setShowAllEvents] = useState(false)
  const [eventForm, setEventForm] = useState({
    title: '', category: 'u40', event_type: '', event_date: '',
    venue: '', kickoff_time: '', end_time: '', meetup_time: '', meetup_place: '', deadline: '', notes: ''
  })

  // Match modal
  const [matchModal, setMatchModal] = useState(false)
  const [editMatch, setEditMatch] = useState(null)
  const [matchForm, setMatchForm] = useState({
    team: 'u40', opponent: '', match_date: '', venue: '',
    home_away: 'home', match_type: '公式戦', score_us: 0, score_them: 0, notes: ''
  })
  const [scorerInputs, setScorerInputs] = useState([{ member_id: '', minute: '', assist_member_id: '' }])

  // SEFA S11 2026（全12クラブの公式順位表・得点ランキングを管理者が手入力）
  const [sefaStandings, setSefaStandings] = useState([])
  const [sefaTopScorers, setSefaTopScorers] = useState([])
  const [standingModal, setStandingModal] = useState(false)
  const [editStanding, setEditStanding] = useState(null)
  const [standingForm, setStandingForm] = useState({ team_name: '', played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, sort_order: 0 })
  const [sefaScorerModal, setSefaScorerModal] = useState(false)
  const [editSefaScorer, setEditSefaScorer] = useState(null)
  const [sefaScorerForm, setSefaScorerForm] = useState({ player_name: '', team_name: '', goals: 0, sort_order: 0 })
  // SEFAのシーズン（秋・春など）。順位表・得点ランキングはシーズンごとに管理する
  const [sefaSeasons, setSefaSeasons] = useState([])
  const [adminSeasonId, setAdminSeasonId] = useState(null)
  const [seasonForm, setSeasonForm] = useState({ title: '', start_date: '', end_date: '' })
  useEffect(() => { fetchSefaSeasons() }, [])

  // Sponsors
  const [sponsors, setSponsors] = useState([])
  const [sponsorModal, setSponsorModal] = useState(false)
  const [editSponsor, setEditSponsor] = useState(null)
  const [sponsorForm, setSponsorForm] = useState({
    name: '', category: 'general', description: '', benefits: '',
    website_url: '', address: '', phone: '', logo_url: '', sort_order: 0, is_active: true
  })
  const [logoUploading, setLogoUploading] = useState(false)
  const [logoUploadError, setLogoUploadError] = useState('')

  // ユニフォームサイズ管理（背番号×カラーごとの現物サイズ。スプレッドシート管理の代替）
  const [jerseySizes, setJerseySizes] = useState([])
  const [sizeModal, setSizeModal] = useState(false)
  const [editSize, setEditSize] = useState(null)
  const [sizeForm, setSizeForm] = useState({ number: '', color: 'home', size: 'M' })

  // 会計（出納帳）
  const [isTreasurer, setIsTreasurer] = useState(false)
  const [isTreasurerAdmin, setIsTreasurerAdmin] = useState(false)
  const [isLineupEditorU40, setIsLineupEditorU40] = useState(false)
  const [isLineupEditorO40, setIsLineupEditorO40] = useState(false)
  const [isEquipmentEditorU40, setIsEquipmentEditorU40] = useState(false)
  const [pendingEntries, setPendingEntries] = useState(0)
  const [canViewContacts, setCanViewContacts] = useState(false) // 連絡先（入部申請・部員情報）を見られる担当か
  const [isEquipmentEditorO40, setIsEquipmentEditorO40] = useState(false)
  const [currentUserId, setCurrentUserId] = useState(null)
  const [wallets, setWallets] = useState([])
  const [transactions, setTransactions] = useState([])
  const [txForm, setTxForm] = useState({ wallet_id: '', date: todayLocalStr(), type: 'income', category: '部費', customCategory: '', amount: '', memo: '' })
  const [txWalletFilter, setTxWalletFilter] = useState('all')
  const [txYear, setTxYear] = useState(parseInt(todayLocalStr().slice(0, 4)))
  const [editingHolderId, setEditingHolderId] = useState(null)
  const [holderNameInput, setHolderNameInput] = useState('')

  // Master
  const [newMasterValue, setNewMasterValue] = useState({ event_type: '', venue: '', meetup_place: '' })

  // Org chart（体制図）
  const [orgChart, setOrgChart] = useState([])
  const [orgModal, setOrgModal] = useState(false)
  const [editOrg, setEditOrg] = useState(null)
  const [orgForm, setOrgForm] = useState({ section: 'club', role_title: '', names: '', member_ids: [], sort_order: 0 })
  const [orgMemberSearch, setOrgMemberSearch] = useState('')

  useEffect(() => { checkAdmin() }, [])

  const checkAdmin = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return }
    setCurrentUserId(user.id)
    const { data } = await supabase.from('profiles').select('role, status, is_treasurer, lineup_editor_u40, lineup_editor_o40').eq('id', user.id).single()
    // 退会者（status=left）は、管理者権限・担当権限が残っていても使えないようにする（安全装置）
    const isRetired = data?.status === 'left'
    if (data?.role === 'admin' && !isRetired) {
      setIsAdmin(true)
      fetchPendingEntries()
      fetchMembers()
      fetchEvents()
      fetchMatches()
      fetchSponsors()
      fetchJerseySizes()
      fetchMasters()
      fetchOrgChart()
      fetchSefaStandings()
      fetchSefaTopScorers()
    }
    if (data?.is_treasurer && !isRetired) {
      setIsTreasurer(true)
      fetchWallets()
      fetchTransactions()
    }
    if (data?.lineup_editor_u40 && !isRetired) setIsLineupEditorU40(true)
    if (data?.lineup_editor_o40 && !isRetired) setIsLineupEditorO40(true)
    // 備品担当フラグは別クエリで取得（列が未作成でも管理者画面全体が使えなくならないようにするため）
    const { data: eq, error: eqErr } = await supabase.from('profiles').select('equipment_editor_u40, equipment_editor_o40').eq('id', user.id).single()
    if (!eqErr && eq && !isRetired) {
      if (eq.equipment_editor_u40) setIsEquipmentEditorU40(true)
      if (eq.equipment_editor_o40) setIsEquipmentEditorO40(true)
    }
    // 連絡先を見られる担当フラグは別クエリで取得（列が未作成でも管理者画面全体が使えなくならないようにするため）
    const { data: cv } = await supabase.from('profiles').select('contacts_viewer').eq('id', user.id).single()
    if (cv?.contacts_viewer && data?.role === 'admin') setCanViewContacts(true)
    if (user.email === 'vespa9304@gmail.com') setIsTreasurerAdmin(true)
    setLoading(false)
  }

  // 入部申請の「承認待ち」件数（タブのバッジ用。テーブル未作成でも画面全体が壊れないよう、エラーは無視）
  const fetchPendingEntries = async () => {
    const { count, error } = await supabase.from('entry_applications').select('id', { count: 'exact', head: true }).eq('status', 'pending')
    if (!error) setPendingEntries(count || 0)
  }

  const fetchMembers = async () => {
    const { data } = await supabase.from('profiles').select('*').order('team').order('name')
    if (data) setMembers([...data].sort((a, b) => (a.status === 'left') - (b.status === 'left'))) // 退会者は末尾にまとめる
  }

  const fetchEvents = async () => {
    const { data } = await supabase.from('events').select('*').order('event_date', { ascending: false })
    if (data) setEvents(data)
  }

  const fetchMatches = async () => {
    const { data } = await supabase.from('matches').select('*').order('match_date', { ascending: false })
    if (data) setMatches(data)
  }

  const fetchSponsors = async () => {
    const { data } = await supabase.from('sponsors').select('*').order('sort_order')
    if (data) setSponsors(data)
  }

  const openAddSponsor = () => {
    setEditSponsor(null)
    setSponsorForm({ name: '', category: 'general', description: '', benefits: '', website_url: '', address: '', phone: '', logo_url: '', sort_order: 0, is_active: true })
    setSponsorModal(true)
  }

  const openEditSponsor = (sp) => {
    setEditSponsor(sp)
    setSponsorForm({ name: sp.name, category: sp.category, description: sp.description || '', benefits: sp.benefits || '', website_url: sp.website_url || '', address: sp.address || '', phone: sp.phone || '', logo_url: sp.logo_url || '', sort_order: sp.sort_order || 0, is_active: sp.is_active })
    setSponsorModal(true)
  }

  const saveSponsor = async () => {
    if (!sponsorForm.name) return alert('企業名は必須です')
    if (editSponsor) {
      await supabase.from('sponsors').update(sponsorForm).eq('id', editSponsor.id)
    } else {
      await supabase.from('sponsors').insert(sponsorForm)
    }
    setSponsorModal(false)
    fetchSponsors()
  }

  const deleteSponsor = async (id) => {
    if (!window.confirm('削除しますか？')) return
    await supabase.from('sponsors').delete().eq('id', id)
    fetchSponsors()
  }

  // ユニフォームサイズ管理
  const fetchJerseySizes = async () => {
    const { data } = await supabase.from('jersey_sizes').select('*').order('number').order('color')
    if (data) setJerseySizes(data)
  }

  const openAddSize = () => {
    setEditSize(null)
    setSizeForm({ number: '', color: 'home', size: 'M' })
    setSizeModal(true)
  }

  const openEditSize = (s) => {
    setEditSize(s)
    setSizeForm({ number: s.number, color: s.color, size: s.size })
    setSizeModal(true)
  }

  const saveSize = async () => {
    if (!sizeForm.number) return alert('背番号は必須です')
    const payload = { number: parseInt(sizeForm.number), color: sizeForm.color, size: sizeForm.size }
    const { error } = editSize
      ? await supabase.from('jersey_sizes').update(payload).eq('id', editSize.id)
      : await supabase.from('jersey_sizes').upsert(payload, { onConflict: 'number,color' })
    if (error) return alert('保存に失敗しました：' + error.message)
    setSizeModal(false)
    fetchJerseySizes()
  }

  const deleteSize = async (id) => {
    if (!window.confirm('削除しますか？')) return
    await supabase.from('jersey_sizes').delete().eq('id', id)
    fetchJerseySizes()
  }

  const sizeFor = (num, color) => jerseySizes.find(s => s.number === num && s.color === color)?.size

  const uploadSponsorLogo = async (file) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { setLogoUploadError('画像ファイルを選んでください'); return }
    if (file.size > 3 * 1024 * 1024) { setLogoUploadError('3MB以下の画像にしてください'); return }
    setLogoUploadError('')
    setLogoUploading(true)
    const ext = file.name.split('.').pop()
    const path = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`
    const { error } = await supabase.storage.from('sponsor-logos').upload(path, file, { upsert: true })
    if (error) {
      setLogoUploadError('アップロードに失敗しました：' + error.message)
      setLogoUploading(false)
      return
    }
    const { data } = supabase.storage.from('sponsor-logos').getPublicUrl(path)
    setSponsorForm(f => ({ ...f, logo_url: data.publicUrl }))
    setLogoUploading(false)
  }

  const fetchOrgChart = async () => {
    const { data } = await supabase.from('org_chart').select('*').order('section').order('sort_order')
    if (data) setOrgChart(data)
  }

  const openAddOrg = (section) => {
    setEditOrg(null)
    const sectionRows = orgChart.filter(o => o.section === (section || 'club'))
    const maxOrder = sectionRows.length > 0 ? Math.max(...sectionRows.map(o => o.sort_order || 0)) : 0
    setOrgForm({ section: section || 'club', role_title: '', names: '', member_ids: [], sort_order: maxOrder + 1 })
    setOrgMemberSearch('')
    setOrgModal(true)
  }

  const openEditOrg = (o) => {
    setEditOrg(o)
    setOrgForm({ section: o.section, role_title: o.role_title, names: o.names || '', member_ids: o.member_ids || [], sort_order: o.sort_order || 0 })
    setOrgMemberSearch('')
    setOrgModal(true)
  }

  const toggleOrgMember = (memberId) => {
    setOrgForm(prev => ({
      ...prev,
      member_ids: prev.member_ids.includes(memberId)
        ? prev.member_ids.filter(id => id !== memberId)
        : [...prev.member_ids, memberId]
    }))
  }

  const saveOrg = async () => {
    if (!orgForm.role_title) return alert('役職名は必須です')
    const payload = { ...orgForm, updated_at: new Date().toISOString() }
    if (editOrg) {
      await supabase.from('org_chart').update(payload).eq('id', editOrg.id)
    } else {
      await supabase.from('org_chart').insert(payload)
    }
    setOrgModal(false)
    fetchOrgChart()
  }

  const deleteOrg = async (id) => {
    if (!window.confirm('削除しますか？')) return
    await supabase.from('org_chart').delete().eq('id', id)
    fetchOrgChart()
  }

  // SEFAシーズンの切替・編集・追加
  const seasonInputStyle = { padding: '6px 8px', border: '1.5px solid #ddd', borderRadius: '6px', fontSize: '13px', fontFamily: "'Noto Sans JP', sans-serif" }

  const selectAdminSeason = (id, list) => {
    const s = (list || sefaSeasons).find(x => x.id === id)
    setAdminSeasonId(id)
    if (s) setSeasonForm({ title: s.title, start_date: s.start_date, end_date: s.end_date || '' })
  }

  const fetchSefaSeasons = async (keepId) => {
    const { data } = await supabase.from('sefa_seasons').select('*').order('start_date', { ascending: false })
    if (data) {
      setSefaSeasons(data)
      const target = data.find(x => x.id === keepId) || data[0]
      if (target) selectAdminSeason(target.id, data)
    }
  }

  const saveSefaSeason = async () => {
    if (!adminSeasonId) return
    if (!seasonForm.title || !seasonForm.start_date) return alert('名前と開始日は必須です')
    const { error } = await supabase.from('sefa_seasons').update({
      title: seasonForm.title,
      start_date: seasonForm.start_date,
      end_date: seasonForm.end_date || null,
    }).eq('id', adminSeasonId)
    if (error) return alert('保存に失敗しました: ' + error.message)
    fetchSefaSeasons(adminSeasonId)
  }

  const addSefaSeason = async () => {
    const title = window.prompt('新しいシーズンの名前（例: SEFA 11s Autumn 2027）')
    if (!title) return
    const start = window.prompt('開始日（例: 2027-09-18）')
    if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return alert('開始日は 2027-09-18 の形式で入力してください')
    const { data, error } = await supabase.from('sefa_seasons').insert({ code: 'season-' + start, title, start_date: start }).select().single()
    if (error) return alert('追加に失敗しました: ' + error.message)
    fetchSefaSeasons(data.id)
  }

  const adminSeason = sefaSeasons.find(x => x.id === adminSeasonId) || null
  const adminStandings = adminSeason ? sefaStandings.filter(s => s.season_id === adminSeason.id) : sefaStandings
  const adminTopScorers = adminSeason ? sefaTopScorers.filter(s => s.season_id === adminSeason.id) : sefaTopScorers

  // SEFA 順位表（選んでいるシーズン分）
  const fetchSefaStandings = async () => {
    const { data } = await supabase.from('sefa_standings').select('*').order('sort_order')
    if (data) setSefaStandings(data)
  }

  const openAddStanding = () => {
    setEditStanding(null)
    const maxOrder = adminStandings.length > 0 ? Math.max(...adminStandings.map(s => s.sort_order || 0)) : 0
    setStandingForm({ team_name: '', played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, sort_order: maxOrder + 1 })
    setStandingModal(true)
  }

  const openEditStanding = (s) => {
    setEditStanding(s)
    setStandingForm({ team_name: s.team_name, played: s.played, won: s.won, drawn: s.drawn, lost: s.lost, gf: s.gf, ga: s.ga, sort_order: s.sort_order })
    setStandingModal(true)
  }

  const saveStanding = async () => {
    if (!standingForm.team_name) return alert('チーム名は必須です')
    const payload = {
      team_name: standingForm.team_name,
      played: parseInt(standingForm.played) || 0,
      won: parseInt(standingForm.won) || 0,
      drawn: parseInt(standingForm.drawn) || 0,
      lost: parseInt(standingForm.lost) || 0,
      gf: parseInt(standingForm.gf) || 0,
      ga: parseInt(standingForm.ga) || 0,
      sort_order: parseInt(standingForm.sort_order) || 0,
      updated_at: new Date().toISOString(),
    }
    if (editStanding) {
      await supabase.from('sefa_standings').update(payload).eq('id', editStanding.id)
    } else {
      await supabase.from('sefa_standings').insert({ ...payload, season_id: adminSeasonId })
    }
    setStandingModal(false)
    fetchSefaStandings()
  }

  const deleteStanding = async (id) => {
    if (!window.confirm('削除しますか？')) return
    await supabase.from('sefa_standings').delete().eq('id', id)
    fetchSefaStandings()
  }

  // SEFA S11 2026 得点ランキング
  const fetchSefaTopScorers = async () => {
    const { data } = await supabase.from('sefa_top_scorers').select('*').order('sort_order')
    if (data) setSefaTopScorers(data)
  }

  const openAddSefaScorer = () => {
    setEditSefaScorer(null)
    const maxOrder = adminTopScorers.length > 0 ? Math.max(...adminTopScorers.map(s => s.sort_order || 0)) : 0
    setSefaScorerForm({ player_name: '', team_name: '', goals: 0, sort_order: maxOrder + 1 })
    setSefaScorerModal(true)
  }

  const openEditSefaScorer = (s) => {
    setEditSefaScorer(s)
    setSefaScorerForm({ player_name: s.player_name, team_name: s.team_name, goals: s.goals, sort_order: s.sort_order })
    setSefaScorerModal(true)
  }

  const saveSefaScorer = async () => {
    if (!sefaScorerForm.player_name) return alert('選手名は必須です')
    const payload = {
      player_name: sefaScorerForm.player_name,
      team_name: sefaScorerForm.team_name,
      goals: parseInt(sefaScorerForm.goals) || 0,
      sort_order: parseInt(sefaScorerForm.sort_order) || 0,
      updated_at: new Date().toISOString(),
    }
    if (editSefaScorer) {
      await supabase.from('sefa_top_scorers').update(payload).eq('id', editSefaScorer.id)
    } else {
      await supabase.from('sefa_top_scorers').insert({ ...payload, season_id: adminSeasonId })
    }
    setSefaScorerModal(false)
    fetchSefaTopScorers()
  }

  const deleteSefaScorer = async (id) => {
    if (!window.confirm('削除しますか？')) return
    await supabase.from('sefa_top_scorers').delete().eq('id', id)
    fetchSefaTopScorers()
  }

  const fetchMasters = async () => {
    const { data } = await supabase.from('masters').select('*').order('sort_order')
    if (data) {
      setMasters({
        event_type: data.filter(d => d.category === 'event_type'),
        venue: data.filter(d => d.category === 'venue'),
        meetup_place: data.filter(d => d.category === 'meetup_place'),
      })
    }
  }

  const addMaster = async (category) => {
    const value = newMasterValue[category].trim()
    if (!value) return
    const maxOrder = masters[category].length > 0 ? Math.max(...masters[category].map(m => m.sort_order)) : 0
    await supabase.from('masters').insert({ category, value, sort_order: maxOrder + 1 })
    setNewMasterValue({ ...newMasterValue, [category]: '' })
    fetchMasters()
  }

  const deleteMaster = async (id) => {
    if (!window.confirm('削除しますか？')) return
    await supabase.from('masters').delete().eq('id', id)
    fetchMasters()
  }

  // 会計（出納帳）
  const fetchWallets = async () => {
    const { data } = await supabase.from('wallets').select('*').order('sort_order')
    if (data) setWallets(data)
  }

  const fetchTransactions = async () => {
    const { data } = await fetchAllRows('accounting_transactions', '*', q => q.order('date', { ascending: false }).order('created_at', { ascending: false }))
    if (data) setTransactions(data)
  }

  const INCOME_CATEGORIES = ['部費', 'ユニフォーム代', 'その他（自由入力）']
  const EXPENSE_CATEGORIES = ['グランド代', 'ストリーミング代', 'タクシー代', '雑費', 'その他（自由入力）']

  const fmtVND = (n) => Math.round(n || 0).toLocaleString('ja-JP') + ' ₫'

  const walletBalance = (walletId) => {
    const w = wallets.find(w => w.id === walletId)
    if (!w) return 0
    const sum = transactions.filter(t => t.wallet_id === walletId)
      .reduce((s, t) => s + (t.type === 'income' ? Number(t.amount) : -Number(t.amount)), 0)
    return Number(w.starting_balance) + sum
  }

  const totalBalance = () => wallets.reduce((s, w) => s + walletBalance(w.id), 0)

  // 会計の年度切替（一覧と収支は選んだ年だけ。財布の残高は全期間の累計のまま）
  const thisTxYear = parseInt(todayLocalStr().slice(0, 4))
  const txYears = Array.from(new Set([thisTxYear, ...transactions.map(t => parseInt((t.date || '').slice(0, 4))).filter(y => y > 2000)])).sort((a, b) => b - a)
  const walletTx = transactions.filter(t => txWalletFilter === 'all' || t.wallet_id === txWalletFilter)
  const shownTx = walletTx.filter(t => txYear === 'all' || (t.date || '').slice(0, 4) === String(txYear))
  const sumTx = (list, type) => list.filter(t => t.type === type).reduce((s, t) => s + Number(t.amount), 0)
  const txIncome = sumTx(shownTx, 'income')
  const txExpense = sumTx(shownTx, 'expense')
  const priorTx = txYear === 'all' ? [] : walletTx.filter(t => (t.date || '').slice(0, 4) < String(txYear))
  const txOpening = wallets.filter(w => txWalletFilter === 'all' || w.id === txWalletFilter).reduce((s, w) => s + Number(w.starting_balance), 0) + sumTx(priorTx, 'income') - sumTx(priorTx, 'expense')

  const openHolderEdit = (w) => { setEditingHolderId(w.id); setHolderNameInput(w.holder_name) }

  const saveHolderName = async (walletId) => {
    if (!holderNameInput.trim()) return
    await supabase.from('wallets').update({ holder_name: holderNameInput.trim() }).eq('id', walletId)
    setEditingHolderId(null)
    fetchWallets()
  }

  const saveTransaction = async () => {
    if (!txForm.wallet_id) return alert('財布を選択してください')
    if (!txForm.date) return alert('日付を入力してください')
    const amount = parseFloat(txForm.amount)
    if (!amount || amount <= 0) return alert('金額を正しく入力してください')
    const category = txForm.category === 'その他（自由入力）' ? (txForm.customCategory.trim() || 'その他') : txForm.category
    const { data: { user } } = await supabase.auth.getUser()
    await supabase.from('accounting_transactions').insert({
      wallet_id: txForm.wallet_id, date: txForm.date, type: txForm.type, category, amount, memo: txForm.memo || null, created_by: user.id
    })
    setTxForm({ wallet_id: txForm.wallet_id, date: txForm.date, type: 'income', category: '部費', customCategory: '', amount: '', memo: '' })
    // 記帳した取引が一覧に出るように、その取引の年に切り替える
    setTxYear(y => y === 'all' ? y : parseInt(txForm.date.slice(0, 4)))
    fetchTransactions()
  }

  const deleteTransaction = async (id) => {
    if (!window.confirm('この取引を削除しますか？')) return
    await supabase.from('accounting_transactions').delete().eq('id', id)
    fetchTransactions()
  }

  const toggleTreasurer = async (memberId, newVal) => {
    await supabase.from('profiles').update({ is_treasurer: newVal }).eq('id', memberId)
    fetchMembers()
  }

  const toggleLineupEditor = async (memberId, team, newVal) => {
    const col = team === 'u40' ? 'lineup_editor_u40' : 'lineup_editor_o40'
    await supabase.from('profiles').update({ [col]: newVal }).eq('id', memberId)
    fetchMembers()
  }

  const toggleEquipmentEditor = async (memberId, team, newVal) => {
    const col = team === 'u40' ? 'equipment_editor_u40' : 'equipment_editor_o40'
    const { error } = await supabase.from('profiles').update({ [col]: newVal }).eq('id', memberId)
    if (error) window.alert('権限の変更に失敗しました：' + error.message)
    fetchMembers()
  }

  // 管理者権限の付与・解除（芦田のみ操作可）
  const toggleAdminRole = async (memberId, makeAdmin) => {
    if (!window.confirm(makeAdmin ? 'この人を管理者にしますか？' : 'この人の管理者権限を外しますか？（会計担当権限も同時に外れます）')) return
    await supabase.from('profiles').update({ role: makeAdmin ? 'admin' : 'member', ...(makeAdmin ? {} : { is_treasurer: false }) }).eq('id', memberId)
    fetchMembers()
  }

  // Member CRUD
  const openAddMember = () => {
    setEditMember(null)
    setMemberForm({ name: '', name_romaji: '', team: 'u40', position1: 'MF', position2: '', birth_year: '', birth_month: '', birth_day: '', joined_at: '', status: 'active', dues_type: 'monthly', jersey_home: '', jersey_away: '', email: '', password: '', dual_team: false })
    setMemberModal(true)
  }

  const openEditMember = (m) => {
    setEditMember(m)
    setMemberForm({ name: m.name || '', name_romaji: m.name_romaji || '', team: m.team || 'u40', position1: m.position1 || 'MF', position2: m.position2 || '', birth_year: m.birth_year || '', birth_month: m.birth_month || '', birth_day: m.birth_day || '', joined_at: m.joined_at || '', status: m.status || 'active', dues_type: m.dues_type || 'monthly', jersey_home: m.jersey_home || '', jersey_away: m.jersey_away || '', email: '', password: '', dual_team: m.dual_team || false })
    setMemberModal(true)
  }

  const saveMember = async () => {
    if (!memberForm.name) return alert('氏名は必須です')
    const jerseyHome = memberForm.jersey_home ? parseInt(memberForm.jersey_home) : null
    const jerseyAway = memberForm.jersey_away ? parseInt(memberForm.jersey_away) : null
    // 念のため保存時にも重複・永久欠番チェック（同時編集などのすり抜け対策）
    if (jerseyHome && RETIRED_NUMBERS.includes(jerseyHome)) return alert(`Home #${jerseyHome} は永久欠番のため使用できません`)
    if (jerseyAway && RETIRED_NUMBERS.includes(jerseyAway)) return alert(`Away #${jerseyAway} は永久欠番のため使用できません`)
    // 退会済みメンバーの番号は空き扱いにする
    if (jerseyHome && members.some(m => m.jersey_home === jerseyHome && m.status !== 'left' && (!editMember || m.id !== editMember.id))) {
      return alert(`Home #${jerseyHome} は既に他のメンバーが使用中です`)
    }
    if (jerseyAway && members.some(m => m.jersey_away === jerseyAway && m.status !== 'left' && (!editMember || m.id !== editMember.id))) {
      return alert(`Away #${jerseyAway} は既に他のメンバーが使用中です`)
    }
    const profileData = {
      name: memberForm.name, name_romaji: memberForm.name_romaji || null, team: memberForm.team, position1: memberForm.position1,
      position2: memberForm.position2 || null,
      birth_year: memberForm.birth_year ? parseInt(memberForm.birth_year) : null,
      birth_month: memberForm.birth_month ? parseInt(memberForm.birth_month) : null,
      birth_day: memberForm.birth_day ? parseInt(memberForm.birth_day) : null,
      joined_at: memberForm.joined_at || null, status: memberForm.status, dues_type: memberForm.dues_type,
      jersey_home: jerseyHome,
      jersey_away: jerseyAway,
      dual_team: !!memberForm.dual_team,
    }
    if (editMember) {
      const retiring = editMember.status !== 'left' && memberForm.status === 'left'
      if (retiring && editMember.id === currentUserId) return alert('自分自身は退会にできません')
      const { error: updateError } = await supabase.from('profiles').update(retiring ? { ...profileData, ...RETIRE_RESET } : profileData).eq('id', editMember.id)
      if (updateError) return alert('保存に失敗しました: ' + updateError.message)
    } else {
      if (!memberForm.email || !memberForm.password) return alert('新規追加にはメールとパスワードが必要です')
      // ユーザー作成はブラウザから直接できない（anonキーには管理者権限がないため）ので、
      // サーバー側（/api/create-member）経由でservice_roleキーを使って作成する
      const { data: { session } } = await supabase.auth.getSession()
      let result
      try {
        const res = await fetch('/api/create-member', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
          body: JSON.stringify({ email: memberForm.email, password: memberForm.password }),
        })
        result = await res.json()
        if (!res.ok) return alert('ユーザー作成エラー: ' + (result.error || `HTTP ${res.status}`))
      } catch (e) {
        return alert('ユーザー作成エラー: サーバーに接続できませんでした（' + e.message + '）')
      }
      // 認証ユーザー作成時にDB側のトリガーでprofiles行が自動生成されるケースがあるため、
      // insertではなくupsertで（あれば更新・なければ新規作成）確実に反映する
      const { error: insertError } = await supabase.from('profiles').upsert({ ...profileData, id: result.id })
      if (insertError) return alert('保存に失敗しました: ' + insertError.message)
    }
    setMemberModal(false)
    fetchMembers()
  }

  // 退会時に外す権限（管理者・会計・試合メンバー編成・備品担当）
  const RETIRE_RESET = { role: 'member', is_treasurer: false, lineup_editor_u40: false, lineup_editor_o40: false, equipment_editor_u40: false, equipment_editor_o40: false }

  // 退会処理／在籍への復帰（プロフィールやログインアカウントは削除せず、過去の試合結果・出席記録・部費記録などはすべて保持したまま一覧から外す）
  const toggleMemberStatus = async (m) => {
    if (m.status === 'left') {
      const { error } = await supabase.from('profiles').update({ status: 'active' }).eq('id', m.id)
      if (error) return alert('復帰処理に失敗しました: ' + error.message)
    } else {
      if (m.id === currentUserId) return alert('自分自身は退会処理できません')
      if (!window.confirm(`${m.name}さんを退会処理しますか？\n\n・ログインアカウントやプロフィールは削除されません\n・過去の試合結果・出席記録・部費記録などはすべて保持されます\n・メンバー一覧には表示されなくなります（管理者画面ではいつでも「在籍」に戻せます）\n・使用していた背番号は他のメンバーが選択できるようになります\n・管理者権限・担当権限（会計／編成／備品）は外れます（復帰しても自動では戻りません）`)) return
      const { error } = await supabase.from('profiles').update({ status: 'left', ...RETIRE_RESET }).eq('id', m.id)
      if (error) return alert('退会処理に失敗しました: ' + error.message)
    }
    fetchMembers()
  }

  // Event CRUD
  const openAddEvent = () => {
    setEditEvent(null)
    setEventForm({ title: '', category: 'u40', event_type: '', event_date: '', venue: '', kickoff_time: '', end_time: '', meetup_time: '', meetup_place: '', deadline: '', notes: '' })
    setEventModal(true)
  }

  const openEditEvent = (ev) => {
    setEditEvent(ev)
    setEventForm({ title: ev.title || '', category: ev.category || 'u40', event_type: ev.event_type || '', event_date: ev.event_date || '', venue: ev.venue || '', kickoff_time: ev.kickoff_time ? ev.kickoff_time.slice(0,5) : '', end_time: ev.end_time ? ev.end_time.slice(0,5) : '', meetup_time: ev.meetup_time ? ev.meetup_time.slice(0,5) : '', meetup_place: ev.meetup_place || '', deadline: ev.deadline || '', notes: ev.notes || '' })
    setEventModal(true)
  }

  const saveEvent = async () => {
    if (!eventForm.title || !eventForm.event_date) return alert('タイトルと日付は必須です')
    const { data: { user } } = await supabase.auth.getUser()
    const payload = { ...eventForm, kickoff_time: eventForm.kickoff_time || null, end_time: eventForm.end_time || null, meetup_time: eventForm.meetup_time || null, deadline: eventForm.deadline || null }
    if (editEvent) {
      await supabase.from('events').update(payload).eq('id', editEvent.id)
    } else {
      await supabase.from('events').insert({ ...payload, created_by: user.id })
    }
    setEventModal(false)
    setEditEvent(null)
    fetchEvents()
  }

  const deleteEvent = async (id) => {
    if (!window.confirm('削除しますか？')) return
    await supabase.from('events').delete().eq('id', id)
    fetchEvents()
  }

  // Match CRUD
  const openAddMatch = () => {
    setEditMatch(null)
    setMatchForm({ event_id: '', team: 'u40', opponent: '', match_date: '', venue: '', home_away: 'home', match_type: '公式戦', score_us: 0, score_them: 0, notes: '' })
    setScorerInputs([{ member_id: '', minute: '', assist_member_id: '' }])
    setMatchModal(true)
  }

  const openEditMatch = async (m) => {
    setEditMatch(m)
    setMatchForm({ event_id: m.event_id || '', team: m.team, opponent: m.opponent, match_date: m.match_date, venue: m.venue || '', home_away: m.home_away, match_type: m.match_type, score_us: m.score_us, score_them: m.score_them, notes: m.notes || '' })
    const { data: g } = await supabase.from('goals').select('*').eq('match_id', m.id)
    setScorerInputs(g && g.length > 0 ? g.map(goal => ({ member_id: goal.member_id, minute: goal.minute || '', assist_member_id: goal.assist_member_id || '' })) : [{ member_id: '', minute: '', assist_member_id: '' }])
    setMatchModal(true)
  }

  // 過去（当日含む）の試合系イベント（スケジュールから試合結果を選べるように）
  // 試合ではないイベント種別だけを除外する方式（種別マスタが増えても対応不要）
  const NON_MATCH_EVENT_TYPES = ['ゴルフコンペ', 'トレーニング', 'ミーティング', '送別会／歓迎会']
  const matchEvents = events
    .filter(ev => !NON_MATCH_EVENT_TYPES.includes(ev.event_type) && ev.event_date <= todayLocalStr())
    .sort((a, b) => b.event_date.localeCompare(a.event_date))

  const onSelectEvent = (eventId) => {
    const ev = events.find(e => e.id === eventId)
    if (ev) {
      setMatchForm(prev => ({
        ...prev,
        event_id: ev.id,
        team: ev.category === 'joint' ? prev.team : ev.category,
        match_date: ev.event_date,
        venue: ev.venue || '',
        match_type: ev.event_type || '公式戦',
      }))
    } else {
      setMatchForm(prev => ({ ...prev, event_id: '' }))
    }
  }

  const saveMatch = async () => {
    if (!matchForm.opponent || !matchForm.match_date) return alert('相手チームと日付は必須です')
    const { data: { user } } = await supabase.auth.getUser()
    let matchId
    const payload = {
      ...matchForm,
      event_id: matchForm.event_id || null,
      score_us: parseInt(matchForm.score_us),
      score_them: parseInt(matchForm.score_them)
    }
    if (editMatch) {
      await supabase.from('matches').update(payload).eq('id', editMatch.id)
      matchId = editMatch.id
      await supabase.from('goals').delete().eq('match_id', matchId)
    } else {
      const { data } = await supabase.from('matches').insert({ ...payload, created_by: user.id }).select().single()
      matchId = data.id
    }
    const validGoals = scorerInputs.filter(s => s.member_id).map(s => ({ match_id: matchId, member_id: s.member_id, minute: s.minute ? parseInt(s.minute) : null, assist_member_id: s.assist_member_id || null }))
    if (validGoals.length > 0) await supabase.from('goals').insert(validGoals)
    setMatchModal(false)
    setEditMatch(null)
    fetchMatches()
  }

  const deleteMatch = async (id) => {
    if (!window.confirm('削除しますか？')) return
    await supabase.from('goals').delete().eq('match_id', id)
    await supabase.from('matches').delete().eq('id', id)
    fetchMatches()
  }

  const addScorer = () => setScorerInputs([...scorerInputs, { member_id: '', minute: '', assist_member_id: '' }])
  const removeScorer = (i) => setScorerInputs(scorerInputs.filter((_, idx) => idx !== i))
  const updateScorer = (i, field, value) => setScorerInputs(scorerInputs.map((s, idx) => idx === i ? { ...s, [field]: value } : s))
  // 得点者・アシスト選手候補：メインチームが一致する選手 ＋ 兼務フラグが立っている選手（他チーム所属でも選択可）
  const scorerCandidates = (team) => members
    .filter(m => (m.team === team || m.dual_team) && (m.status !== 'left' || scorerInputs.some(s => s.member_id === m.id || s.assist_member_id === m.id)))
    .sort((a, b) => (a.team === team ? 0 : 1) - (b.team === team ? 0 : 1))

  const teamBadge = (team) => (
    <span style={{ background: team === 'u40' ? '#ede8f7' : '#dceeff', color: team === 'u40' ? '#7b5ea7' : '#2a5fa5', fontSize: '10.5px', fontWeight: '700', padding: '2px 7px', borderRadius: '4px' }}>
      {team === 'u40' ? 'U-40' : 'O-40'}
    </span>
  )

  const catLabel = (cat) => {
    if (cat === 'u40') return <span style={{ background: '#ede8f7', color: '#7b5ea7', fontSize: '10px', fontWeight: '700', padding: '2px 6px', borderRadius: '4px' }}>U-40</span>
    if (cat === 'o40') return <span style={{ background: '#dceeff', color: '#2a5fa5', fontSize: '10px', fontWeight: '700', padding: '2px 6px', borderRadius: '4px' }}>O-40</span>
    return <span style={{ background: '#fef3e2', color: '#e8a020', fontSize: '10px', fontWeight: '700', padding: '2px 6px', borderRadius: '4px' }}>合同</span>
  }

  const resultTag = (m) => {
    if (m.score_us > m.score_them) return <span style={{ background: '#d4f4e0', color: '#1a7a40', fontSize: '10px', fontWeight: '700', padding: '2px 7px', borderRadius: '4px' }}>WIN</span>
    if (m.score_us === m.score_them) return <span style={{ background: '#e8eaf6', color: '#3949ab', fontSize: '10px', fontWeight: '700', padding: '2px 7px', borderRadius: '4px' }}>DRAW</span>
    return <span style={{ background: '#fde8e6', color: '#c0392b', fontSize: '10px', fontWeight: '700', padding: '2px 7px', borderRadius: '4px' }}>LOSS</span>
  }

  const TABS = [
    ['schedule', '📅 スケジュール'],
    ['members', '👥 メンバー'],
    ...(canViewContacts ? [['entries', pendingEntries > 0 ? `\u{1F4DD} 入部申請（${pendingEntries}）` : '\u{1F4DD} 入部申請']] : []),
    ['matches', '🏆 試合結果'],
    ['sefa', '⚽ SEFA'],
    ['payments', '💴 部費'],
    ['jersey', '👕 背番号'],
    ['sponsors', '🤝 協賛'],
    ['orgchart', '🧑‍🤝‍🧑 体制図'],
    ...((isLineupEditorU40 || isLineupEditorO40) ? [['lineup', '🎽 試合メンバー']] : []),
    ...(isTreasurer ? [['accounting', '💰 会計']] : []),
    ...((isEquipmentEditorU40 || isEquipmentEditorO40 || isTreasurerAdmin) ? [['equipment', '🧰 備品管理']] : []),
    ['master', '⚙️ マスタ'],
    ...(isTreasurerAdmin ? [['roster', '📇 部員情報']] : []),
  ]

  const adminTabStyle = (t) => ({
    flex: '0 0 auto', minWidth: '92px', padding: '10px 10px', textAlign: 'center', fontSize: '11.5px', fontWeight: '600',
    cursor: 'pointer', color: tab === t ? '#e8c84a' : '#8a7f7a',
    background: tab === t ? '#2a2220' : 'white', transition: 'all .15s',
    borderRight: '1.5px solid #e0dbd5', whiteSpace: 'nowrap'
  })

  // マスタ名変更時に、登録済みデータ（スケジュール・試合結果）の旧名称も新名称へ連動更新する対象
  const MASTER_CASCADE = {
    event_type: [['events', 'event_type'], ['matches', 'match_type']],
    venue: [['events', 'venue'], ['matches', 'venue']],
    meetup_place: [['events', 'meetup_place']],
  }
  // コード内で名称を直接参照している種別（名前を変えると該当画面の表示条件に影響しうる）
  const MASTER_HARDCODED_EVENT_TYPES = ['公式戦', 'リーグ戦', 'SEFA 11S', 'フレンドリー', 'カップ戦', '遠征']

  const MasterSection = ({ category, title }) => {
    const [inputVal, setInputVal] = useState('')
    const [editingId, setEditingId] = useState(null)
    const [editVal, setEditVal] = useState('')
    const [busy, setBusy] = useState(false)
    const [inputUrl, setInputUrl] = useState('')
    const [editUrl, setEditUrl] = useState('')
    const isVenue = category === 'venue' // 場所マスタのみ、Googleマップのリンクを持てる
    const isHttpUrl = (u) => /^https?:\/\//i.test(u || '')
    const list = masters[category]

    const handleAdd = async () => {
      const value = inputVal.trim()
      if (!value) return
      const maxOrder = list.length > 0 ? Math.max(...list.map(m => m.sort_order || 0)) : 0
      const url = inputUrl.trim()
      if (isVenue && url && !isHttpUrl(url)) {
        window.alert('Googleマップのリンクは https:// で始まるURLを入力してください')
        return
      }
      const { error } = await supabase.from('masters').insert({ category, value, sort_order: maxOrder + 1, ...(isVenue && url ? { map_url: url } : {}) })
      if (error) { window.alert('追加に失敗しました：' + error.message); return }
      setInputVal('')
      setInputUrl('')
      fetchMasters()
    }

    // 並び替え：表示順に 1,2,3... と振り直す（既存の sort_order に重複・欠番があっても確実に入れ替わる）
    const handleMove = async (index, dir) => {
      const target = index + dir
      if (busy || target < 0 || target >= list.length) return
      setBusy(true)
      const next = [...list]
      ;[next[index], next[target]] = [next[target], next[index]]
      const results = await Promise.all(
        next.map((m, i) => (m.sort_order === i + 1
          ? Promise.resolve({ error: null })
          : supabase.from('masters').update({ sort_order: i + 1 }).eq('id', m.id)))
      )
      const failed = results.find(r => r.error)
      if (failed) window.alert('並び替えの保存に失敗しました：' + failed.error.message)
      await fetchMasters()
      setBusy(false)
    }

    const startEdit = (m) => { setEditingId(m.id); setEditVal(m.value); setEditUrl(m.map_url || '') }
    const cancelEdit = () => { setEditingId(null); setEditVal(''); setEditUrl('') }

    // 名前変更：マスタ本体を更新したうえで、登録済みデータの旧名称も新名称へ更新する
    const handleRename = async (m) => {
      const newValue = editVal.trim()
      const newUrl = editUrl.trim()
      const nameChanged = !!newValue && newValue !== m.value
      const urlChanged = isVenue && newUrl !== (m.map_url || '')
      if (!newValue || (!nameChanged && !urlChanged)) { cancelEdit(); return }
      if (urlChanged && newUrl && !isHttpUrl(newUrl)) {
        window.alert('Googleマップのリンクは https:// で始まるURLを入力してください')
        return
      }
      if (nameChanged && list.some(x => x.id !== m.id && x.value === newValue)) {
        window.alert('同じ名前の項目がすでにあります：' + newValue)
        return
      }
      const cascade = nameChanged ? (MASTER_CASCADE[category] || []) : []
      let msg = `「${m.value}」を「${newValue}」に変更します。\n登録済みのスケジュール・試合結果で使われている「${m.value}」も、すべて「${newValue}」に更新されます。`
      if (category === 'event_type' && MASTER_HARDCODED_EVENT_TYPES.includes(m.value)) {
        msg += `\n\n⚠️「${m.value}」はサイトの一部画面（SEFAページ・試合結果の種別など）が名称で直接参照している種別です。名前を変えると、それらの画面の表示に影響する場合があります。本当に変更しますか？`
      }
      if (nameChanged && !window.confirm(msg)) return
      setBusy(true)
      const patch = {}
      if (nameChanged) patch.value = newValue
      if (urlChanged) patch.map_url = newUrl || null
      const { error } = await supabase.from('masters').update(patch).eq('id', m.id)
      if (error) {
        window.alert('保存に失敗しました：' + error.message + (urlChanged ? '\n（地図リンクの保存には、先にデータベースの準備〔SQL〕が必要です）' : ''))
        setBusy(false)
        return
      }
      const errors = []
      for (const [table, column] of cascade) {
        const { error: e } = await supabase.from(table).update({ [column]: newValue }).eq(column, m.value)
        if (e) errors.push(`${table}.${column}: ${e.message}`)
      }
      if (errors.length > 0) {
        window.alert('マスタ名は変更されましたが、登録済みデータの更新で一部エラーが出ました。\n' + errors.join('\n') + '\n\nお手数ですが、この内容を開発担当に伝えてください。')
      }
      cancelEdit()
      await fetchMasters()
      fetchEvents()
      fetchMatches()
      setBusy(false)
    }

    const arrowBtn = (disabled) => btn(disabled ? '#e0dbd5' : '#2a2220', disabled ? '#b0a8a2' : '#e8c84a', { padding: '3px 8px', fontSize: '11px', cursor: disabled ? 'default' : 'pointer' })

    return (
      <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
        <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#2a2220', marginBottom: '12px' }}>{title}</div>
        {list.map((m, i) => (
          <div key={m.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', padding: '10px 0', borderBottom: '1px solid #f0ebe5', fontSize: '13px' }}>
            {editingId === m.id ? (
              <>
                <input style={{ ...inputStyle, flex: '1 1 100%', minWidth: 0 }} value={editVal} autoFocus
                  onChange={e => setEditVal(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleRename(m); if (e.key === 'Escape') cancelEdit() }} />
                {isVenue && (
                  <input style={{ ...inputStyle, flex: '1 1 100%', minWidth: 0 }} value={editUrl}
                    onChange={e => setEditUrl(e.target.value)}
                    placeholder="Googleマップのリンク（任意）例：https://maps.app.goo.gl/..."
                    onKeyDown={e => { if (e.key === 'Enter') handleRename(m); if (e.key === 'Escape') cancelEdit() }} />
                )}
                <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                  <button disabled={busy} style={btn('#e8c84a', '#2a2220', { padding: '3px 9px', fontSize: '11px' })} onClick={() => handleRename(m)}>保存</button>
                  <button disabled={busy} style={btn('#e0dbd5', '#2a2220', { padding: '3px 9px', fontSize: '11px' })} onClick={cancelEdit}>キャンセル</button>
                </div>
              </>
            ) : (
              <>
                <div style={{ flex: '1 1 100%', minWidth: 0 }}>
                  <span style={{ wordBreak: 'break-word', lineHeight: 1.5 }}>{m.value}</span>
                  {isVenue && (isHttpUrl(m.map_url)
                    ? <div style={{ fontSize: '11px', marginTop: '2px' }}><a href={m.map_url} target="_blank" rel="noopener noreferrer" style={{ color: '#2a5fa5' }}>🗺️ 地図を開く</a></div>
                    : <div style={{ fontSize: '11px', color: '#b0a8a2', marginTop: '2px' }}>🗺️ 地図リンク未設定</div>)}
                </div>
                <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                  <button disabled={busy || i === 0} style={arrowBtn(busy || i === 0)} onClick={() => handleMove(i, -1)} title="上へ">↑</button>
                  <button disabled={busy || i === list.length - 1} style={arrowBtn(busy || i === list.length - 1)} onClick={() => handleMove(i, 1)} title="下へ">↓</button>
                  <button disabled={busy} style={btn('#2a5fa5', 'white', { padding: '3px 9px', fontSize: '11px' })} onClick={() => startEdit(m)}>編集</button>
                  <button disabled={busy} style={btn('#e74c3c', 'white', { padding: '3px 9px', fontSize: '11px' })} onClick={() => deleteMaster(m.id)}>削除</button>
                </div>
              </>
            )}
          </div>
        ))}
        <div style={{ marginTop: '14px' }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input style={{ ...inputStyle, flex: 1 }} value={inputVal}
              onChange={e => setInputVal(e.target.value)}
              placeholder="新しい項目を入力"
              onKeyDown={e => e.key === 'Enter' && handleAdd()} />
            <button style={btn('#e8c84a', '#2a2220')} onClick={handleAdd}>＋追加</button>
          </div>
          {isVenue && (
            <input style={{ ...inputStyle, marginTop: '8px' }} value={inputUrl}
              onChange={e => setInputUrl(e.target.value)}
              placeholder="Googleマップのリンク（任意）"
              onKeyDown={e => e.key === 'Enter' && handleAdd()} />
          )}
        </div>
      </div>
    )
  }

  if (loading) return <div style={{ color: '#8a7f7a', fontSize: '13px' }}>読み込み中...</div>
  if (!isAdmin) return <div style={{ background: 'white', borderRadius: '10px', padding: '40px', textAlign: 'center', color: '#e74c3c' }}>⚠️ 管理者権限が必要です</div>

  return (
    <div>
      <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#2a2220', letterSpacing: '2px', marginBottom: '20px' }}>
        管理者設定 <span style={{ background: '#e8c84a', color: '#2a2220', fontSize: '10px', fontWeight: '700', padding: '2px 7px', borderRadius: '3px', verticalAlign: 'middle' }}>ADMIN</span>
      </div>

      <div style={{ display: 'flex', border: '1.5px solid #e0dbd5', borderRadius: '8px', overflow: 'hidden', background: 'white', marginBottom: '18px', overflowX: 'auto' }}>
        {TABS.map(([t, l], i) => (
          <div key={t} style={{ ...adminTabStyle(t), borderRight: i === TABS.length - 1 ? 'none' : '1.5px solid #e0dbd5' }} onClick={() => setTab(t)}>{l}</div>
        ))}
      </div>

      {/* メンバー管理 */}
      {tab === 'members' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <div style={{ fontSize: '13px', color: '#8a7f7a' }}>在籍{members.filter(m => m.status === 'active').length}名 ／ 休止中{members.filter(m => m.status === 'inactive').length}名 ／ 退会{members.filter(m => m.status === 'left').length}名</div>
            <button style={btn('#2a2220', '#e8c84a')} onClick={openAddMember}>＋ メンバー追加</button>
          </div>
          <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', minWidth: '760px' }}>
                <thead>
                  <tr>{[...['名前','チーム','ポジション','生年','入部','部員番号','支払区分','ステータス'], ...(isTreasurerAdmin ? ['管理者権限'] : []), '操作'].map((h, i) => (
                    <th key={h} style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 12px', textAlign: 'left', fontSize: '12px', whiteSpace: 'nowrap', ...(i === 0 ? { position: 'sticky', left: 0, zIndex: 3 } : {}) }}>{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {members.map(m => (
                    <tr key={m.id} style={{ borderBottom: '1px solid #f0ebe5' }}>
                      <td style={{ padding: '9px 12px', fontWeight: '500', whiteSpace: 'nowrap', position: 'sticky', left: 0, zIndex: 1, background: 'white', boxShadow: '2px 0 4px rgba(0,0,0,0.06)' }}>{m.name}</td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                        {teamBadge(m.team)}
                        {m.dual_team && <span style={{ marginLeft: '4px', background: '#fff3cd', color: '#856404', fontSize: '10px', fontWeight: '700', padding: '1px 5px', borderRadius: '3px' }}>兼務</span>}
                      </td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                        <span style={{ background: '#e8e0d8', color: '#2a2220', fontSize: '11px', fontWeight: '700', padding: '1px 6px', borderRadius: '3px', marginRight: '3px' }}>{m.position1}</span>
                        {m.position2 && <span style={{ background: '#e8e0d8', color: '#2a2220', fontSize: '11px', fontWeight: '700', padding: '1px 6px', borderRadius: '3px' }}>{m.position2}</span>}
                      </td>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a', whiteSpace: 'nowrap' }}>{m.birth_year ? `${m.birth_year}年${m.birth_month ? m.birth_month + '月' : ''}${m.birth_day ? m.birth_day + '日' : ''}` : '－'}</td>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a', whiteSpace: 'nowrap' }}>{m.joined_at ? m.joined_at.slice(0,7).replace('-','/') : '－'}</td>
                      <td style={{ padding: '9px 12px', color: m.member_no ? '#2a2220' : '#b0a89f', fontWeight: m.member_no ? '600' : '400', whiteSpace: 'nowrap' }}>{m.member_no || '－'}</td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                        <span style={{ background: m.dues_type === 'spot' ? '#fff3cd' : '#e8e0d8', color: m.dues_type === 'spot' ? '#856404' : '#8a7f7a', fontSize: '10.5px', fontWeight: '600', padding: '2px 6px', borderRadius: '4px' }}>
                          {m.dues_type === 'spot' ? '都度払い' : '月額払い'}
                        </span>
                      </td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                        <span style={{ background: statusInfo(m.status).bg, color: statusInfo(m.status).color, fontSize: '11px', fontWeight: '600', padding: '2px 7px', borderRadius: '4px' }}>
                          {statusInfo(m.status).label}
                        </span>
                      </td>
                      {isTreasurerAdmin && (
                        <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                          <span style={{ background: m.role === 'admin' ? '#e8e0d8' : '#f0ebe5', color: m.role === 'admin' ? '#2a2220' : '#b0a89f', fontSize: '10.5px', fontWeight: '700', padding: '2px 7px', borderRadius: '4px', marginRight: '6px' }}>
                            {m.role === 'admin' ? '管理者' : '一般'}
                          </span>
                          {m.role === 'admin' ? (
                            <button style={btn('#e74c3c', 'white', { padding: '3px 8px', fontSize: '11px', ...(m.id === currentUserId ? { opacity: 0.4, cursor: 'not-allowed' } : {}) })} disabled={m.id === currentUserId} onClick={() => toggleAdminRole(m.id, false)}>解除</button>
                          ) : (
                            <button style={btn('#e8c84a', '#2a2220', { padding: '3px 8px', fontSize: '11px' })} onClick={() => toggleAdminRole(m.id, true)}>付与</button>
                          )}
                        </td>
                      )}
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                        <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd', padding: '4px 9px', fontSize: '11.5px', marginRight: '6px' })} onClick={() => openEditMember(m)}>編集</button>
                        {m.status === 'left' ? (
                          <button style={btn('#27ae60', 'white', { padding: '4px 9px', fontSize: '11.5px' })} onClick={() => toggleMemberStatus(m)}>🔄 復帰</button>
                        ) : (
                          <button style={btn('#e74c3c', 'white', { padding: '4px 9px', fontSize: '11.5px' })} onClick={() => toggleMemberStatus(m)}>🚪 退会</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* スケジュール */}
      {tab === 'schedule' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ fontSize: '13px', color: '#8a7f7a' }}>全{events.length}件</div>
            <button style={btn('#2a2220', '#e8c84a', { padding: '13px 28px', fontSize: '15px', fontWeight: '700', borderRadius: '8px', boxShadow: '0 2px 8px rgba(0,0,0,0.18)' })} onClick={openAddEvent}>＋ イベントを追加</button>
          </div>
          <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', minWidth: '900px' }}>
                <thead>
                  <tr>{['日付','カテゴリー','タイトル','種別','場所','KO','集合','締切','操作'].map(h => (
                    <th key={h} style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 12px', textAlign: 'left', fontSize: '12px', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {events.length === 0 && <tr><td colSpan={9} style={{ padding: '20px', textAlign: 'center', color: '#8a7f7a' }}>イベントはありません</td></tr>}
                  {(showAllEvents ? events : events.slice(0, 10)).map(ev => (
                    <tr key={ev.id} style={{ borderBottom: '1px solid #f0ebe5' }}>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a', whiteSpace: 'nowrap' }}>{ev.event_date}</td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>{catLabel(ev.category)}</td>
                      <td style={{ padding: '9px 12px', fontWeight: '500', whiteSpace: 'nowrap' }}>{ev.title}</td>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a', whiteSpace: 'nowrap' }}>{ev.event_type}</td>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a', whiteSpace: 'nowrap' }}>{ev.venue || '－'}</td>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a' }}>{ev.kickoff_time ? ev.kickoff_time.slice(0,5) : '－'}</td>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a' }}>{ev.meetup_time ? ev.meetup_time.slice(0,5) : '－'}</td>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a' }}>{ev.deadline || '－'}</td>
                      <td style={{ padding: '9px 12px' }}>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd', padding: '4px 9px', fontSize: '11.5px' })} onClick={() => openEditEvent(ev)}>編集</button>
                          <button style={btn('#e74c3c', 'white', { padding: '4px 9px', fontSize: '11.5px' })} onClick={() => deleteEvent(ev.id)}>削除</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {events.length > 10 && (
              <div style={{ textAlign: 'center', marginTop: '14px' }}>
                <button style={btn('transparent', '#2a5fa5', { border: '1.5px solid #2a5fa5', padding: '6px 16px', fontSize: '12.5px' })} onClick={() => setShowAllEvents(v => !v)}>
                  {showAllEvents ? '▲ 過去のイベントを閉じる' : `▼ 過去のイベントを表示（あと${events.length - 10}件）`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 試合結果 */}
      {tab === 'matches' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '14px' }}>
            <button style={btn('#2a2220', '#e8c84a')} onClick={openAddMatch}>＋ 試合結果入力</button>
          </div>
          <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', minWidth: '760px' }}>
                <thead>
                  <tr>{['日付','チーム','相手','スコア','種別','H/A','操作'].map(h => (
                    <th key={h} style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 12px', textAlign: 'left', fontSize: '12px', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {matches.length === 0 && <tr><td colSpan={7} style={{ padding: '20px', textAlign: 'center', color: '#8a7f7a' }}>試合記録がありません</td></tr>}
                  {matches.map(m => (
                    <tr key={m.id} style={{ borderBottom: '1px solid #f0ebe5' }}>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a', whiteSpace: 'nowrap' }}>{m.match_date}</td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>{teamBadge(m.team)}</td>
                      <td style={{ padding: '9px 12px', fontWeight: '500', whiteSpace: 'nowrap' }}>{m.opponent}</td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                        <span style={{ fontFamily: 'serif', fontSize: '16px', fontWeight: 'bold' }}>{m.score_us} - {m.score_them}</span>
                        <span style={{ marginLeft: '8px' }}>{resultTag(m)}</span>
                      </td>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a', whiteSpace: 'nowrap' }}>{m.match_type}</td>
                      <td style={{ padding: '9px 12px', color: '#8a7f7a', whiteSpace: 'nowrap' }}>{m.home_away === 'home' ? '🏠 H' : m.home_away === 'away' ? '✈️ A' : '🏟️ N'}</td>
                      <td style={{ padding: '9px 12px' }}>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd', padding: '4px 9px', fontSize: '11.5px' })} onClick={() => openEditMatch(m)}>編集</button>
                          <button style={btn('#e74c3c', 'white', { padding: '4px 9px', fontSize: '11.5px' })} onClick={() => deleteMatch(m.id)}>削除</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SEFA S11 2026 */}
      {tab === 'sefa' && (
        <div>
          <div style={{ fontSize: '12.5px', color: '#8a7f7a', marginBottom: '18px', lineHeight: 1.6 }}>
            SEFA公式発表の最新の順位表・得点ランキングを、ここで手入力して公開ページに反映します。自チームの試合結果はいつも通り「🏆 試合結果」タブから登録してください（種別を「SEFA 11S」にすると、SEFAページの「結果」欄に自動で表示されます）。
          </div>

          {/* シーズンの切替・設定 */}
          {sefaSeasons.length > 0 && (
            <div style={{ marginBottom: '24px' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '10px' }}>
                {sefaSeasons.map(se => (
                  <button key={se.id} style={btn(se.id === adminSeasonId ? '#2a2220' : 'white', se.id === adminSeasonId ? '#e8c84a' : '#2a2220', { border: '1.5px solid #ddd', padding: '5px 14px', fontSize: '12px', borderRadius: '16px' })} onClick={() => selectAdminSeason(se.id)}>{se.title}</button>
                ))}
                <button style={btn('#e8c84a', '#2a2220', { padding: '5px 12px', fontSize: '12px' })} onClick={addSefaSeason}>＋ 新しいシーズン</button>
              </div>
              <div style={{ background: 'white', borderRadius: '10px', padding: '12px 16px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <label style={{ fontSize: '11.5px', color: '#8a7f7a' }}>名前<br /><input style={{ ...seasonInputStyle, width: '220px' }} value={seasonForm.title} onChange={e => setSeasonForm({ ...seasonForm, title: e.target.value })} /></label>
                <label style={{ fontSize: '11.5px', color: '#8a7f7a' }}>開始日<br /><input type="date" style={seasonInputStyle} value={seasonForm.start_date} onChange={e => setSeasonForm({ ...seasonForm, start_date: e.target.value })} /></label>
                <label style={{ fontSize: '11.5px', color: '#8a7f7a' }}>終了日（未定なら空欄）<br /><input type="date" style={seasonInputStyle} value={seasonForm.end_date} onChange={e => setSeasonForm({ ...seasonForm, end_date: e.target.value })} /></label>
                <button style={btn('#2a2220', '#e8c84a', { padding: '7px 16px', fontSize: '12px' })} onClick={saveSefaSeason}>保存</button>
              </div>
              <div style={{ fontSize: '11px', color: '#8a7f7a', marginTop: '8px', lineHeight: 1.6 }}>※ 下の順位表・得点ランキングは、選んでいるシーズンのものです。試合結果は、試合の日付がこのシーズンの期間内なら、自動でそのシーズンに表示されます。公開ページの初期表示は、開始日を過ぎたシーズンのうち、いちばん新しいものです。</div>
            </div>
          )}

          {/* 順位表管理 */}
          <div style={{ marginBottom: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '15px', letterSpacing: '1px', color: '#2a2220' }}>📊 順位表</div>
              <button style={btn('#2a2220', '#e8c84a', { padding: '4px 10px', fontSize: '11.5px' })} onClick={openAddStanding}>＋ チーム追加</button>
            </div>
            <div style={{ background: 'white', borderRadius: '10px', padding: '14px 16px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', minWidth: '620px' }}>
                  <thead>
                    <tr>{['チーム', '試合', '勝', '分', '敗', '得点', '失点', '操作'].map(h => (
                      <th key={h} style={{ background: '#2a2220', color: '#e8c84a', padding: '8px 10px', textAlign: 'left', fontSize: '11.5px', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}</tr>
                  </thead>
                  <tbody>
                    {adminStandings.length === 0 && <tr><td colSpan={8} style={{ padding: '16px', textAlign: 'center', color: '#8a7f7a' }}>データがありません</td></tr>}
                    {adminStandings.map(s => (
                      <tr key={s.id} style={{ borderBottom: '1px solid #f0ebe5' }}>
                        <td style={{ padding: '7px 10px', fontWeight: '600', whiteSpace: 'nowrap' }}>{s.team_name}</td>
                        <td style={{ padding: '7px 10px' }}>{s.played}</td>
                        <td style={{ padding: '7px 10px' }}>{s.won}</td>
                        <td style={{ padding: '7px 10px' }}>{s.drawn}</td>
                        <td style={{ padding: '7px 10px' }}>{s.lost}</td>
                        <td style={{ padding: '7px 10px' }}>{s.gf}</td>
                        <td style={{ padding: '7px 10px' }}>{s.ga}</td>
                        <td style={{ padding: '7px 10px' }}>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd', padding: '3px 8px', fontSize: '11px' })} onClick={() => openEditStanding(s)}>編集</button>
                            <button style={btn('#e74c3c', 'white', { padding: '3px 8px', fontSize: '11px' })} onClick={() => deleteStanding(s.id)}>削除</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: '11px', color: '#8a7f7a', marginTop: '8px' }}>※ 公開ページでは勝点（勝×3＋分×1）→得失点差の順に自動で並び替わります。ここでは入力用に登録順で表示しています。</div>
            </div>
          </div>

          {/* 得点ランキング管理 */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '15px', letterSpacing: '1px', color: '#2a2220' }}>⚽ 得点ランキング</div>
              <button style={btn('#2a2220', '#e8c84a', { padding: '4px 10px', fontSize: '11.5px' })} onClick={openAddSefaScorer}>＋ 選手追加</button>
            </div>
            <div style={{ background: 'white', borderRadius: '10px', padding: '14px 16px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', minWidth: '460px' }}>
                  <thead>
                    <tr>{['選手', 'チーム', '得点', '操作'].map(h => (
                      <th key={h} style={{ background: '#2a2220', color: '#e8c84a', padding: '8px 10px', textAlign: 'left', fontSize: '11.5px', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}</tr>
                  </thead>
                  <tbody>
                    {adminTopScorers.length === 0 && <tr><td colSpan={4} style={{ padding: '16px', textAlign: 'center', color: '#8a7f7a' }}>データがありません</td></tr>}
                    {adminTopScorers.map(s => (
                      <tr key={s.id} style={{ borderBottom: '1px solid #f0ebe5' }}>
                        <td style={{ padding: '7px 10px', fontWeight: '600', whiteSpace: 'nowrap' }}>{s.player_name}</td>
                        <td style={{ padding: '7px 10px', color: '#8a7f7a', whiteSpace: 'nowrap' }}>{s.team_name}</td>
                        <td style={{ padding: '7px 10px' }}>{s.goals}</td>
                        <td style={{ padding: '7px 10px' }}>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd', padding: '3px 8px', fontSize: '11px' })} onClick={() => openEditSefaScorer(s)}>編集</button>
                            <button style={btn('#e74c3c', 'white', { padding: '3px 8px', fontSize: '11px' })} onClick={() => deleteSefaScorer(s.id)}>削除</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 部費管理 */}
      {tab === 'payments' && <AdminPayments members={members} />}

      {/* 試合メンバー編成（U-40担当／O-40担当のみ表示） */}
      {tab === 'lineup' && (
        <div>
          {isTreasurerAdmin && (
            <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', marginBottom: '20px', border: '1.5px solid #e8c84a' }}>
              <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#2a2220', marginBottom: '4px' }}>🔑 試合メンバー編成者の管理</div>
              <div style={{ fontSize: '11.5px', color: '#8a7f7a', marginBottom: '12px' }}>
                U-40担当／O-40担当それぞれの試合メンバー編集権限を付与・解除できます（対象は既に管理者権限を持つメンバー。会計担当と同じ運用です）
              </div>
              {members.filter(m => m.role === 'admin').map(m => (
                <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid #f0ebe5', fontSize: '13px', flexWrap: 'wrap', gap: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>{m.name}</span>
                    {teamBadge(m.team)}
                    {m.lineup_editor_u40 && <span style={{ background: '#ede8f7', color: '#7b5ea7', fontSize: '10px', fontWeight: '700', padding: '1px 6px', borderRadius: '3px' }}>U-40編成担当</span>}
                    {m.lineup_editor_o40 && <span style={{ background: '#dceeff', color: '#2a5fa5', fontSize: '10px', fontWeight: '700', padding: '1px 6px', borderRadius: '3px' }}>O-40編成担当</span>}
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button style={btn(m.lineup_editor_u40 ? '#e74c3c' : '#e8c84a', m.lineup_editor_u40 ? 'white' : '#2a2220', { padding: '4px 10px', fontSize: '11.5px' })} onClick={() => toggleLineupEditor(m.id, 'u40', !m.lineup_editor_u40)}>
                      {m.lineup_editor_u40 ? 'U-40権限を外す' : 'U-40権限を付与'}
                    </button>
                    <button style={btn(m.lineup_editor_o40 ? '#e74c3c' : '#e8c84a', m.lineup_editor_o40 ? 'white' : '#2a2220', { padding: '4px 10px', fontSize: '11.5px' })} onClick={() => toggleLineupEditor(m.id, 'o40', !m.lineup_editor_o40)}>
                      {m.lineup_editor_o40 ? 'O-40権限を外す' : 'O-40権限を付与'}
                    </button>
                  </div>
                </div>
              ))}
              {members.filter(m => m.role === 'admin').length === 0 && <div style={{ color: '#8a7f7a', fontSize: '12px' }}>管理者権限を持つメンバーがいません</div>}
            </div>
          )}
          <AdminMatchLineup members={members} canU40={isLineupEditorU40} canO40={isLineupEditorO40} />
        </div>
      )}

      {/* 背番号管理 */}
      {tab === 'jersey' && (
        <div>
          {/* 凡例 */}
          <div style={{ display: 'flex', gap: '14px', marginBottom: '16px', flexWrap: 'wrap' }}>
            {[['#f0f0f0','#555','1px solid #ccc','ホーム（白）使用中'],['#d4f4e0','#1a7a40','none','アウェイ（緑）使用中'],['#faf8f5','#c8bfb8','1px dashed #c0b8b0','空き番号'],['#ece7e1','#a89a8c','1px dashed #cbbfb2','ユニ無し（未制作）'],['#2a2220','#e8c84a','none','永久欠番']].map(([bg,color,border,label]) => (
              <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#8a7f7a' }}>
                <div style={{ width: '14px', height: '14px', borderRadius: '3px', background: bg, border }} />
                {label}
              </div>
            ))}
          </div>

          {/* ホームグリッド */}
          <div style={{ marginBottom: '28px' }}>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '17px', letterSpacing: '2px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ display: 'inline-block', width: '11px', height: '22px', background: '#bbb', border: '1.5px solid #999', borderRadius: '3px' }} />
              ホームユニフォーム（白）
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))', gap: '9px' }}>
              {Array.from({ length: 99 }, (_, i) => i + 1).map(num => {
                const owner = members.find(m => m.jersey_home === num && m.status !== 'left')
                const retired = RETIRED_NUMBERS.includes(num)
                const size = sizeFor(num, 'home')
                const hasRealSize = size && size !== 'none'
                const noUni = !retired && !owner && size === 'none'
                return (
                  <div key={num}
                    style={{ background: retired ? '#2a2220' : (owner ? '#f0f0f0' : (noUni ? '#ece7e1' : '#faf8f5')), borderRadius: '8px', padding: '9px 5px 7px', textAlign: 'center', border: retired ? '2px solid #2a2220' : (owner ? '2px solid #999' : (noUni ? '2px dashed #cbbfb2' : '2px dashed #c0b8b0')), cursor: (retired || noUni) ? 'not-allowed' : 'pointer', boxShadow: '0 1px 3px rgba(0,0,0,0.08)', transition: 'all .15s' }}>
                    <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '24px', lineHeight: 1, color: retired ? '#e8c84a' : (owner ? '#555' : (noUni ? '#b5aaa0' : '#c8bfb8')) }}>{num}</div>
                    <div style={{ fontSize: '8.5px', color: retired ? 'rgba(255,255,255,0.55)' : '#8a7f7a', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{retired ? '－' : (owner ? owner.name : '－')}</div>
                    <div style={{ fontSize: '7.5px', fontWeight: '700', marginTop: '2px', color: retired ? '#e8c84a' : (owner ? '#888' : (noUni ? '#a89a8c' : '#c8bfb8')) }}>{retired ? '永久欠番' : (owner ? '使用中' : (noUni ? 'ユニ無し' : 'OPEN'))}</div>
                    {!retired && hasRealSize && (
                      <div style={{ fontSize: '7.5px', fontWeight: '700', marginTop: '1px', color: '#2a5fa5' }}>{size}</div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* アウェイグリッド */}
          <div style={{ marginBottom: '28px' }}>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '17px', letterSpacing: '2px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ display: 'inline-block', width: '11px', height: '22px', background: '#27ae60', borderRadius: '3px' }} />
              アウェイユニフォーム（緑）
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))', gap: '9px' }}>
              {Array.from({ length: 99 }, (_, i) => i + 1).map(num => {
                const owner = members.find(m => m.jersey_away === num && m.status !== 'left')
                const retired = RETIRED_NUMBERS.includes(num)
                const size = sizeFor(num, 'away')
                const hasRealSize = size && size !== 'none'
                const noUni = !retired && !owner && size === 'none'
                return (
                  <div key={num}
                    style={{ background: retired ? '#2a2220' : (owner ? '#d4f4e0' : (noUni ? '#ece7e1' : '#faf8f5')), borderRadius: '8px', padding: '9px 5px 7px', textAlign: 'center', border: retired ? '2px solid #2a2220' : (owner ? '2px solid #27ae60' : (noUni ? '2px dashed #cbbfb2' : '2px dashed #c0b8b0')), cursor: (retired || noUni) ? 'not-allowed' : 'pointer', boxShadow: '0 1px 3px rgba(0,0,0,0.08)', transition: 'all .15s' }}>
                    <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '24px', lineHeight: 1, color: retired ? '#e8c84a' : (owner ? '#1a7a40' : (noUni ? '#b5aaa0' : '#c8bfb8')) }}>{num}</div>
                    <div style={{ fontSize: '8.5px', color: retired ? 'rgba(255,255,255,0.55)' : '#8a7f7a', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{retired ? '－' : (owner ? owner.name : '－')}</div>
                    <div style={{ fontSize: '7.5px', fontWeight: '700', marginTop: '2px', color: retired ? '#e8c84a' : (owner ? '#1a7a40' : (noUni ? '#a89a8c' : '#c8bfb8')) }}>{retired ? '永久欠番' : (owner ? '使用中' : (noUni ? 'ユニ無し' : 'OPEN'))}</div>
                    {!retired && hasRealSize && (
                      <div style={{ fontSize: '7.5px', fontWeight: '700', marginTop: '1px', color: '#2a5fa5' }}>{size}</div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* 割当一覧テーブル */}
          <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '17px', letterSpacing: '1.5px', marginBottom: '12px' }}>📋 割当一覧</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', minWidth: '560px' }}>
                <thead>
                  <tr>{['名前','チーム','Home #','Away #','操作'].map(h => (
                    <th key={h} style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 12px', textAlign: 'left', fontSize: '12px', fontFamily: "'Bebas Neue', sans-serif", letterSpacing: '1px', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {members.map(m => (
                    <tr key={m.id} style={{ borderBottom: '1px solid #f0ebe5' }}>
                      <td style={{ padding: '9px 12px', fontWeight: '500', whiteSpace: 'nowrap' }}>{m.name}{m.status === 'left' && <span style={{ marginLeft: '6px', background: '#f0ebe5', color: '#8a7f7a', fontSize: '10px', fontWeight: '700', padding: '1px 6px', borderRadius: '3px' }}>退会</span>}</td>
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>{teamBadge(m.team)}</td>
                      <td style={{ padding: '9px 12px' }}>{m.jersey_home ? <span style={{ background: '#f0f0f0', color: '#555', fontSize: '12px', fontWeight: '700', padding: '2px 8px', borderRadius: '4px', border: '1px solid #ccc' }}>#{m.jersey_home}</span> : '－'}</td>
                      <td style={{ padding: '9px 12px' }}>{m.jersey_away ? <span style={{ background: '#d4f4e0', color: '#1a7a40', fontSize: '12px', fontWeight: '700', padding: '2px 8px', borderRadius: '4px' }}>#{m.jersey_away}</span> : '－'}</td>
                      <td style={{ padding: '9px 12px' }}>
                        <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd', padding: '4px 9px', fontSize: '11.5px' })} onClick={() => openEditMember(m)}>変更</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* ユニフォームサイズ管理 */}
          <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', marginTop: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '17px', letterSpacing: '1.5px' }}>📏 ユニフォームサイズ管理</div>
              <button style={btn('#2a2220', '#e8c84a', { padding: '4px 10px', fontSize: '11.5px' })} onClick={openAddSize}>＋ サイズ登録</button>
            </div>
            <div style={{ fontSize: '11.5px', color: '#8a7f7a', marginBottom: '12px' }}>同じ背番号でも、ホーム（白）とアウェイ（緑）で現物のサイズが異なる場合はそれぞれ登録してください。ユニフォーム自体が存在しない・未制作の番号は「ユニ無し（未制作）」を選択すると、上のグリッドで「空き番号」と区別して表示されます。</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', minWidth: '420px' }}>
                <thead>
                  <tr>{['背番号','カラー','サイズ','操作'].map(h => (
                    <th key={h} style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 12px', textAlign: 'left', fontSize: '12px', fontFamily: "'Bebas Neue', sans-serif", letterSpacing: '1px', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {jerseySizes.length === 0 && (
                    <tr><td colSpan={4} style={{ padding: '14px 12px', color: '#8a7f7a', fontSize: '12.5px' }}>登録されているサイズはありません</td></tr>
                  )}
                  {jerseySizes.map(s => (
                    <tr key={s.id} style={{ borderBottom: '1px solid #f0ebe5' }}>
                      <td style={{ padding: '9px 12px', fontWeight: '700' }}>#{s.number}</td>
                      <td style={{ padding: '9px 12px' }}>
                        <span style={{ background: s.color === 'home' ? '#f0f0f0' : '#d4f4e0', color: s.color === 'home' ? '#555' : '#1a7a40', fontSize: '11.5px', fontWeight: '700', padding: '2px 8px', borderRadius: '4px' }}>
                          {s.color === 'home' ? 'ホーム（白）' : 'アウェイ（緑）'}
                        </span>
                      </td>
                      <td style={{ padding: '9px 12px', fontWeight: '600' }}>
                        {s.size === 'none'
                          ? <span style={{ color: '#a89a8c', fontWeight: '700' }}>ユニ無し（未制作）</span>
                          : s.size}
                      </td>
                      <td style={{ padding: '9px 12px' }}>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd', padding: '3px 8px', fontSize: '11px' })} onClick={() => openEditSize(s)}>編集</button>
                          <button style={btn('#e74c3c', 'white', { padding: '3px 8px', fontSize: '11px' })} onClick={() => deleteSize(s.id)}>削除</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 協賛管理 */}
      {tab === 'sponsors' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '14px' }}>
            <button style={btn('#2a2220', '#e8c84a')} onClick={openAddSponsor}>＋ スポンサー追加</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '14px' }}>
            {sponsors.length === 0 && <div style={{ color: '#8a7f7a', fontSize: '13px' }}>スポンサーはありません</div>}
            {sponsors.map(sp => (
              <div key={sp.id} style={{ background: 'white', borderRadius: '10px', padding: '16px 18px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', borderLeft: `4px solid ${sp.category === 'gold' ? '#e8c84a' : sp.category === 'silver' ? '#888' : '#2a5fa5'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                  <div>
                    <div style={{ fontWeight: '700', fontSize: '14px' }}>{sp.name}</div>
                    <span style={{ fontSize: '10px', fontWeight: '700', padding: '2px 7px', borderRadius: '4px', background: sp.category === 'gold' ? '#fef9e7' : sp.category === 'silver' ? '#f5f5f5' : '#dceeff', color: sp.category === 'gold' ? '#e8c84a' : sp.category === 'silver' ? '#888' : '#2a5fa5' }}>
                      {sp.category === 'gold' ? 'GOLD' : sp.category === 'silver' ? 'SILVER' : 'サポーター'}
                    </span>
                  </div>
                  <span style={{ fontSize: '11px', fontWeight: '600', padding: '2px 7px', borderRadius: '4px', background: sp.is_active ? '#d4f4e0' : '#fff3cd', color: sp.is_active ? '#1a7a40' : '#856404' }}>
                    {sp.is_active ? '公開中' : '非公開'}
                  </span>
                </div>
                {sp.description && <div style={{ fontSize: '12px', color: '#8a7f7a', marginBottom: '8px' }}>{sp.description.slice(0, 50)}{sp.description.length > 50 ? '...' : ''}</div>}
                <div style={{ display: 'flex', gap: '6px', marginTop: '10px' }}>
                  <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd', padding: '4px 9px', fontSize: '11.5px' })} onClick={() => openEditSponsor(sp)}>編集</button>
                  <button style={btn('#e74c3c', 'white', { padding: '4px 9px', fontSize: '11.5px' })} onClick={() => deleteSponsor(sp.id)}>削除</button>
                </div>
              </div>
            ))}
          </div>

          {/* スポンサーモーダル */}
          {sponsorModal && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500 }} onClick={() => setSponsorModal(false)}>
              <div style={{ background: 'white', borderRadius: '12px', padding: '26px', width: '520px', maxWidth: '92vw', maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }} onClick={e => e.stopPropagation()}>
                <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '19px', letterSpacing: '1px', marginBottom: '16px' }}>
                  {editSponsor ? '✏️ スポンサー編集' : '🤝 スポンサー追加'}
                </div>
                <div className="grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                  <div style={{ gridColumn: '1/-1' }}>
                    <label style={labelStyle}>企業名・店名 *</label>
                    <input style={inputStyle} value={sponsorForm.name} onChange={e => setSponsorForm({ ...sponsorForm, name: e.target.value })} placeholder="例：田中商事" />
                  </div>
                  <div>
                    <label style={labelStyle}>カテゴリー</label>
                    <select style={inputStyle} value={sponsorForm.category} onChange={e => setSponsorForm({ ...sponsorForm, category: e.target.value })}>
                      <option value="gold">GOLD</option>
                      <option value="silver">SILVER</option>
                      <option value="general">サポーター</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>表示順</label>
                    <input style={inputStyle} type="number" value={sponsorForm.sort_order} onChange={e => setSponsorForm({ ...sponsorForm, sort_order: parseInt(e.target.value) })} />
                  </div>
                  <div style={{ gridColumn: '1/-1' }}>
                    <label style={labelStyle}>説明</label>
                    <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={2} value={sponsorForm.description} onChange={e => setSponsorForm({ ...sponsorForm, description: e.target.value })} placeholder="企業・お店の紹介文" />
                  </div>
                  <div style={{ gridColumn: '1/-1' }}>
                    <label style={labelStyle}>🎁 SJFC会員特典</label>
                    <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={3} value={sponsorForm.benefits} onChange={e => setSponsorForm({ ...sponsorForm, benefits: e.target.value })} placeholder="例：ランチ10%割引、ドリンク1杯無料" />
                  </div>
                  <div style={{ gridColumn: '1/-1' }}>
                    <label style={labelStyle}>住所</label>
                    <input style={inputStyle} value={sponsorForm.address} onChange={e => setSponsorForm({ ...sponsorForm, address: e.target.value })} placeholder="例：District 1, Ho Chi Minh City" />
                  </div>
                  <div>
                    <label style={labelStyle}>電話番号</label>
                    <input style={inputStyle} value={sponsorForm.phone} onChange={e => setSponsorForm({ ...sponsorForm, phone: e.target.value })} placeholder="例：028-xxxx-xxxx" />
                  </div>
                  <div>
                    <label style={labelStyle}>ウェブサイト</label>
                    <input style={inputStyle} value={sponsorForm.website_url} onChange={e => setSponsorForm({ ...sponsorForm, website_url: e.target.value })} placeholder="https://..." />
                  </div>
                  <div style={{ gridColumn: '1/-1' }}>
                    <label style={labelStyle}>ロゴ画像（任意）</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                      {sponsorForm.logo_url && (
                        <img src={sponsorForm.logo_url} alt="ロゴプレビュー" style={{ width: '56px', height: '56px', objectFit: 'contain', background: '#f5f2ee', borderRadius: '6px', border: '1px solid #e0dbd5' }} />
                      )}
                      <div style={{ flex: 1 }}>
                        <input type="file" accept="image/*" onChange={e => uploadSponsorLogo(e.target.files?.[0])} disabled={logoUploading}
                          style={{ fontSize: '12.5px', width: '100%' }} />
                        {logoUploading && <div style={{ fontSize: '11.5px', color: '#8a7f7a', marginTop: '4px' }}>アップロード中...</div>}
                        {logoUploadError && <div style={{ fontSize: '11.5px', color: '#e74c3c', marginTop: '4px' }}>{logoUploadError}</div>}
                      </div>
                    </div>
                    <input style={inputStyle} value={sponsorForm.logo_url} onChange={e => setSponsorForm({ ...sponsorForm, logo_url: e.target.value })} placeholder="画像を選ぶと自動入力されます（直接URLを貼ってもOK）" />
                  </div>
                  <div style={{ gridColumn: '1/-1', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <input type="checkbox" id="is_active" checked={sponsorForm.is_active} onChange={e => setSponsorForm({ ...sponsorForm, is_active: e.target.checked })} />
                    <label htmlFor="is_active" style={{ fontSize: '13px', cursor: 'pointer' }}>公開する</label>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '9px', justifyContent: 'flex-end' }}>
                  <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd' })} onClick={() => setSponsorModal(false)}>キャンセル</button>
                  <button style={btn('#e8c84a', '#2a2220')} onClick={saveSponsor}>{editSponsor ? '保存する' : '追加する'}</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 体制図 */}
      {tab === 'orgchart' && (
        <div>
          {[['club', '🏛️ 本部'], ['u40', '🟣 U-40'], ['o40', '🔵 O-40']].map(([sectionKey, sectionLabel]) => (
            <div key={sectionKey} style={{ marginBottom: '22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '15px', letterSpacing: '1px', color: '#2a2220' }}>{sectionLabel}</div>
                <button style={btn('#2a2220', '#e8c84a', { padding: '4px 10px', fontSize: '11.5px' })} onClick={() => openAddOrg(sectionKey)}>＋ 役職追加</button>
              </div>
              {orgChart.filter(o => o.section === sectionKey).length === 0 && (
                <div style={{ color: '#8a7f7a', fontSize: '13px' }}>役職の登録がありません</div>
              )}
              {orgChart.filter(o => o.section === sectionKey).map(o => {
                const memberNames = (o.member_ids || []).map(id => { const mm = members.find(m => m.id === id); return mm ? mm.name + (mm.status === 'left' ? '（退会）' : '') : null }).filter(Boolean)
                const extraNames = o.names ? o.names.split(/[、,]/).map(s => s.trim()).filter(Boolean) : []
                const allNames = [...memberNames, ...extraNames]
                return (
                  <div key={o.id} style={{ background: 'white', borderRadius: '8px', padding: '10px 16px', marginBottom: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', minWidth: 0 }}>
                      <span style={{ fontWeight: '700', fontSize: '13px', flexShrink: 0 }}>{o.role_title}</span>
                      <span style={{ fontSize: '13px', color: '#555' }}>{allNames.length > 0 ? allNames.join('、') : '（未定）'}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                      <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd', padding: '4px 9px', fontSize: '11.5px' })} onClick={() => openEditOrg(o)}>編集</button>
                      <button style={btn('#e74c3c', 'white', { padding: '4px 9px', fontSize: '11.5px' })} onClick={() => deleteOrg(o.id)}>削除</button>
                    </div>
                  </div>
                )
              })}
            </div>
          ))}

          {/* 体制図モーダル */}
          {orgModal && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500 }} onClick={() => setOrgModal(false)}>
              <div style={{ background: 'white', borderRadius: '12px', padding: '26px', width: '440px', maxWidth: '92vw', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }} onClick={e => e.stopPropagation()}>
                <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '19px', letterSpacing: '1px', marginBottom: '16px' }}>
                  {editOrg ? '✏️ 役職編集' : '🧑‍🤝‍🧑 役職追加'}
                </div>
                <div style={{ marginBottom: '10px' }}>
                  <label style={labelStyle}>区分</label>
                  <select style={inputStyle} value={orgForm.section} onChange={e => setOrgForm({ ...orgForm, section: e.target.value })}>
                    <option value="club">本部</option>
                    <option value="u40">U-40</option>
                    <option value="o40">O-40</option>
                  </select>
                </div>
                <div style={{ marginBottom: '10px' }}>
                  <label style={labelStyle}>役職名 *</label>
                  <input style={inputStyle} value={orgForm.role_title} onChange={e => setOrgForm({ ...orgForm, role_title: e.target.value })} placeholder="例：キャプテン" />
                </div>
                <div style={{ marginBottom: '10px' }}>
                  <label style={labelStyle}>選手から選択（複数選択可）</label>
                  <input style={{ ...inputStyle, marginBottom: '6px' }} value={orgMemberSearch} onChange={e => setOrgMemberSearch(e.target.value)} placeholder="名前で検索" />
                  <div style={{ border: '1.5px solid #e0dbd5', borderRadius: '6px', maxHeight: '190px', overflowY: 'auto', padding: '4px 10px' }}>
                    {members
                      .filter(m => (m.status !== 'left' || orgForm.member_ids.includes(m.id)) && (!orgMemberSearch || m.name?.includes(orgMemberSearch)))
                      .sort((a, b) => (a.team || '').localeCompare(b.team || '') || (a.name || '').localeCompare(b.name || ''))
                      .map(m => (
                        <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0', fontSize: '12.5px', cursor: 'pointer' }}>
                          <input type="checkbox" checked={orgForm.member_ids.includes(m.id)} onChange={() => toggleOrgMember(m.id)} />
                          <span>{m.name}</span>
                          <span style={{ fontSize: '10px', fontWeight: '700', color: m.team === 'u40' ? '#7b5ea7' : '#2a5fa5' }}>{m.team === 'u40' ? 'U-40' : 'O-40'}</span>
                        </label>
                      ))}
                    {members.length === 0 && <div style={{ color: '#8a7f7a', fontSize: '12px', padding: '6px 0' }}>メンバーがいません</div>}
                  </div>
                </div>
                <div style={{ marginBottom: '10px' }}>
                  <label style={labelStyle}>登録外の方（任意・自由入力、「、」区切り）</label>
                  <input style={inputStyle} value={orgForm.names} onChange={e => setOrgForm({ ...orgForm, names: e.target.value })} placeholder="アプリに未登録の方がいる場合のみ入力" />
                </div>
                <div style={{ marginBottom: '18px' }}>
                  <label style={labelStyle}>表示順</label>
                  <input style={inputStyle} type="number" value={orgForm.sort_order} onChange={e => setOrgForm({ ...orgForm, sort_order: parseInt(e.target.value) || 0 })} />
                </div>
                <div style={{ display: 'flex', gap: '9px', justifyContent: 'flex-end' }}>
                  <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd' })} onClick={() => setOrgModal(false)}>キャンセル</button>
                  <button style={btn('#e8c84a', '#2a2220')} onClick={saveOrg}>{editOrg ? '保存する' : '追加する'}</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 入部申請（フォームから届いた申込の承認・却下） */}
      {tab === 'roster' && isTreasurerAdmin && <AdminRoster members={members} />}

      {tab === 'entries' && canViewContacts && <AdminEntries onChanged={() => { fetchPendingEntries(); fetchMembers() }} />}

      {/* 備品管理（U-40担当／O-40担当のみ編集可。芦田さんは担当者の管理のため常に表示） */}
      {tab === 'equipment' && (
        <div>
          {isTreasurerAdmin && (
            <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', marginBottom: '20px', border: '1.5px solid #e8c84a' }}>
              <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#2a2220', marginBottom: '4px' }}>🔑 備品担当者の管理</div>
              <div style={{ fontSize: '11.5px', color: '#8a7f7a', marginBottom: '12px' }}>
                U-40担当／O-40担当それぞれの備品の編集権限を付与・解除できます（対象は既に管理者権限を持つメンバー。会計担当・試合メンバー編成担当と同じ運用です）
              </div>
              {members.filter(m => m.role === 'admin').map(m => (
                <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid #f0ebe5', fontSize: '13px', flexWrap: 'wrap', gap: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span>{m.name}</span>
                    {teamBadge(m.team)}
                    {m.equipment_editor_u40 && <span style={{ background: '#ede8f7', color: '#7b5ea7', fontSize: '10px', fontWeight: '700', padding: '1px 6px', borderRadius: '3px' }}>U-40備品担当</span>}
                    {m.equipment_editor_o40 && <span style={{ background: '#dceeff', color: '#2a5fa5', fontSize: '10px', fontWeight: '700', padding: '1px 6px', borderRadius: '3px' }}>O-40備品担当</span>}
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button style={btn(m.equipment_editor_u40 ? '#e74c3c' : '#e8c84a', m.equipment_editor_u40 ? 'white' : '#2a2220', { padding: '4px 10px', fontSize: '11.5px' })} onClick={() => toggleEquipmentEditor(m.id, 'u40', !m.equipment_editor_u40)}>
                      {m.equipment_editor_u40 ? 'U-40権限を外す' : 'U-40権限を付与'}
                    </button>
                    <button style={btn(m.equipment_editor_o40 ? '#e74c3c' : '#e8c84a', m.equipment_editor_o40 ? 'white' : '#2a2220', { padding: '4px 10px', fontSize: '11.5px' })} onClick={() => toggleEquipmentEditor(m.id, 'o40', !m.equipment_editor_o40)}>
                      {m.equipment_editor_o40 ? 'O-40権限を外す' : 'O-40権限を付与'}
                    </button>
                  </div>
                </div>
              ))}
              {members.filter(m => m.role === 'admin').length === 0 && <div style={{ color: '#8a7f7a', fontSize: '12px' }}>管理者権限を持つメンバーがいません</div>}
            </div>
          )}
          <AdminEquipment canU40={isEquipmentEditorU40} canO40={isEquipmentEditorO40} members={members} />
        </div>
      )}

      {/* マスタ設定 */}
      {tab === 'master' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '18px' }}>
          <MasterSection category="event_type" title="📋 種別マスタ" />
          <MasterSection category="venue" title="📍 場所マスタ" />
          <MasterSection category="meetup_place" title="🚩 集合場所マスタ" />
        </div>
      )}

      {/* 会計（出納帳） */}
      {tab === 'accounting' && (
        <div>
          <div style={{ background: '#2a2220', borderRadius: '10px', padding: '18px 22px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '15px', letterSpacing: '1.5px', color: 'rgba(255,255,255,0.6)' }}>4財布合計残高</div>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '26px', letterSpacing: '1px', color: '#e8c84a' }}>{fmtVND(totalBalance())}</div>
          </div>

          {/* 会計担当者の管理（芦田のみ操作可） */}
          {isTreasurerAdmin && (
            <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', marginBottom: '20px', border: '1.5px solid #e8c84a' }}>
              <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#2a2220', marginBottom: '4px' }}>🔑 会計担当者の管理</div>
              <div style={{ fontSize: '11.5px', color: '#8a7f7a', marginBottom: '12px' }}>会計タブへのアクセス権限を付与・解除できます（対象は既に管理者権限を持つメンバー。新しい方をまだ管理者にしていない場合は先に管理者権限の付与が必要です）</div>
              {members.filter(m => m.role === 'admin').map(m => (
                <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid #f0ebe5', fontSize: '13px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>{m.name}</span>
                    {teamBadge(m.team)}
                    {m.is_treasurer && <span style={{ background: '#fff3cd', color: '#856404', fontSize: '10px', fontWeight: '700', padding: '1px 6px', borderRadius: '3px' }}>会計担当</span>}
                  </div>
                  {m.is_treasurer ? (
                    <button style={btn('#e74c3c', 'white', { padding: '4px 10px', fontSize: '11.5px' })} onClick={() => toggleTreasurer(m.id, false)}>権限を外す</button>
                  ) : (
                    <button style={btn('#e8c84a', '#2a2220', { padding: '4px 10px', fontSize: '11.5px' })} onClick={() => toggleTreasurer(m.id, true)}>権限を付与</button>
                  )}
                </div>
              ))}
              {members.filter(m => m.role === 'admin').length === 0 && <div style={{ color: '#8a7f7a', fontSize: '12px' }}>管理者権限を持つメンバーがいません</div>}
            </div>
          )}

          {/* 財布一覧 */}
          <div className="grid-4col" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '12px', marginBottom: '20px' }}>
            {wallets.map(w => (
              <div key={w.id} style={{ background: 'white', borderRadius: '10px', padding: '14px 16px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#8a7f7a', marginBottom: '4px' }}>財布{w.code}</div>
                {editingHolderId === w.id ? (
                  <div style={{ display: 'flex', gap: '4px', marginBottom: '8px' }}>
                    <input style={{ ...inputStyle, padding: '4px 6px', fontSize: '12px' }} value={holderNameInput}
                      onChange={e => setHolderNameInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && saveHolderName(w.id)} autoFocus />
                    <button style={btn('#e8c84a', '#2a2220', { padding: '3px 8px', fontSize: '11px' })} onClick={() => saveHolderName(w.id)}>✓</button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                    <div style={{ fontWeight: '700', fontSize: '14px', color: '#2a2220' }}>{w.holder_name}</div>
                    <span style={{ fontSize: '10.5px', color: '#8a7f7a', cursor: 'pointer' }} onClick={() => openHolderEdit(w)}>✏️</span>
                  </div>
                )}
                <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '18px', color: '#2a2220' }}>{fmtVND(walletBalance(w.id))}</div>
              </div>
            ))}
            {wallets.length === 0 && <div style={{ color: '#8a7f7a', fontSize: '13px' }}>財布データがありません</div>}
          </div>

          {/* 記帳フォーム */}
          <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', marginBottom: '20px' }}>
            <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#2a2220', marginBottom: '12px' }}>✏️ 新規記帳</div>
            <div className="grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div>
                <label style={labelStyle}>財布 *</label>
                <select style={inputStyle} value={txForm.wallet_id} onChange={e => setTxForm({ ...txForm, wallet_id: e.target.value })}>
                  <option value="">選択してください</option>
                  {wallets.map(w => <option key={w.id} value={w.id}>財布{w.code}（{w.holder_name}）</option>)}
                </select>
              </div>
              <div>
                <label style={labelStyle}>日付 *</label>
                <input style={inputStyle} type="date" value={txForm.date} onChange={e => setTxForm({ ...txForm, date: e.target.value })} />
              </div>
              <div>
                <label style={labelStyle}>種別</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button style={btn(txForm.type === 'income' ? '#1a7a40' : '#f0ebe5', txForm.type === 'income' ? 'white' : '#8a7f7a', { flex: 1, padding: '9px' })}
                    onClick={() => setTxForm({ ...txForm, type: 'income', category: '部費', customCategory: '' })}>収入</button>
                  <button style={btn(txForm.type === 'expense' ? '#c0392b' : '#f0ebe5', txForm.type === 'expense' ? 'white' : '#8a7f7a', { flex: 1, padding: '9px' })}
                    onClick={() => setTxForm({ ...txForm, type: 'expense', category: 'グランド代', customCategory: '' })}>支出</button>
                </div>
              </div>
              <div>
                <label style={labelStyle}>カテゴリー</label>
                <select style={inputStyle} value={txForm.category} onChange={e => setTxForm({ ...txForm, category: e.target.value })}>
                  {(txForm.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {txForm.category === 'その他（自由入力）' && (
                <div style={{ gridColumn: '1/-1' }}>
                  <label style={labelStyle}>カテゴリー名（自由入力）</label>
                  <input style={inputStyle} value={txForm.customCategory} onChange={e => setTxForm({ ...txForm, customCategory: e.target.value })} placeholder="例：懇親会費" />
                </div>
              )}
              <div>
                <label style={labelStyle}>金額（VND） *</label>
                <input style={inputStyle} type="number" value={txForm.amount} onChange={e => setTxForm({ ...txForm, amount: e.target.value })} placeholder="例：500000" />
              </div>
              <div style={{ gridColumn: '1/-1' }}>
                <label style={labelStyle}>メモ</label>
                <input style={inputStyle} value={txForm.memo} onChange={e => setTxForm({ ...txForm, memo: e.target.value })} placeholder="例：8月分部費（田中・山本）" />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button style={btn('#e8c84a', '#2a2220', { padding: '10px 24px', fontWeight: '700' })} onClick={saveTransaction}>＋ 記帳する</button>
            </div>
          </div>

          {/* 年の切替と収支 */}
          <div style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
              {[...txYears, 'all'].map(y => (
                <button key={y} style={btn(txYear === y ? '#2a2220' : 'white', txYear === y ? '#e8c84a' : '#2a2220', { border: '1.5px solid #ddd', padding: '5px 14px', borderRadius: '16px' })} onClick={() => setTxYear(y)}>{y === 'all' ? '全期間' : `${y}年`}</button>
              ))}
            </div>
            <div className="grid-4col" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '12px' }}>
              {[
                [txYear === 'all' ? '開始残高' : '年初の残高', txOpening, '#8a7f7a'],
                ['収入', txIncome, '#1a7a40'],
                ['支出', txExpense, '#c0392b'],
                [txYear === 'all' || txYear >= thisTxYear ? '現在の残高' : '年末の残高', txOpening + txIncome - txExpense, '#2a2220'],
              ].map(([label, val, color]) => (
                <div key={label} style={{ background: 'white', borderRadius: '10px', padding: '12px 16px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
                  <div style={{ fontSize: '11px', color: '#8a7f7a' }}>{label}</div>
                  <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '18px', color }}>{fmtVND(val)}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: '11px', color: '#8a7f7a', marginTop: '6px' }}>※ 下の財布ボタンを押すと、その財布だけの金額になります。上の財布一覧は現在の残高です。</div>
          </div>

          {/* 取引履歴 */}
          <div style={{ background: 'white', borderRadius: '10px', padding: '18px 22px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#2a2220' }}>📖 取引履歴</div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <span onClick={() => setTxWalletFilter('all')} style={{ padding: '5px 12px', borderRadius: '20px', fontSize: '11.5px', fontWeight: '700', cursor: 'pointer', border: '1.5px solid', borderColor: txWalletFilter === 'all' ? '#e8c84a' : '#ccc', background: txWalletFilter === 'all' ? '#2a2220' : 'transparent', color: txWalletFilter === 'all' ? '#e8c84a' : '#8a7f7a' }}>全て</span>
                {wallets.map(w => (
                  <span key={w.id} onClick={() => setTxWalletFilter(w.id)} style={{ padding: '5px 12px', borderRadius: '20px', fontSize: '11.5px', fontWeight: '700', cursor: 'pointer', border: '1.5px solid', borderColor: txWalletFilter === w.id ? '#e8c84a' : '#ccc', background: txWalletFilter === w.id ? '#2a2220' : 'transparent', color: txWalletFilter === w.id ? '#e8c84a' : '#8a7f7a' }}>財布{w.code}</span>
                ))}
              </div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', minWidth: '640px' }}>
                <thead>
                  <tr>{['日付','財布','種別','カテゴリー','金額','メモ','操作'].map(h => (
                    <th key={h} style={{ background: '#2a2220', color: '#e8c84a', padding: '9px 12px', textAlign: 'left', fontSize: '12px', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {shownTx.length === 0 && (
                    <tr><td colSpan={7} style={{ padding: '20px', textAlign: 'center', color: '#8a7f7a' }}>取引記録がありません</td></tr>
                  )}
                  {shownTx.map(t => {
                    const w = wallets.find(w => w.id === t.wallet_id)
                    return (
                      <tr key={t.id} style={{ borderBottom: '1px solid #f0ebe5' }}>
                        <td style={{ padding: '9px 12px', color: '#8a7f7a', whiteSpace: 'nowrap' }}>{t.date}</td>
                        <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>財布{w?.code || '?'}（{w?.holder_name || '－'}）</td>
                        <td style={{ padding: '9px 12px' }}>
                          <span style={{ background: t.type === 'income' ? '#d4f4e0' : '#fde8e6', color: t.type === 'income' ? '#1a7a40' : '#c0392b', fontSize: '10.5px', fontWeight: '700', padding: '2px 7px', borderRadius: '4px' }}>
                            {t.type === 'income' ? '収入' : '支出'}
                          </span>
                        </td>
                        <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>{t.category}</td>
                        <td style={{ padding: '9px 12px', fontWeight: '600', whiteSpace: 'nowrap', color: t.type === 'income' ? '#1a7a40' : '#c0392b' }}>{t.type === 'income' ? '+' : '－'}{fmtVND(t.amount)}</td>
                        <td style={{ padding: '9px 12px', color: '#8a7f7a' }}>{t.memo || '－'}</td>
                        <td style={{ padding: '9px 12px' }}>
                          <button style={btn('#e74c3c', 'white', { padding: '4px 9px', fontSize: '11.5px' })} onClick={() => deleteTransaction(t.id)}>削除</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* メンバーモーダル */}
      {memberModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500 }} onClick={() => setMemberModal(false)}>
          <div style={{ background: 'white', borderRadius: '12px', padding: '26px', width: '480px', maxWidth: '92vw', maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: '18px', fontWeight: 'bold', marginBottom: '16px' }}>{editMember ? '✏️ メンバー編集' : '👥 メンバー追加'}</div>
            <div className="grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div><label style={labelStyle}>氏名 *</label><input style={inputStyle} value={memberForm.name} onChange={e => setMemberForm({ ...memberForm, name: e.target.value })} placeholder="例：田中 健太" /></div>
              <div><label style={labelStyle}>ローマ字氏名</label><input style={inputStyle} value={memberForm.name_romaji} onChange={e => setMemberForm({ ...memberForm, name_romaji: e.target.value })} placeholder="例：Tanaka Kenta" /></div>
              <div><label style={labelStyle}>メインチーム</label><select style={inputStyle} value={memberForm.team} onChange={e => setMemberForm({ ...memberForm, team: e.target.value })}><option value="u40">U-40</option><option value="o40">O-40</option></select></div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '18px' }}>
                <input type="checkbox" id="dual_team_check" checked={!!memberForm.dual_team} onChange={e => setMemberForm({ ...memberForm, dual_team: e.target.checked })} />
                <label htmlFor="dual_team_check" style={{ fontSize: '12.5px', color: '#2a2220', cursor: 'pointer' }}>U-40/O-40 兼務（両チームの試合で得点・アシスト選手として選択可）</label>
              </div>
              <div><label style={labelStyle}>ポジション１</label><select style={inputStyle} value={memberForm.position1} onChange={e => setMemberForm({ ...memberForm, position1: e.target.value })}>{['GK','DF','MF','FW'].map(p => <option key={p}>{p}</option>)}</select></div>
              <div><label style={labelStyle}>ポジション２（任意）</label><select style={inputStyle} value={memberForm.position2} onChange={e => setMemberForm({ ...memberForm, position2: e.target.value })}><option value="">－</option>{['GK','DF','MF','FW'].map(p => <option key={p}>{p}</option>)}</select></div>
              <div><label style={labelStyle}>生年</label><input style={inputStyle} type="number" value={memberForm.birth_year} onChange={e => setMemberForm({ ...memberForm, birth_year: e.target.value })} placeholder="例：1990" /></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                <div><label style={labelStyle}>誕生月</label>
                  <select style={inputStyle} value={memberForm.birth_month} onChange={e => setMemberForm({ ...memberForm, birth_month: e.target.value })}>
                    <option value="">－</option>
                    {Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{i+1}月</option>)}
                  </select>
                </div>
                <div><label style={labelStyle}>誕生日</label>
                  <select style={inputStyle} value={memberForm.birth_day} onChange={e => setMemberForm({ ...memberForm, birth_day: e.target.value })}>
                    <option value="">－</option>
                    {Array.from({length:31},(_,i)=><option key={i+1} value={i+1}>{i+1}日</option>)}
                  </select>
                </div>
              </div>
              <div><label style={labelStyle}>入部年月</label><input style={inputStyle} type="month" value={memberForm.joined_at?.slice(0,7) || ''} onChange={e => setMemberForm({ ...memberForm, joined_at: e.target.value + '-01' })} /></div>
              {(() => {
                // 自分以外がすでに使用中の番号・永久欠番は選択肢から除外する
                const homeTaken = new Set(members.filter(m => m.jersey_home && m.status !== 'left' && (!editMember || m.id !== editMember.id)).map(m => m.jersey_home))
                const awayTaken = new Set(members.filter(m => m.jersey_away && m.status !== 'left' && (!editMember || m.id !== editMember.id)).map(m => m.jersey_away))
                const allNumbers = Array.from({ length: 99 }, (_, i) => i + 1).filter(n => !RETIRED_NUMBERS.includes(n))
                return (
                  <>
                    <div><label style={labelStyle}>Home 背番号</label>
                      <select style={inputStyle} value={memberForm.jersey_home} onChange={e => setMemberForm({ ...memberForm, jersey_home: e.target.value })}>
                        <option value="">－（未設定）</option>
                        {allNumbers.map(n => (
                          <option key={n} value={n} disabled={homeTaken.has(n)}>{n}{homeTaken.has(n) ? '（使用中）' : ''}</option>
                        ))}
                      </select>
                    </div>
                    <div><label style={labelStyle}>Away 背番号</label>
                      <select style={inputStyle} value={memberForm.jersey_away} onChange={e => setMemberForm({ ...memberForm, jersey_away: e.target.value })}>
                        <option value="">－（未設定）</option>
                        {allNumbers.map(n => (
                          <option key={n} value={n} disabled={awayTaken.has(n)}>{n}{awayTaken.has(n) ? '（使用中）' : ''}</option>
                        ))}
                      </select>
                    </div>
                  </>
                )
              })()}
              <div><label style={labelStyle}>支払区分</label><select style={inputStyle} value={memberForm.dues_type} onChange={e => setMemberForm({ ...memberForm, dues_type: e.target.value })}><option value="monthly">月額払い</option><option value="spot">都度払い</option></select></div>
              <div><label style={labelStyle}>ステータス</label><select style={inputStyle} value={memberForm.status} onChange={e => setMemberForm({ ...memberForm, status: e.target.value })}><option value="active">在籍</option><option value="inactive">休止中</option><option value="left">退会</option></select></div>
            </div>
            {!editMember && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px', padding: '14px', background: '#f8f5f0', borderRadius: '8px' }}>
                <div style={{ gridColumn: '1/-1', fontSize: '12px', color: '#8a7f7a' }}>ログイン情報（新規追加時のみ）</div>
                <div><label style={labelStyle}>メールアドレス *</label><input style={inputStyle} type="email" value={memberForm.email} onChange={e => setMemberForm({ ...memberForm, email: e.target.value })} placeholder="email@example.com" /></div>
                <div><label style={labelStyle}>パスワード *</label><input style={inputStyle} type="password" value={memberForm.password} onChange={e => setMemberForm({ ...memberForm, password: e.target.value })} placeholder="8文字以上" /></div>
              </div>
            )}
            <div style={{ display: 'flex', gap: '9px', justifyContent: 'flex-end' }}>
              <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd' })} onClick={() => setMemberModal(false)}>キャンセル</button>
              <button style={btn('#e8c84a', '#2a2220')} onClick={saveMember}>{editMember ? '保存する' : '追加する'}</button>
            </div>
          </div>
        </div>
      )}

      {/* イベントモーダル */}
      {eventModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500 }} onClick={() => setEventModal(false)}>
          <div style={{ background: 'white', borderRadius: '12px', padding: '26px', width: '520px', maxWidth: '92vw', maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: '18px', fontWeight: 'bold', marginBottom: '16px' }}>{editEvent ? '✏️ イベント編集' : '📅 イベント追加'}</div>
            <div className="grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div style={{ gridColumn: '1/-1' }}><label style={labelStyle}>タイトル *</label><input style={inputStyle} value={eventForm.title} onChange={e => setEventForm({ ...eventForm, title: e.target.value })} placeholder="例：通常練習" /></div>
              <div><label style={labelStyle}>カテゴリー</label><select style={inputStyle} value={eventForm.category} onChange={e => setEventForm({ ...eventForm, category: e.target.value })}><option value="u40">U-40</option><option value="o40">O-40</option><option value="joint">合同</option></select></div>
              <div><label style={labelStyle}>種別</label><select style={inputStyle} value={eventForm.event_type} onChange={e => setEventForm({ ...eventForm, event_type: e.target.value })}><option value="">選択</option>{masters.event_type.map(m => <option key={m.id} value={m.value}>{m.value}</option>)}</select></div>
              <div><label style={labelStyle}>日付 *</label><input style={inputStyle} type="date" min={todayLocalStr()} value={eventForm.event_date} onChange={e => setEventForm({ ...eventForm, event_date: e.target.value, deadline: '' })} /></div>
              <div><label style={labelStyle}>場所（会場）</label><select style={inputStyle} value={eventForm.venue} onChange={e => setEventForm({ ...eventForm, venue: e.target.value })}><option value="">選択</option>{masters.venue.map(m => <option key={m.id} value={m.value}>{m.value}</option>)}</select></div>
              <div><label style={labelStyle}>開始時間／キックオフ</label><TimeInput value={eventForm.kickoff_time} onChange={v => setEventForm({ ...eventForm, kickoff_time: v })} /></div>
              <div><label style={labelStyle}>終了時間</label><TimeInput value={eventForm.end_time || ''} onChange={v => setEventForm({ ...eventForm, end_time: v })} /></div>
              <div><label style={labelStyle}>集合場所</label><select style={inputStyle} value={eventForm.meetup_place} onChange={e => setEventForm({ ...eventForm, meetup_place: e.target.value })}><option value="">選択</option>{masters.meetup_place.map(m => <option key={m.id} value={m.value}>{m.value}</option>)}</select></div>
              <div><label style={labelStyle}>集合時間</label><TimeInput value={eventForm.meetup_time} onChange={v => setEventForm({ ...eventForm, meetup_time: v })} /></div>
              <div><label style={labelStyle}>出欠締め切り</label><input style={inputStyle} type="date"
                min={todayLocalStr()}
                max={eventForm.event_date || ''}
                value={eventForm.deadline}
                onChange={e => setEventForm({ ...eventForm, deadline: e.target.value })}
                disabled={!eventForm.event_date}
              /></div>
              <div style={{ gridColumn: '1/-1' }}><label style={labelStyle}>備考</label><input style={inputStyle} value={eventForm.notes} onChange={e => setEventForm({ ...eventForm, notes: e.target.value })} placeholder="例：雨天中止あり" /></div>
            </div>
            <div style={{ display: 'flex', gap: '9px', justifyContent: 'flex-end' }}>
              <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd' })} onClick={() => setEventModal(false)}>キャンセル</button>
              <button style={btn('#e8c84a', '#2a2220')} onClick={saveEvent}>{editEvent ? '保存する' : '追加する'}</button>
            </div>
          </div>
        </div>
      )}

      {/* 試合結果モーダル */}
      {matchModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500 }} onClick={() => setMatchModal(false)}>
          <div style={{ background: 'white', borderRadius: '12px', padding: '26px', width: '520px', maxWidth: '92vw', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: '18px', fontWeight: 'bold', marginBottom: '16px' }}>{editMatch ? '✏️ 試合結果編集' : '🏆 試合結果入力'}</div>

            {/* スケジュールから選択 */}
            <div style={{ marginBottom: '14px', padding: '12px 14px', background: '#f8f5f0', borderRadius: '8px' }}>
              <label style={labelStyle}>📅 スケジュールから試合を選択（任意）</label>
              <select style={inputStyle} value={matchForm.event_id} onChange={e => onSelectEvent(e.target.value)}>
                <option value="">スケジュールから選択しない</option>
                {matchEvents.map(ev => (
                  <option key={ev.id} value={ev.id}>
                    {ev.event_date} / {ev.title} / {ev.event_type}
                  </option>
                ))}
              </select>
              <div style={{ fontSize: '11px', color: '#8a7f7a', marginTop: '4px' }}>選択すると日付・会場・種別が自動入力されます</div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
              <div><label style={labelStyle}>チーム</label><select style={inputStyle} value={matchForm.team} onChange={e => setMatchForm({ ...matchForm, team: e.target.value })}><option value="u40">U-40</option><option value="o40">O-40</option></select></div>
              <div><label style={labelStyle}>日付 *</label><input style={inputStyle} type="date" value={matchForm.match_date} onChange={e => setMatchForm({ ...matchForm, match_date: e.target.value })} /></div>
              <div><label style={labelStyle}>相手チーム *</label><input style={inputStyle} value={matchForm.opponent} onChange={e => setMatchForm({ ...matchForm, opponent: e.target.value })} placeholder="例：ハノイ日本人FC" /></div>
              <div><label style={labelStyle}>種別</label><select style={inputStyle} value={matchForm.match_type} onChange={e => setMatchForm({ ...matchForm, match_type: e.target.value })}>{['公式戦','リーグ戦','SEFA 11S','フレンドリー','カップ戦','遠征'].map(t => <option key={t}>{t}</option>)}</select></div>
              <div><label style={labelStyle}>H / A</label><select style={inputStyle} value={matchForm.home_away} onChange={e => setMatchForm({ ...matchForm, home_away: e.target.value })}><option value="home">👕 ホーム</option><option value="away">👕 アウェイ</option><option value="neutral">🏟️ 中立地</option></select></div>
              <div><label style={labelStyle}>会場</label><input style={inputStyle} value={matchForm.venue} onChange={e => setMatchForm({ ...matchForm, venue: e.target.value })} placeholder="例：Thong Nhat Stadium" /></div>
            </div>

            {/* スコア */}
            <div style={{ background: '#f8f5f0', borderRadius: '8px', padding: '16px', marginBottom: '14px' }}>
              <div style={{ textAlign: 'center', marginBottom: '12px', fontSize: '12px', color: '#8a7f7a', fontWeight: '600' }}>スコア</div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px' }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '11px', color: '#8a7f7a', marginBottom: '4px' }}>Saigon Japan FC</div>
                  <input type="number" min="0" value={matchForm.score_us} onChange={e => setMatchForm({ ...matchForm, score_us: e.target.value })}
                    style={{ width: '70px', padding: '8px', border: '1.5px solid #e0dbd5', borderRadius: '6px', fontSize: '28px', textAlign: 'center', fontFamily: 'serif' }} />
                </div>
                <div style={{ fontFamily: 'serif', fontSize: '28px', color: '#8a7f7a' }}>-</div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '11px', color: '#8a7f7a', marginBottom: '4px' }}>{matchForm.opponent || '相手チーム'}</div>
                  <input type="number" min="0" value={matchForm.score_them} onChange={e => setMatchForm({ ...matchForm, score_them: e.target.value })}
                    style={{ width: '70px', padding: '8px', border: '1.5px solid #e0dbd5', borderRadius: '6px', fontSize: '28px', textAlign: 'center', fontFamily: 'serif' }} />
                </div>
              </div>
            </div>

            {/* 得点者 */}
            <div style={{ marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <label style={labelStyle}>⚽ 得点者</label>
                <button style={btn('#e8c84a', '#2a2220', { padding: '3px 10px', fontSize: '11px' })} onClick={addScorer}>＋ 追加</button>
              </div>
              {scorerInputs.map((s, i) => (
                <div key={i} style={{ border: '1px solid #e0dbd5', borderRadius: '6px', padding: '8px', marginBottom: '6px' }}>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' }}>
                    <select style={{ ...inputStyle, flex: 2 }} value={s.member_id} onChange={e => updateScorer(i, 'member_id', e.target.value)}>
                      <option value="">選手を選択</option>
                      {scorerCandidates(matchForm.team).map(m => <option key={m.id} value={m.id}>{m.name}{m.team !== matchForm.team ? '（兼務）' : ''}</option>)}
                    </select>
                    <input style={{ ...inputStyle, width: '70px', flex: 'none' }} type="number" value={s.minute} onChange={e => updateScorer(i, 'minute', e.target.value)} placeholder="分" />
                    <button style={btn('#e74c3c', 'white', { padding: '4px 8px', fontSize: '11px', flex: 'none' })} onClick={() => removeScorer(i)}>✕</button>
                  </div>
                  <select style={inputStyle} value={s.assist_member_id} onChange={e => updateScorer(i, 'assist_member_id', e.target.value)}>
                    <option value="">🎯 アシストなし</option>
                    {scorerCandidates(matchForm.team).map(m => <option key={m.id} value={m.id}>{m.name}{m.team !== matchForm.team ? '（兼務）' : ''}</option>)}
                  </select>
                </div>
              ))}
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle}>備考</label>
              <input style={inputStyle} value={matchForm.notes} onChange={e => setMatchForm({ ...matchForm, notes: e.target.value })} placeholder="例：警告：田中" />
            </div>

            <div style={{ display: 'flex', gap: '9px', justifyContent: 'flex-end' }}>
              <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd' })} onClick={() => setMatchModal(false)}>キャンセル</button>
              <button style={btn('#e8c84a', '#2a2220')} onClick={saveMatch}>{editMatch ? '保存する' : '登録する'}</button>
            </div>
          </div>
        </div>
      )}

      {/* SEFA 順位表モーダル */}
      {standingModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500 }} onClick={() => setStandingModal(false)}>
          <div style={{ background: 'white', borderRadius: '12px', padding: '26px', width: '440px', maxWidth: '92vw', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '19px', letterSpacing: '1px', marginBottom: '16px' }}>
              {editStanding ? '✏️ 順位表を編集' : '📊 チームを追加'}
            </div>
            <div style={{ marginBottom: '10px' }}>
              <label style={labelStyle}>チーム名 *</label>
              <input style={inputStyle} value={standingForm.team_name} onChange={e => setStandingForm({ ...standingForm, team_name: e.target.value })} placeholder="例：Saigon Japan FC" />
            </div>
            <div className="grid-3col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div><label style={labelStyle}>試合数</label><input style={inputStyle} type="number" value={standingForm.played} onChange={e => setStandingForm({ ...standingForm, played: e.target.value })} /></div>
              <div><label style={labelStyle}>勝</label><input style={inputStyle} type="number" value={standingForm.won} onChange={e => setStandingForm({ ...standingForm, won: e.target.value })} /></div>
              <div><label style={labelStyle}>分</label><input style={inputStyle} type="number" value={standingForm.drawn} onChange={e => setStandingForm({ ...standingForm, drawn: e.target.value })} /></div>
              <div><label style={labelStyle}>敗</label><input style={inputStyle} type="number" value={standingForm.lost} onChange={e => setStandingForm({ ...standingForm, lost: e.target.value })} /></div>
              <div><label style={labelStyle}>得点</label><input style={inputStyle} type="number" value={standingForm.gf} onChange={e => setStandingForm({ ...standingForm, gf: e.target.value })} /></div>
              <div><label style={labelStyle}>失点</label><input style={inputStyle} type="number" value={standingForm.ga} onChange={e => setStandingForm({ ...standingForm, ga: e.target.value })} /></div>
            </div>
            <div style={{ display: 'flex', gap: '9px', justifyContent: 'flex-end' }}>
              <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd' })} onClick={() => setStandingModal(false)}>キャンセル</button>
              <button style={btn('#e8c84a', '#2a2220')} onClick={saveStanding}>{editStanding ? '保存する' : '追加する'}</button>
            </div>
          </div>
        </div>
      )}

      {/* SEFA 得点ランキングモーダル */}
      {sefaScorerModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500 }} onClick={() => setSefaScorerModal(false)}>
          <div style={{ background: 'white', borderRadius: '12px', padding: '26px', width: '400px', maxWidth: '92vw', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '19px', letterSpacing: '1px', marginBottom: '16px' }}>
              {editSefaScorer ? '✏️ 得点者を編集' : '⚽ 選手を追加'}
            </div>
            <div style={{ marginBottom: '10px' }}>
              <label style={labelStyle}>選手名 *</label>
              <input style={inputStyle} value={sefaScorerForm.player_name} onChange={e => setSefaScorerForm({ ...sefaScorerForm, player_name: e.target.value })} placeholder="例：田中 健太" />
            </div>
            <div style={{ marginBottom: '10px' }}>
              <label style={labelStyle}>チーム名</label>
              <input style={inputStyle} value={sefaScorerForm.team_name} onChange={e => setSefaScorerForm({ ...sefaScorerForm, team_name: e.target.value })} placeholder="例：Saigon Japan FC" />
            </div>
            <div style={{ marginBottom: '18px' }}>
              <label style={labelStyle}>得点数</label>
              <input style={inputStyle} type="number" value={sefaScorerForm.goals} onChange={e => setSefaScorerForm({ ...sefaScorerForm, goals: e.target.value })} />
            </div>
            <div style={{ display: 'flex', gap: '9px', justifyContent: 'flex-end' }}>
              <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd' })} onClick={() => setSefaScorerModal(false)}>キャンセル</button>
              <button style={btn('#e8c84a', '#2a2220')} onClick={saveSefaScorer}>{editSefaScorer ? '保存する' : '追加する'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ユニフォームサイズ登録モーダル */}
      {sizeModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500 }} onClick={() => setSizeModal(false)}>
          <div style={{ background: 'white', borderRadius: '12px', padding: '26px', width: '360px', maxWidth: '92vw', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '19px', letterSpacing: '1px', marginBottom: '16px' }}>
              {editSize ? '✏️ サイズを編集' : '📏 サイズを登録'}
            </div>
            <div style={{ marginBottom: '10px' }}>
              <label style={labelStyle}>背番号 *</label>
              <input style={inputStyle} type="number" min="1" max="99" value={sizeForm.number} onChange={e => setSizeForm({ ...sizeForm, number: e.target.value })} placeholder="例：7" />
            </div>
            <div style={{ marginBottom: '10px' }}>
              <label style={labelStyle}>カラー *</label>
              <select style={inputStyle} value={sizeForm.color} onChange={e => setSizeForm({ ...sizeForm, color: e.target.value })}>
                <option value="home">ホーム（白）</option>
                <option value="away">アウェイ（緑）</option>
              </select>
            </div>
            <div style={{ marginBottom: '18px' }}>
              <label style={labelStyle}>サイズ *</label>
              <select style={inputStyle} value={sizeForm.size} onChange={e => setSizeForm({ ...sizeForm, size: e.target.value })}>
                {['M', 'L', '2L', '3L'].map(sz => <option key={sz} value={sz}>{sz}</option>)}
                <option value="none">ユニ無し（未制作）</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: '9px', justifyContent: 'flex-end' }}>
              <button style={btn('transparent', '#2a2220', { border: '1.5px solid #ddd' })} onClick={() => setSizeModal(false)}>キャンセル</button>
              <button style={btn('#e8c84a', '#2a2220')} onClick={saveSize}>{editSize ? '保存する' : '追加する'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
