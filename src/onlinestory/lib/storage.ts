const read = <T,>(key:string, fallback:T):T => {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) as T : fallback } catch { return fallback }
}
export const getSaved = () => read<string[]>('os-saved', [])
export const toggleSaved = (id:string) => {
  const saved = getSaved()
  const next = saved.includes(id) ? saved.filter(x=>x!==id) : [...saved,id]
  localStorage.setItem('os-saved', JSON.stringify(next)); return next
}
export const getProgress = (slug:string) => read<Record<string,number>>('os-progress', {})[slug] ?? 0
export const saveProgress = (slug:string, value:number) => {
  const all = read<Record<string,number>>('os-progress', {})
  localStorage.setItem('os-progress', JSON.stringify({...all,[slug]:value}))
}
