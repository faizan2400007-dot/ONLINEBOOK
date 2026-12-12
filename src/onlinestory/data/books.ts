export type Book = {
  id: string; slug: string; title: string; author: string; genre: string; type: 'Classic' | 'Modern'
  description: string; cover: string; year?: string; chapters: string[]; featured?: boolean
}

export const books: Book[] = [
  { id:'b1', slug:'pride-and-prejudice', title:'Pride and Prejudice', author:'Jane Austen', genre:'Romance', type:'Classic', year:'1813', featured:true, cover:'cover-rose', description:'A sparkling story of first impressions, family expectations, and the complicated journey from misunderstanding to love.', chapters:['Chapter 1','Chapter 2','Chapter 3'], },
  { id:'b2', slug:'jane-eyre', title:'Jane Eyre', author:'Charlotte Brontë', genre:'Classic Literature', type:'Classic', year:'1847', cover:'cover-blue', description:'An independent young woman searches for belonging, purpose, and a love that respects her spirit.', chapters:['Chapter 1','Chapter 2','Chapter 3'] },
  { id:'b3', slug:'the-great-gatsby', title:'The Great Gatsby', author:'F. Scott Fitzgerald', genre:'Drama', type:'Classic', year:'1925', cover:'cover-gold', description:'A portrait of ambition, longing, and the glittering promise of the American dream.', chapters:['Chapter 1','Chapter 2','Chapter 3'] },
  { id:'b4', slug:'little-women', title:'Little Women', author:'Louisa May Alcott', genre:'Drama', type:'Classic', year:'1868', cover:'cover-green', description:'Four sisters grow up, dream boldly, and discover what family, courage, and home mean to them.', chapters:['Chapter 1','Chapter 2','Chapter 3'] },
  { id:'b5', slug:'dracula', title:'Dracula', author:'Bram Stoker', genre:'Horror', type:'Classic', year:'1897', cover:'cover-red', description:'A chilling Gothic tale of an ancient mystery, an unsettling visitor, and a race against darkness.', chapters:['Chapter 1','Chapter 2','Chapter 3'] },
  { id:'b6', slug:'the-secret-garden', title:'The Secret Garden', author:'Frances Hodgson Burnett', genre:'Adventure', type:'Classic', year:'1911', cover:'cover-garden', description:'A hidden garden becomes the beginning of friendship, renewal, and unexpected wonder.', chapters:['Chapter 1','Chapter 2','Chapter 3'] },
  { id:'b7', slug:'the-time-machine', title:'The Time Machine', author:'H. G. Wells', genre:'Fantasy', type:'Classic', year:'1895', cover:'cover-night', description:'A daring journey through time opens a window onto strange futures and human possibility.', chapters:['Chapter 1','Chapter 2','Chapter 3'] },
  { id:'b8', slug:'the-last-library', title:'The Last Library', author:'OnlineStory Originals', genre:'Mystery', type:'Modern', featured:true, cover:'cover-library', description:'In a city that has forgotten how to read, one quiet librarian discovers a story that should not exist.', chapters:['The Door','The Catalogue','A Light Left On'] },
]

export const demoChapter = `It is a truth universally acknowledged, that a good story can take us somewhere we have never been.

There are rooms in the world that seem to keep their own time. A library is one of them. Dust turns slowly in the afternoon light, pages hold the warmth of the hands that opened them, and every shelf is a doorway waiting to be found.

The story begins, as so many important things do, with an ordinary day and a most unexpected discovery.

For a moment, stay here. Let the noise of the outside world grow quiet. Turn the page, and begin.`
