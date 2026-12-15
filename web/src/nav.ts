// Tiny hash router: #/ = play, #/puzzles, #/puzzles/library, #/puzzles/<id> (practice)
// and #/puzzles/train/<id> (rated); #/learn and #/learn/<lesson>; #/admin.
// Hash URLs work from any static host and inside the installed phone app.
import { useEffect, useState } from 'react'

export type Route =
  | { page: 'play' }
  | { page: 'puzzles' }
  | { page: 'learn' }
  | { page: 'admin' }
  | { page: 'lesson'; id: string }
  | { page: 'library' }
  | { page: 'puzzle'; id: string; rated: boolean }

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (parts[0] === 'admin') return { page: 'admin' }
  if (parts[0] === 'learn') return parts[1] ? { page: 'lesson', id: decodeURIComponent(parts[1]) } : { page: 'learn' }
  if (parts[0] !== 'puzzles') return { page: 'play' }
  if (parts[1] === 'library') return { page: 'library' }
  if (parts[1] === 'train' && parts[2]) return { page: 'puzzle', id: decodeURIComponent(parts[2]), rated: true }
  if (parts[1]) return { page: 'puzzle', id: decodeURIComponent(parts[1]), rated: false }
  return { page: 'puzzles' }
}

export function href(r: Route): string {
  if (r.page === 'play') return '#/'
  if (r.page === 'puzzles') return '#/puzzles'
  if (r.page === 'learn') return '#/learn'
  if (r.page === 'admin') return '#/admin'
  if (r.page === 'lesson') return `#/learn/${encodeURIComponent(r.id)}`
  if (r.page === 'library') return '#/puzzles/library'
  return r.rated ? `#/puzzles/train/${encodeURIComponent(r.id)}` : `#/puzzles/${encodeURIComponent(r.id)}`
}

export function navigate(r: Route) {
  location.hash = href(r)
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash))
  useEffect(() => {
    const on = () => {
      setRoute(parseRoute(location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}
