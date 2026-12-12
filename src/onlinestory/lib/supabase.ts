import { createClient } from '@supabase/supabase-js'

const url = "https://uboblmhrvplwqvphqrwf.supabase.co"
const anonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVib2JsbWhydnBsd3F2cGhxcndmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0MTUzMDgsImV4cCI6MjExMTk5MTMwOH0.wSCbTgD1pQfw5s4Acb2X2Pzc84MsOAapbg58TBzj_Sc"

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: typeof window !== 'undefined',
    autoRefreshToken: typeof window !== 'undefined',
    detectSessionInUrl: typeof window !== 'undefined',
  },
})
export const hasSupabase = true
