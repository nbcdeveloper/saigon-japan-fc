import { supabase } from './supabase'

// Supabaseは1回の取得が最大1000行までなので、全件そろうまで分けて取得する
export const fetchAllRows = async (table, columns = '*') => {
  const rows = []
  while (true) {
    const { data, error } = await supabase.from(table).select(columns).order('id').range(rows.length, rows.length + 999)
    if (error) return { data: null, error }
    if (data.length === 0) return { data: rows, error: null }
    rows.push(...data)
  }
}
