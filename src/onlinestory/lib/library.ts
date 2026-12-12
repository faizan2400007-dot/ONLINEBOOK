import { supabase } from './supabase'
import { books as fallbackBooks, demoChapter } from '../data/books'

export type LiveBook = {
  id: string
  slug: string
  title: string
  author_name: string
  description: string
  cover_path: string | null
  language: string
  genre: string
  collection: string
  publication_year: number | null
  status: 'draft' | 'published' | 'archived'
  is_featured: boolean
}

export type LiveChapter = {
  id: string
  book_id: string
  title: string
  body: string
  position: number
}

export function normalizeCoverPath(coverPath: string | null | undefined): string | null {
  if (!coverPath) return null
  const trimmed = coverPath.trim()
  if (!trimmed) return null
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  const clean = trimmed.replace(/^\/+/, '').replace(/^(?:book-covers\/)+/i, '')
  return clean || null
}

export function getLocalCoverFallback(coverPath: string | null | undefined): string | null {
  const clean = normalizeCoverPath(coverPath)
  if (!clean || /^https?:\/\//i.test(clean)) return null
  return `/book-covers/${clean}`
}

export function getCoverUrl(coverPath: string | null | undefined): string | null {
  const clean = normalizeCoverPath(coverPath)
  if (!clean) return null
  if (/^https?:\/\//i.test(clean)) return clean
  if (!supabase) return `/book-covers/${clean}`
  const { data } = supabase.storage.from('book-covers').getPublicUrl(clean)
  return data?.publicUrl || `/book-covers/${clean}`
}

function mapFallback(): LiveBook[] {
  return fallbackBooks.map((b) => ({
    id: b.id,
    slug: b.slug,
    title: b.title,
    author_name: b.author,
    description: b.description,
    cover_path: null,
    language: 'en',
    genre: b.genre,
    collection: b.type === 'Modern' ? 'modern-fiction' : 'world-classics',
    publication_year: b.year ? Number(b.year) : null,
    status: 'published',
    is_featured: Boolean(b.featured),
  }))
}

export async function fetchPublishedBooks(): Promise<LiveBook[]> {
  if (!supabase) return mapFallback()
  const { data, error } = await supabase
    .from('books')
    .select('id,slug,title,author_name,description,cover_path,language,genre,collection,publication_year,status,is_featured')
    .eq('status', 'published')
    .order('is_featured', { ascending: false })
    .order('title', { ascending: true })
    .range(0, 999)
  if (error) throw error
  return (data ?? []) as LiveBook[]
}

export async function fetchBookAndChapters(slug: string): Promise<{ book: LiveBook; chapters: LiveChapter[] } | null> {
  if (!supabase) {
    const fb = mapFallback().find((b) => b.slug === slug)
    if (!fb) return null
    const raw = fallbackBooks.find((b) => b.slug === slug)
    const chapters: LiveChapter[] = (raw?.chapters || ['Chapter 1']).map((title, idx) => ({
      id: `${fb.id}-ch-${idx + 1}`,
      book_id: fb.id,
      title,
      body: demoChapter,
      position: idx + 1,
    }))
    return { book: fb, chapters }
  }

  const { data: book, error: bookError } = await supabase
    .from('books')
    .select('id,slug,title,author_name,description,cover_path,language,genre,collection,publication_year,status,is_featured')
    .eq('slug', slug)
    .maybeSingle()

  if (bookError) throw bookError
  if (!book) return null

  const { data: chapters, error: chError } = await supabase
    .from('chapters')
    .select('id,book_id,title,body,position')
    .eq('book_id', book.id)
    .order('position', { ascending: true })

  if (chError) throw chError

  let orderedChapters = (chapters ?? []) as LiveChapter[]

  // Don Quixote has 60 legacy, discontinuous excerpt records at positions 1–60.
  // The complete two-part transcription is already stored at positions 61–186:
  // Part I, chapters I–LII (61–112), then Part II, chapters I–LXXIV (113–186).
  // Keep the legacy records in Supabase for recovery, but exclude them from the public reader.
  if (slug === 'don-quixote') {
    orderedChapters = orderedChapters.filter((chapter) => chapter.position >= 61 && chapter.position <= 186)
  }

  return { book: book as LiveBook, chapters: orderedChapters }
}

export async function fetchUserBookmarkIds(userId: string | undefined): Promise<string[]> {
  if (!supabase || !userId) return []
  const { data, error } = await supabase.from('bookmarks').select('book_id').eq('user_id', userId)
  if (error) return []
  return (data ?? []).map((r) => r.book_id as string)
}

export async function toggleUserBookmark(userId: string, bookId: string, currentlySaved: boolean): Promise<boolean> {
  if (!supabase) return !currentlySaved
  if (currentlySaved) {
    const { error } = await supabase.from('bookmarks').delete().eq('user_id', userId).eq('book_id', bookId)
    if (error) throw error
    return false
  }
  const { error } = await supabase.from('bookmarks').insert({ user_id: userId, book_id: bookId })
  if (error) throw error
  return true
}

export async function fetchRemoteProgress(userId: string | undefined, bookId: string): Promise<number | null> {
  if (!supabase || !userId) return null
  const { data, error } = await supabase
    .from('reading_progress')
    .select('progress_percent')
    .eq('user_id', userId)
    .eq('book_id', bookId)
    .maybeSingle()
  if (error || !data) return null
  return Number(data.progress_percent)
}

export async function saveRemoteProgress(userId: string | undefined, bookId: string, chapterId: string | null, percent: number) {
  if (!supabase || !userId) return
  await supabase.from('reading_progress').upsert(
    {
      user_id: userId,
      book_id: bookId,
      chapter_id: chapterId,
      progress_percent: Math.max(0, Math.min(100, percent)),
      last_read_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,book_id' }
  )
}

export async function fetchAllBooksAdmin(): Promise<LiveBook[]> {
  if (!supabase) return mapFallback()
  const { data, error } = await supabase
    .from('books')
    .select('id,slug,title,author_name,description,cover_path,language,genre,collection,publication_year,status,is_featured')
    .order('status', { ascending: false })
    .order('title', { ascending: true })
    .range(0, 999)
  if (error) throw error
  return (data ?? []) as LiveBook[]
}

export async function updateBookAdmin(id: string, patch: Partial<Pick<LiveBook, 'status' | 'is_featured' | 'description' | 'genre'>>) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const payload = {
    ...patch,
    ...(patch.status === 'published' ? { published_at: new Date().toISOString() } : {}),
  }
  const { error } = await supabase.from('books').update(payload).eq('id', id)
  if (error) throw error
}

export async function fetchChaptersAdmin(bookId: string): Promise<LiveChapter[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('chapters')
    .select('id,book_id,title,body,position')
    .eq('book_id', bookId)
    .order('position', { ascending: true })
  if (error) throw error
  return (data ?? []) as LiveChapter[]
}

export async function updateChapterAdmin(chapterId: string, title: string, body: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.from('chapters').update({ title, body }).eq('id', chapterId)
  if (error) throw error
}
