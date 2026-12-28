import { supabase } from './supabase'

// Supabaseは1回の取得が最大1000行までなので、全件そろうまで分けて取得する
export const fetchAllRows = async (table, columns = '*', refine) => {
  const rows = []
  while (true) {
    let query = supabase.from(table).select(columns)
    if (refine) query = refine(query) // 絞り込みや並び順の指定（任意）
    const { data, error } = await query.order('id').range(rows.length, rows.length + 999)
    if (error) return { data: null, error }
    if (data.length === 0) return { data: rows, error: null }
    rows.push(...data)
  }
}
