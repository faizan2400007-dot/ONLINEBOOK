import { supabase } from './supabase'

export type ReaderProfile = { id: string; full_name: string | null; avatar_url: string | null; bio: string | null; created_at: string }
export async function getMyProfile(): Promise<ReaderProfile | null> {
  if (!supabase) return null
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) return null
  const { data, error } = await supabase.from('profiles').select('id,full_name,avatar_url,bio,created_at').eq('id', userData.user.id).maybeSingle()
  if (error) throw error
  return data
}
export async function updateMyProfile(input: Pick<ReaderProfile, 'full_name' | 'bio'>) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) throw new Error('Please sign in again.')
  const { data, error } = await supabase.from('profiles').upsert({ id: userData.user.id, ...input }, { onConflict: 'id' }).select().single()
  if (error) throw error
  return data as ReaderProfile
}
