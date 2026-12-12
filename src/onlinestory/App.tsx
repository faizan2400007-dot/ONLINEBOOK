import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { openChat } from './chat-store'
import { PulseDot } from './PulseDot'
import { Link as RouterLink, useNavigate, useParams as useRouterParams, useSearch } from '@tanstack/react-router'
import { ArrowDown, ArrowLeft, ArrowRight, Bookmark, BookOpen, Menu, Search, SlidersHorizontal, Sun, Moon, Type, X } from 'lucide-react'
import { getSaved, toggleSaved, getProgress, saveProgress } from './lib/storage'

function Link({ to, className, children, ...rest }: { to: string; className?: string; children?: ReactNode; onClick?: () => void }) {
  const q = to.indexOf('?')
  const path = q >= 0 ? to.slice(0, q) : to
  const search = q >= 0 ? Object.fromEntries(new URLSearchParams(to.slice(q + 1))) : undefined
  return (
    <RouterLink to={path as never} search={search as never} className={className} {...rest}>
      {children}
    </RouterLink>
  )
}

function NavLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <RouterLink to={to as never} activeOptions={{ exact: true }}>
      {children}
    </RouterLink>
  )
}

function useParams(): { slug?: string } {
  return useRouterParams({ strict: false }) as { slug?: string }
}
import {
  fetchPublishedBooks,
  fetchBookAndChapters,
  fetchUserBookmarkIds,
  toggleUserBookmark,
  fetchRemoteProgress,
  saveRemoteProgress,
  fetchAllBooksAdmin,
  updateBookAdmin,
  fetchChaptersAdmin,
  updateChapterAdmin,
  getCoverUrl,
  getLocalCoverFallback,
} from './lib/library'
import type { LiveBook, LiveChapter } from './lib/library'
import { useAuth } from './auth/AuthProvider'
import { prepareChapters, presentDescription } from './lib/reading'

const genres = ['All','Romance','Mystery','Thriller','Horror','Fantasy','Adventure','Drama','Classic Literature','Short Stories','Children’s Stories']
const collections = [
  { value: 'All', label: 'All Collections' },
  { value: 'world-classics', label: 'World Classics' },
  { value: 'indian-classics', label: 'Indian Classics' },
  { value: 'modern-fiction', label: 'Modern Fiction' },
  { value: 'short-stories', label: 'Short Stories' },
  { value: 'childrens-stories', label: 'Children’s Stories' },
]
const coverPalettes = ['cover-rose','cover-blue','cover-gold','cover-green','cover-red','cover-garden','cover-night','cover-library']

function paletteFor(slug: string) {
  let h = 0
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0
  return coverPalettes[h % coverPalettes.length]
}

function formatCollection(col: string) {
  return collections.find((c) => c.value === col)?.label || col.replace(/-/g, ' ')
}

const UNVERIFIED_CLASSIC_COVER_SLUGS = new Set<string>()

function EditorialStar({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 1.5L13.9 9.1L21.5 7.2L15.4 12L21.5 16.8L13.9 14.9L12 22.5L10.1 14.9L2.5 16.8L8.6 12L2.5 7.2L10.1 9.1L12 1.5Z" fill="currentColor" opacity="0.9"/>
      <circle cx="12" cy="12" r="2.1" fill="currentColor"/>
    </svg>
  )
}


const PREFETCHED_URLS = new Set<string>()
function prefetchCoverBatch(booksList: LiveBook[]) {
  if (typeof window === 'undefined') return
  const urls: string[] = []
  for (const b of booksList) {
    const u = getCoverUrl(b.cover_path)
    if (u && !PREFETCHED_URLS.has(u)) {
      PREFETCHED_URLS.add(u)
      urls.push(u)
    }
  }
  let idx = 0
  const pump = () => {
    const end = Math.min(idx + 6, urls.length)
    while (idx < end) {
      const img = new Image()
      img.decoding = 'async'
      img.src = urls[idx++]
    }
    if (idx < urls.length) window.setTimeout(pump, 60)
  }
  pump()
}

function Cover({ book, large = false }: { book: LiveBook; large?: boolean }) {
  const coverNeedsReview = UNVERIFIED_CLASSIC_COVER_SLUGS.has(book.slug)
  const remote = coverNeedsReview ? null : getCoverUrl(book.cover_path)
  const local = !coverNeedsReview ? getLocalCoverFallback(book.cover_path) : null
  const [useLocal, setUseLocal] = useState(false)
  const [imgFailed, setImgFailed] = useState(false)
  useEffect(() => {
    setUseLocal(false)
    setImgFailed(false)
  }, [book.cover_path, book.slug])
  const src = imgFailed ? null : useLocal ? local : remote || local
  if (src) {
    return (
      <div className={`book-cover book-cover-img ${large ? 'large' : ''}`} aria-label={`Cover artwork for ${book.title}`}>
        <img
          src={src}
          alt={`${book.title} by ${book.author_name}`}
          loading="eager"
          decoding="async"
          fetchPriority={large ? "high" : "auto"}
          onError={() => {
            if (!useLocal && local && src !== local) setUseLocal(true)
            else setImgFailed(true)
          }}
        />
      </div>
    )
  }
  return (
    <div className={`book-cover ${paletteFor(book.slug)} ${large ? 'large' : ''}`} aria-label={`Cover artwork for ${book.title}`}>
      <div className="cover-grain" /><span className="cover-kicker">ONLINESTORY EDITION</span>
      <div className="cover-ornament"><EditorialStar size={28} /></div><div className="cover-title">{book.title}</div>
      <div className="cover-rule" /><div className="cover-author">{book.author_name}</div>
      <span className="cover-caption">{book.genre}</span>
    </div>
  )
}

export function Header() {
  const [menu, setMenu] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchClosing, setSearchClosing] = useState(false)
  const [portalActive, setPortalActive] = useState(false)
  const closeSearch = (after?: () => void) => {
    if (searchClosing) return
    setSearchClosing(true)
    window.setTimeout(() => { setSearchOpen(false); setSearchClosing(false); after?.() }, 260)
  }
  const [searchQuery, setSearchQuery] = useState('')
  const [searchGenre, setSearchGenre] = useState('All')
  const { user } = useAuth()
  const navigate = useNavigate()
  const { books, savedIds, onToggleSave } = useLiveCatalogue()

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return books
      .filter((b) => (searchGenre === 'All' || b.genre === searchGenre) && (!q || `${b.title} ${b.author_name} ${b.genre} ${b.collection}`.toLowerCase().includes(q)))
      .slice(0, q ? 48 : 24)
  }, [books, searchQuery, searchGenre])

  useEffect(() => {
    if (!searchOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeSearch() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searchOpen])

  return (
    <>
      <header className="site-header">
        <div className="brand-wrap"><Link className="brand" to="/"><span className="brand-mark"><BookOpen size={20} /></span><span>OnlineStory</span></Link><PulseDot /></div>
        <nav className={menu ? 'nav open' : 'nav'} onClick={() => setMenu(false)}>
          <NavLink to="/">Home</NavLink>
          <NavLink to="/library">Explore</NavLink>
          <RouterLink to={'/' as never} hash="categories" activeOptions={{ exact: true, includeHash: true }}>Categories</RouterLink>
          <RouterLink to={'/' as never} hash="about" activeOptions={{ exact: true, includeHash: true }}>About</RouterLink>
          <NavLink to="/my-books">My Books</NavLink>
          <RouterLink to={(user ? '/profile' : '/login') as never} className="mobile-only">{user ? 'My Account' : 'Sign In'}</RouterLink>
        </nav>
        <div className="header-actions">
          <button className="header-search-btn" onClick={() => setSearchOpen(true)} aria-label="Open book search"><Search size={16} /></button>
          <Link className="sign-in" to={user ? '/profile' : '/login'}>{user ? 'My Account' : 'Sign In'} <ArrowRight size={14} /></Link>
          <button className="mobile-menu" onClick={() => setMenu(!menu)} aria-label="Toggle menu">{menu ? <X /> : <Menu />}</button>
        </div>
      </header>
      <div className={`portal-veil ${portalActive ? 'active' : ''}`} />
      {searchOpen && (
        <div className={`search-overlay ${searchClosing ? 'closing' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) closeSearch() }}>
          <div className="search-overlay-inner">
            <div className="search-overlay-top">
              <div><div className="eyebrow">INSTANT LIBRARY SEARCH</div><h2 className="search-overlay-heading">Find your next <em>story.</em></h2></div>
              <button className="search-overlay-close" onClick={() => closeSearch()} aria-label="Close search"><X size={18} /></button>
            </div>
            <form
              className="search-overlay-bar"
              onSubmit={(e) => {
                e.preventDefault()
                const active = document.activeElement as HTMLElement | null
                active?.blur()
                e.currentTarget.querySelector('input')?.blur()
                if (searchQuery.trim().toLowerCase() === 'faizanji') {
                  setPortalActive(true)
                  window.setTimeout(() => {
                    setSearchOpen(false)
                    setSearchClosing(false)
                    setSearchQuery('')
                    setPortalActive(false)
                    openChat()
                  }, 420)
                }
              }}
            >
              <Search size={18} />
              <input
                type="search"
                name="book-search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Type a book title, author, or genre..."
              />
              <button type="submit" className="search-enter-btn">Enter</button>
            </form>
            <div className="search-overlay-chips">
              {genres.slice(0, 8).map((g) => (
                <button key={g} className={`search-chip ${searchGenre === g ? 'active' : ''}`} onClick={() => setSearchGenre(g)}>{g}</button>
              ))}
            </div>
            <div className="search-overlay-meta">
              <span>{searchMatches.length} {searchQuery ? 'MATCHING STORIES' : 'POPULAR STORIES'}</span>
              <button className="admin-btn" onClick={() => closeSearch(() => navigate({ to: '/library' }))}>View full library →</button>
            </div>
            <div className="search-overlay-grid">
              {searchMatches.map((b, idx) => (
                <div key={b.id} className="search-pop-card" style={{ animationDelay: `${Math.min(idx, 11) * 30}ms` }} onClick={() => closeSearch()}>
                  <BookCard book={b} savedIds={savedIds} onToggleSave={onToggleSave} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function BookCard({ book, savedIds, onToggleSave }: { book: LiveBook; savedIds: string[]; onToggleSave: (bookId: string) => void }) {
  const saved = savedIds.includes(book.id)
  const navigate = useNavigate()
  return (
    <article className="book-card">
      <div className="book-card-art" onClick={() => navigate({ to: '/book/$slug', params: { slug: book.slug } })}>
        <Cover book={book} />
        <span className="card-glow" aria-hidden="true" />
        <div className="book-card-quick"><span>Read story</span><ArrowRight size={13} /></div>
        <button
          className={`save-button ${saved ? 'saved' : ''}`}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggleSave(book.id) }}
          aria-label="Save book"
        >
          <Bookmark size={16} fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="book-card-meta">
        <div className="eyebrow">{book.genre} · {formatCollection(book.collection)}</div>
        <Link to={`/book/${book.slug}`} className="book-title">{book.title}</Link>
        <div className="book-author">{book.author_name}</div>
      </div>
    </article>
  )
}

function useLiveCatalogue() {
  const { user } = useAuth()
  const [books, setBooks] = useState<LiveBook[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savedIds, setSavedIds] = useState<string[]>(getSaved())

  const loadCatalogue = () => {
    setLoading(true)
    setError(null)
    return fetchPublishedBooks()
      .then((rows) => { setBooks(rows) })
      .catch((err: unknown) => {
        setBooks([])
        setError(err instanceof Error ? err.message : 'Unable to load books from Supabase.')
      })
      .finally(() => { setLoading(false) })
  }

  useEffect(() => {
    let alive = true
    fetchPublishedBooks()
      .then((rows) => { if (alive) { setBooks(rows); setError(null); prefetchCoverBatch(rows) } })
      .catch((err: unknown) => {
        if (alive) {
          setBooks([])
          setError(err instanceof Error ? err.message : 'Unable to load books from Supabase.')
        }
      })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!user) { setSavedIds(getSaved()); return }
    let alive = true
    fetchUserBookmarkIds(user.id).then((ids) => { if (alive) setSavedIds(ids) })
    return () => { alive = false }
  }, [user?.id])

  const onToggleSave = async (bookId: string) => {
    if (!user) {
      setSavedIds(toggleSaved(bookId))
      return
    }
    const currentlySaved = savedIds.includes(bookId)
    setSavedIds((prev) => currentlySaved ? prev.filter((id) => id !== bookId) : [...prev, bookId])
    try {
      await toggleUserBookmark(user.id, bookId, currentlySaved)
    } catch {
      setSavedIds((prev) => currentlySaved ? [...prev, bookId] : prev.filter((id) => id !== bookId))
    }
  }

  return { books, loading, error, reloadCatalogue: loadCatalogue, savedIds, onToggleSave }
}

export function Home() {
  const { books, loading, error: catalogueError, reloadCatalogue, savedIds, onToggleSave } = useLiveCatalogue()
  const featured = useMemo(() => {
    const eligible = books.filter((b) => b.slug !== 'gitanjali')
    const base = eligible.filter((b) => b.is_featured)
    const romanticExtras = eligible.filter((b) => !base.some((x) => x.id === b.id) && b.genre === 'Romance')
    const fallbackExtras = eligible.filter((b) => !base.some((x) => x.id === b.id) && !romanticExtras.some((x) => x.id === b.id))
    return [...base, ...romanticExtras, ...fallbackExtras].slice(0, 6)
  }, [books])
  const spotlight = books.find((b) => b.slug === 'the-map-of-forgotten-stars') || books[0]

  const placeholderBook = (title: string, author_name: string, slug: string, genre: string): LiveBook => ({
    id: slug, slug, title, author_name, description: '', cover_path: `book-covers/${slug}.webp`, language: 'en', genre, collection: 'world-classics', publication_year: null, status: 'published', is_featured: true,
  })

  const heroMain = books[0] || placeholderBook('Pride and Prejudice', 'Jane Austen', 'pride-and-prejudice', 'Romance')
  const floatA = books[1] || placeholderBook('Jane Eyre', 'Charlotte Brontë', 'jane-eyre', 'Classic Literature')
  const floatB = books[2] || placeholderBook('Gitanjali', 'Rabindranath Tagore', 'gitanjali', 'Classic Literature')
  const floatC = books[3] || placeholderBook('The Map of Forgotten Stars', 'OnlineStory Originals', 'the-map-of-forgotten-stars', 'Mystery')

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow light"><span className="eyebrow-line" /> A HOME FOR THE IMAGINATION</div>
          <h1>
            Some stories<br />stay with us<br /><em>forever.</em>
          </h1>
          <p>Discover stories worth getting lost in. A collection of timeless classics and extraordinary new voices.</p>
          <div className="hero-buttons">
            <Link className="button button-cream" to="/library">Explore the Library <ArrowRight size={16} /></Link>
            <a className="text-button" href="#featured"><span className="play-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg></span> Discover Stories</a>
          </div>
          <div className="hero-foot"><span>EST. FOR THE LOVE OF STORIES</span><span>SCROLL TO EXPLORE <ArrowDown size={13} /></span></div>
        </div>
        <div className="hero-art">
          <div className="window-glow" /><div className="hero-floating-note">A world<br />between<br />the pages.</div>
          <div className="hero-stack"><div className="stack-book stack-one" /><div className="stack-book stack-two" /><div className="stack-book stack-three" /></div>
          <div className="hero-book"><Cover book={heroMain} large /></div>
          <div className="floating-book floating-book-a"><Cover book={floatA} /></div>
          <div className="floating-book floating-book-b"><Cover book={floatB} /></div>
          <div className="floating-book floating-book-c"><Cover book={floatC} /></div>
          <div className="hero-spark spark-a"><EditorialStar size={18} /></div><div className="hero-spark spark-b"><EditorialStar size={22} /></div><div className="hero-spark spark-c"><EditorialStar size={13} /></div>
          <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
        </div>
      </section>
      <section className="intro-strip"><span>READ SLOWLY</span><span className="intro-star"><EditorialStar size={14} /></span><span>STAY CURIOUS</span><span className="intro-star"><EditorialStar size={14} /></span><span>FIND YOUR NEXT WORLD</span></section>
      <section className="editorial-note"><div className="eyebrow">A SMALL INVITATION</div><p>Leave the noise behind.<br /><em>There's a whole world</em> waiting between the pages.</p><span className="editorial-note-mark"><EditorialStar size={72} /></span></section>
      <section className="section featured-section" id="featured">
        <div className="section-heading">
          <div><div className="eyebrow">A FEW PLACES TO BEGIN</div><h2>Timeless reads,<br /><em>handpicked for you.</em></h2></div>
          <Link className="underlined-link" to="/library">View the library <ArrowRight size={15} /></Link>
        </div>
        {loading ? (
          <div className="empty-state"><p>Loading library…</p></div>
        ) : catalogueError ? (
          <div className="empty-state">
            <BookOpen size={30} />
            <h3>Unable to reach the library</h3>
            <p>{catalogueError}</p>
            <button className="button button-dark" onClick={() => void reloadCatalogue()}>Retry</button>
          </div>
        ) : featured.length ? (
          <div className="book-grid">{featured.map((b) => <BookCard key={b.id} book={b} savedIds={savedIds} onToggleSave={onToggleSave} />)}</div>
        ) : (
          <div className="empty-state">
            <BookOpen size={30} />
            <h3>No published books yet</h3>
            <p>Publish cleared titles in the Content Studio (/admin) to display them here.</p>
          </div>
        )}
      </section>
      <section className="category-section" id="categories">
        <div className="section-heading"><div><div className="eyebrow">FOLLOW YOUR CURIOSITY</div><h2>Every mood has<br /><em>a story.</em></h2></div><p>From page-turning mysteries to stories that feel like home, find the world you want to step into.</p></div>
        <div className="genre-grid">{genres.slice(1, 9).map((g, i) => <Link to={`/library?genre=${encodeURIComponent(g)}`} className={`genre-tile genre-${i}`} key={g}><span>0{i + 1}</span><strong>{g}</strong><ArrowUpRight /></Link>)}</div>
      </section>
      {spotlight && (
        <section className="feature-story">
          <div className="feature-story-image"><div className="library-window" /><div className="feature-book"><Cover book={spotlight} large /></div></div>
          <div className="feature-story-copy">
            <div className="eyebrow light">SPOTLIGHT STORY</div>
            <h2>{spotlight.title}<em>.</em></h2>
            <p>{presentDescription(spotlight)}</p>
            <Link to={`/book/${spotlight.slug}`} className="button button-cream">Discover the story <ArrowRight size={16} /></Link>
            <span className="feature-index">{spotlight.genre.toUpperCase()} · {spotlight.author_name.toUpperCase()}</span>
          </div>
        </section>
      )}
      <section className="about-section" id="about"><div className="about-mark">“</div><div className="about-copy"><div className="eyebrow">A LITTLE ABOUT US</div><h2>For the stories<br />that <em>stay.</em></h2><p>Stories connect us to worlds beyond our own. OnlineStory is a place to discover timeless classics, explore new voices, and lose yourself in stories worth remembering.</p><Link className="underlined-link" to="/library">Find your next read <ArrowRight size={15} /></Link></div><div className="about-side-note">A QUIET CORNER<br />OF THE INTERNET<br />FOR BOOK LOVERS.</div></section>
      <section className="writer-cta"><div className="eyebrow light">HAVE A STORY TO TELL?</div><h2>Every great story<br />starts <em>somewhere.</em></h2><p>We're making room for new voices. Bring us the story you've been carrying.</p><a className="button button-cream" href="mailto:hello@onlinestory.site?subject=Story%20Submission">Share your story <ArrowRight size={16} /></a></section>
      <Footer />
    </>
  )
}

function ArrowUpRight() { return <ArrowRight className="genre-arrow" size={18} /> }

export function Footer() {
  return (
    <footer className="footer">
      <Link className="brand" to="/"><span className="brand-mark"><BookOpen size={19} /></span>OnlineStory</Link>
      <span>Some stories stay with us forever.</span>
      <div><Link to="/library">Explore</Link><Link to="/my-books">My Books</Link><Link to="/admin">Studio</Link><a href="mailto:hello@onlinestory.site">Contact</a></div>
      <small>© {new Date().getFullYear()} OnlineStory. Made for readers.</small>
    </footer>
  )
}

export function LibraryPage() {
  const search = useSearch({ strict: false }) as { genre?: string }
  const { books, loading, error: catalogueError, reloadCatalogue, savedIds, onToggleSave } = useLiveCatalogue()
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState(search.genre || 'All')
  const [collection, setCollection] = useState('All')
  const [sort, setSort] = useState('Featured')

  useEffect(() => {
    setGenre(search.genre || 'All')
  }, [search.genre])

  const filtered = useMemo(() => (
    books
      .filter((b) =>
        (genre === 'All' || b.genre === genre) &&
        (collection === 'All' || b.collection === collection) &&
        `${b.title} ${b.author_name} ${b.genre}`.toLowerCase().includes(query.toLowerCase())
      )
      .sort((a, b) =>
        sort === 'Title A–Z' ? a.title.localeCompare(b.title)
        : sort === 'Title Z–A' ? b.title.localeCompare(a.title)
        : Number(b.is_featured) - Number(a.is_featured)
      )
  ), [books, query, genre, collection, sort])

  return (
    <>
      <main className="page-shell">
        <div className="page-kicker"><span className="eyebrow">THE COLLECTION</span><span>AN OPEN SHELF FOR CURIOUS MINDS</span></div>
        <div className="library-title-row">
          <div><h1>Our <em>library.</em></h1><p>Find a story to meet you where you are.</p></div>
          <div className="library-count"><strong>{filtered.length.toString().padStart(2, '0')}</strong><span>BOOKS TO EXPLORE</span></div>
        </div>
        <div className="library-tools">
          <label className="search-box"><Search size={18} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by title, author, or keyword..." /></label>
          <label className="select-wrap"><SlidersHorizontal size={15} /><select value={genre} onChange={(e) => setGenre(e.target.value)}>{genres.map((g) => <option key={g}>{g}</option>)}</select></label>
          <select className="plain-select" value={collection} onChange={(e) => setCollection(e.target.value)}>{collections.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
          <select className="plain-select" value={sort} onChange={(e) => setSort(e.target.value)}><option>Featured</option><option>Title A–Z</option><option>Title Z–A</option></select>
        </div>
        <div className="library-results"><span>{loading ? 'LOADING…' : `${filtered.length} STORIES`}</span><span>CURATED FOR YOUR NEXT QUIET MOMENT</span></div>
        {!loading && !catalogueError && filtered.length ? (
          <div className="book-grid library-grid">{filtered.map((b) => <BookCard key={b.id} book={b} savedIds={savedIds} onToggleSave={onToggleSave} />)}</div>
        ) : loading ? (
          <div className="empty-state"><p>Loading published books…</p></div>
        ) : catalogueError ? (
          <div className="empty-state">
            <BookOpen size={30} />
            <h3>Unable to load stories</h3>
            <p>{catalogueError}</p>
            <button className="button button-dark" onClick={() => void reloadCatalogue()}>Retry</button>
          </div>
        ) : (
          <div className="empty-state">
            <BookOpen size={30} />
            <h3>No stories found</h3>
            <p>Try another title or clear your filters.</p>
            <button className="button button-dark" onClick={() => { setQuery(''); setGenre('All'); setCollection('All') }}>Clear filters</button>
          </div>
        )}
      </main>
      <Footer />
    </>
  )
}

export function BookDetail() {
  const { slug } = useParams()
  const { savedIds, onToggleSave } = useLiveCatalogue()
  const [data, setData] = useState<{ book: LiveBook; chapters: LiveChapter[] } | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    if (!slug) { setLoading(false); return }
    fetchBookAndChapters(slug)
      .then((res) => { if (alive) setData(res) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [slug])

  if (loading) return <main className="empty-state not-found"><p>Loading story…</p></main>
  if (!data) return <NotFound />
  const book = data.book
  const chapters = prepareChapters(data.chapters)
  const saved = savedIds.includes(book.id)

  return (
    <main className="detail-page">
      <Link className="back-link" to="/library"><ArrowLeft size={15} /> Back to library</Link>
      <div className="detail-layout">
        <div className="detail-cover"><Cover book={book} large /></div>
        <div className="detail-copy">
          <div className="eyebrow">{formatCollection(book.collection).toUpperCase()} · {book.genre}</div>
          <h1>{book.title}<em>.</em></h1>
          <div className="detail-author">By {book.author_name}{book.publication_year ? ` · ${book.publication_year}` : ''}</div>
          <p>{presentDescription(book)}</p>
          <div className="detail-facts">
            <div><span>FORMAT</span><strong>Online reading</strong></div>
            <div><span>CHAPTERS</span><strong>{chapters.length}</strong></div>
            <div><span>LANGUAGE</span><strong>{book.language.toUpperCase()}</strong></div>
          </div>
          <div className="detail-actions">
            {chapters.length > 0 && <Link to={`/read/${book.slug}`} className="button button-dark">Start reading <ArrowRight size={16} /></Link>}
            <button className="button button-outline" onClick={() => onToggleSave(book.id)}>
              <Bookmark size={16} fill={saved ? 'currentColor' : 'none'} />{saved ? 'Saved to My Books' : 'Save for later'}
            </button>
          </div>
          <div className="chapter-preview">
            <div className="eyebrow">INSIDE THIS BOOK</div>
            {chapters.length ? (
              chapters.map((c, i) => (
                <Link key={c.id} to={`/read/${book.slug}?chapter=${i}`}>
                  <span>{String(i + 1).padStart(2, '0')}</span>{c.title}<ArrowRight size={14} />
                </Link>
              ))
            ) : (
              <p className="detail-author">No chapters are loaded for this title yet.</p>
            )}
          </div>
        </div>
      </div>
      <Footer />
    </main>
  )
}

export function Reader() {
  const { slug } = useParams()
  const { user } = useAuth()
  const [data, setData] = useState<{ book: LiveBook; chapters: LiveChapter[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const search = useSearch({ strict: false }) as { chapter?: number }
  const [font, setFont] = useState(20)
  const [theme, setTheme] = useState('paper')
  const [chapter, setChapter] = useState(Number(search.chapter ?? 0) || 0)
  const [progress, setProgress] = useState(getProgress(slug || ''))
  const chapters = useMemo(() => (data ? prepareChapters(data.chapters) : []), [data])

  useEffect(() => {
    let alive = true
    if (!slug) { setLoading(false); return }
    fetchBookAndChapters(slug)
      .then(async (res) => {
        if (!alive) return
        setData(res)
        if (res && user) {
          const remote = await fetchRemoteProgress(user.id, res.book.id)
          if (alive && remote !== null) setProgress(remote)
        }
      })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [slug, user?.id])

  useEffect(() => {
    if (!data) return
    const update = () => {
      const el = document.querySelector('.reading-text')
      if (!el) return
      const rect = el.getBoundingClientRect()
      const total = el.scrollHeight - window.innerHeight
      const passed = Math.max(0, Math.min(total, -rect.top + window.innerHeight * 0.2))
      const next = Math.max(progress, Math.round((chapter + passed / Math.max(total, 1)) / Math.max(chapters.length || 1, 1) * 100))
      if (next !== progress) {
        setProgress(next)
        saveProgress(data.book.slug, next)
        void saveRemoteProgress(user?.id, data.book.id, chapters[chapter]?.id ?? null, next)
      }
    }
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [chapter, progress, data, chapters, user?.id])

  if (loading) return <main className="empty-state not-found"><p>Opening reader…</p></main>
  if (!data) return <NotFound />
  const book = data.book
  if (!chapters.length) return <NotFound />
  const current = chapters[chapter] || chapters[0]

  return (
    <main className={`reader-page reader-${theme}`}>
      <div className="reader-top">
        <Link to={`/book/${book.slug}`}><ArrowLeft size={16} /> Back to book</Link>
        <div><strong>{book.title}</strong><span> · {current.title}</span></div>
        <div className="reader-controls">
          <button className="font-btn-sm" onClick={() => setFont(Math.max(14, font - 2))} aria-label="Decrease font">t</button>
          <button className="font-btn-lg" onClick={() => setFont(Math.min(30, font + 2))} aria-label="Increase font">T</button>
          <button onClick={() => setTheme(theme === 'paper' ? 'sepia' : theme === 'sepia' ? 'dark' : 'paper')} aria-label="Change theme">{theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />}</button>
        </div>
      </div>
      <div className="reader-progress"><span style={{ width: `${progress}%` }} /></div>
      <div className="reader-layout">
        <aside className="reader-toc">
          <div className="eyebrow">CONTENTS</div>
          {chapters.map((c, i) => (
            <button className={chapter === i ? 'active' : ''} key={c.id} onClick={() => { setChapter(i); window.scrollTo(0, 0) }}>
              <span>{String(i + 1).padStart(2, '0')}</span>{c.title}
            </button>
          ))}
        </aside>
        <article key={chapter} className="reading-text" style={{ fontSize: font }}>
          <div style={{ textAlign: 'center' }}><span className="reading-meta-pill">{Math.max(1, Math.round((current.body || '').split(/\s+/).length / 220))} min read</span></div>
          <div className="eyebrow">{book.author_name.toUpperCase()}</div>
          <h1>{current.title}</h1>
          <div className="reading-rule"><EditorialStar size={16} /></div>
          {current.body.split(/\n\n+/).map((p, i) => (
            <p key={i}>
              {p.split('\n').map((line, j) => (
                <span key={j}>{j > 0 && <br />}{line}</span>
              ))}
            </p>
          ))}
          <div className="reader-next">
            <button disabled={chapter === 0} onClick={() => { setChapter(chapter - 1); window.scrollTo(0, 0) }}><ArrowLeft size={15} /> Previous</button>
            <button
              disabled={chapter >= chapters.length - 1}
              onClick={() => {
                const n = Math.min(chapter + 1, chapters.length - 1)
                setChapter(n)
                const p = Math.round(((n + 1) / chapters.length) * 100)
                setProgress(p)
                saveProgress(book.slug, p)
                void saveRemoteProgress(user?.id, book.id, chapters[n]?.id ?? null, p)
                window.scrollTo(0, 0)
              }}
            >
              Next chapter <ArrowRight size={15} />
            </button>
          </div>
          <div className="reader-progress-label">{progress || Math.round(((chapter + 1) / chapters.length) * 100)}% OF THIS BOOK</div>
        </article>
      </div>
    </main>
  )
}

export function MyBooks() {
  const { books, loading, error: catalogueError, reloadCatalogue, savedIds, onToggleSave } = useLiveCatalogue()
  const mine = books.filter((b) => savedIds.includes(b.id))
  return (
    <>
      <main className="page-shell my-books-page">
        <div className="eyebrow">YOUR PERSONAL SHELF</div>
        <h1 className="page-title">My <em>books.</em></h1>
        <p className="page-subtitle">A little corner for the stories you want to keep close.</p>
        {loading ? (
          <div className="empty-state"><p>Loading saved books…</p></div>
        ) : mine.length ? (
          <div className="book-grid library-grid">{mine.map((b) => <BookCard key={b.id} book={b} savedIds={savedIds} onToggleSave={onToggleSave} />)}</div>
        ) : (
          <div className="empty-state">
            <Bookmark size={30} />
            <h3>Your shelf is waiting</h3>
            <p>Save a story from the library and it will find a home here.</p>
            <Link className="button button-dark" to="/library">Explore the library</Link>
          </div>
        )}
      </main>
      <Footer />
    </>
  )
}

export function Admin() {
  const [tab, setTab] = useState('Overview')
  const [allBooks, setAllBooks] = useState<LiveBook[]>([])
  const [query, setQuery] = useState('')
  const [selectedBook, setSelectedBook] = useState<LiveBook | null>(null)
  const [chapters, setChapters] = useState<LiveChapter[]>([])
  const [notice, setNotice] = useState('')

  const reload = async () => {
    const rows = await fetchAllBooksAdmin()
    setAllBooks(rows)
  }

  useEffect(() => { void reload() }, [])

  const togglePublish = async (b: LiveBook) => {
    const nextStatus = b.status === 'published' ? 'draft' : 'published'
    await updateBookAdmin(b.id, { status: nextStatus })
    setNotice(`${b.title} is now ${nextStatus}.`)
    await reload()
  }

  const toggleFeatured = async (b: LiveBook) => {
    await updateBookAdmin(b.id, { is_featured: !b.is_featured })
    setNotice(`${b.title} featured flag updated.`)
    await reload()
  }

  const openChapters = async (b: LiveBook) => {
    setSelectedBook(b)
    setTab('Chapters')
    const ch = await fetchChaptersAdmin(b.id)
    setChapters(ch)
  }

  const filtered = allBooks.filter((b) => `${b.title} ${b.author_name} ${b.collection}`.toLowerCase().includes(query.toLowerCase()))
  const publishedCount = allBooks.filter((b) => b.status === 'published').length
  const draftCount = allBooks.filter((b) => b.status === 'draft').length
  const featuredCount = allBooks.filter((b) => b.is_featured).length

  return (
    <main className="admin-page">
      <aside className="admin-side">
        <Link className="brand" to="/"><BookOpen />OnlineStory</Link>
        <div className="eyebrow">WORKSPACE</div>
        {['Overview', 'Books', 'Chapters'].map((t) => (
          <button className={tab === t ? 'active' : ''} onClick={() => setTab(t)} key={t}>{t}</button>
        ))}
        <Link to="/" className="admin-back">← Back to website</Link>
      </aside>
      <section className="admin-main">
        <div className="admin-top">
          <div><div className="eyebrow">CONTENT STUDIO</div><h1>{tab}</h1></div>
          <span className="demo-tag">LIVE SUPABASE</span>
        </div>
        {notice && <div className="auth-success" style={{ marginBottom: 16 }}>{notice}</div>}
        {tab === 'Overview' && (
          <>
            <div className="admin-stats">
              {[[String(allBooks.length), 'Total books'], [String(publishedCount), 'Published'], [String(draftCount), 'Drafts'], [String(featuredCount), 'Featured']].map(([n, l]) => (
                <div key={l}><strong>{n}</strong><span>{l}</span></div>
              ))}
            </div>
            <div className="admin-panel">
              <h3>Catalogue status</h3>
              <p>Use the Books tab to publish cleared titles or manage featured selections. Draft books remain hidden from public visitors.</p>
            </div>
          </>
        )}
        {tab === 'Books' && (
          <div className="admin-panel">
            <div className="library-tools" style={{ marginBottom: 16 }}>
              <label className="search-box"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter books by title, author, or collection..." /></label>
            </div>
            <div className="admin-table">
              {filtered.map((b) => (
                <div key={b.id}>
                  <span><strong>{b.title}</strong></span>
                  <small>{b.author_name} · {formatCollection(b.collection)}</small>
                  <div className="admin-actions-row">
                    <span className={`status ${b.status}`}>{b.status}</span>
                    <button className="admin-btn" onClick={() => void togglePublish(b)}>{b.status === 'published' ? 'Unpublish' : 'Publish'}</button>
                    <button className="admin-btn" onClick={() => void toggleFeatured(b)}>{b.is_featured ? 'Unfeature' : 'Feature'}</button>
                    <button className="admin-btn" onClick={() => void openChapters(b)}>Chapters</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {tab === 'Chapters' && (
          <div className="admin-panel">
            <h3>{selectedBook ? `${selectedBook.title} — Chapters (${chapters.length})` : 'Select a book from the Books tab'}</h3>
            {chapters.map((c) => (
              <div key={c.id} style={{ padding: '14px 0', borderTop: '1px solid var(--line)' }}>
                <strong>{c.position}. {c.title}</strong>
                <p>{c.body.slice(0, 220)}{c.body.length > 220 ? '…' : ''}</p>
                <button
                  className="admin-btn"
                  onClick={async () => {
                    const nextTitle = window.prompt('Chapter title', c.title)
                    if (!nextTitle) return
                    await updateChapterAdmin(c.id, nextTitle, c.body)
                    setNotice('Chapter updated.')
                    if (selectedBook) await openChapters(selectedBook)
                  }}
                >
                  Rename chapter
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}

export function NotFound() {
  return <main className="empty-state not-found"><BookOpen size={34} /><h2>This page has wandered off.</h2><p>Let's find you another story.</p><Link className="button button-dark" to="/">Return home</Link></main>
}

