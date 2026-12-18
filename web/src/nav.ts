// Tiny hash router: #/ = play, #/puzzles, #/puzzles/library, #/puzzles/<id> (practice)
// and #/puzzles/train/<id> (rated); #/puzzles/mine[/<id>] (your own mistakes); #/learn and #/learn/<lesson>;
// #/settings, #/train[/openings|pips|race], #/tournament/<id>;
// #/friend/<game id> (a game against a friend) and #/join/<code> (an invite link).
// Hash URLs work from any static host and inside the installed phone app.
import { useEffect, useState } from 'react'

export type Route =
  | { page: 'play' }
  | { page: 'puzzles' }
  | { page: 'learn' }
  | { page: 'lesson'; id: string }
  | { page: 'library' }
  | { page: 'puzzle'; id: string; rated: boolean }
  | { page: 'mine'; id?: string }
  | { page: 'admin' }
  | { page: 'account' }
  | { page: 'progress' }
  | { page: 'friends' }
  | { page: 'analyse'; code?: string }
  | { page: 'friend'; id: string }
  | { page: 'join'; code: string }
  | { page: 'settings' }
  | { page: 'tournament'; id: string }
  | { page: 'trainer'; kind?: 'openings' | 'pips' | 'race' }

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (parts[0] === 'admin') return { page: 'admin' }
  if (parts[0] === 'settings') return { page: 'settings' }
  if (parts[0] === 'tournament' && parts[1]) return { page: 'tournament', id: decodeURIComponent(parts[1]) }
  if (parts[0] === 'train')
    return { page: 'trainer', kind: parts[1] === 'openings' || parts[1] === 'pips' || parts[1] === 'race' ? parts[1] : undefined }
  if (parts[0] === 'account') return { page: 'account' }
  if (parts[0] === 'progress') return { page: 'progress' }
  if (parts[0] === 'friends') return { page: 'friends' }
  if (parts[0] === 'analyse') return { page: 'analyse', code: parts[1] ? decodeURIComponent(parts[1]) : undefined }
  if (parts[0] === 'friend' && parts[1]) return { page: 'friend', id: decodeURIComponent(parts[1]) }
  if (parts[0] === 'join' && parts[1]) return { page: 'join', code: decodeURIComponent(parts[1]) }
  if (parts[0] === 'learn') return parts[1] ? { page: 'lesson', id: decodeURIComponent(parts[1]) } : { page: 'learn' }
  if (parts[0] !== 'puzzles') return { page: 'play' }
  if (parts[1] === 'library') return { page: 'library' }
  if (parts[1] === 'mine') return { page: 'mine', id: parts[2] ? decodeURIComponent(parts[2]) : undefined }
  if (parts[1] === 'train' && parts[2]) return { page: 'puzzle', id: decodeURIComponent(parts[2]), rated: true }
  if (parts[1]) return { page: 'puzzle', id: decodeURIComponent(parts[1]), rated: false }
  return { page: 'puzzles' }
}

export function href(r: Route): string {
  if (r.page === 'play') return '#/'
  if (r.page === 'admin') return '#/admin'
  if (r.page === 'settings') return '#/settings'
  if (r.page === 'tournament') return `#/tournament/${encodeURIComponent(r.id)}`
  if (r.page === 'trainer') return r.kind ? `#/train/${r.kind}` : '#/train'
  if (r.page === 'account') return '#/account'
  if (r.page === 'progress') return '#/progress'
  if (r.page === 'friends') return '#/friends'
  if (r.page === 'analyse') return r.code ? `#/analyse/${encodeURIComponent(r.code)}` : '#/analyse'
  if (r.page === 'friend') return `#/friend/${encodeURIComponent(r.id)}`
  if (r.page === 'join') return `#/join/${encodeURIComponent(r.code)}`
  if (r.page === 'puzzles') return '#/puzzles'
  if (r.page === 'learn') return '#/learn'
  if (r.page === 'lesson') return `#/learn/${encodeURIComponent(r.id)}`
  if (r.page === 'library') return '#/puzzles/library'
  if (r.page === 'mine') return r.id ? `#/puzzles/mine/${encodeURIComponent(r.id)}` : '#/puzzles/mine'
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
