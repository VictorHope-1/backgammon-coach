// Tournaments on the Friends page: the ones you're in, and setting up a new one.
import { useEffect, useState } from 'react'
import { Icon } from '../components/ui'
import type { ClockControl } from '../game/online'
import { navigate, href } from '../nav'
import { createTournament, listTournaments, type Person, type TournamentSummary } from './api'
import { MatchOptionsPicker } from './MatchOptions'

export function TournamentsCard({ people, onError }: { people: Person[] | null; onError: (e: string | null) => void }) {
  const [list, setList] = useState<TournamentSummary[] | null>(null)
  const [making, setMaking] = useState(false)
  const [name, setName] = useState('')
  const [format, setFormat] = useState<'knockout' | 'roundrobin'>('knockout')
  const [opts, setOpts] = useState<{ length: number; clock: ClockControl; rated: boolean }>({ length: 3, clock: 'none', rated: false })
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    listTournaments()
      .then(setList)
      .catch(() => setList([]))
  }, [])

  const toggle = (u: string) => {
    const next = new Set(picked)
    if (next.has(u)) next.delete(u)
    else next.add(u)
    setPicked(next)
  }
  const max = format === 'knockout' ? 16 : 8
  const count = picked.size + 1

  const create = async () => {
    onError(null)
    setBusy(true)
    try {
      const t = await createTournament({ name: name.trim(), format, length: opts.length, clock: opts.clock, players: [...picked] })
      navigate({ page: 'tournament', id: t.id })
    } catch (e) {
      onError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <section className="card friendsCard">
      <div className="cardHead">
        <h2>Tournaments</h2>
        {!making && (
          <button className="btn secondary sm" onClick={() => setMaking(true)}>
            New tournament
          </button>
        )}
      </div>
      {making && (
        <div className="tourForm">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Christmas cup" maxLength={40} aria-label="Tournament name" />
          <div className="segmented" role="radiogroup" aria-label="Format">
            <button role="radio" aria-checked={format === 'knockout'} className={format === 'knockout' ? 'on' : ''} onClick={() => setFormat('knockout')}>
              Knockout
            </button>
            <button role="radio" aria-checked={format === 'roundrobin'} className={format === 'roundrobin' ? 'on' : ''} onClick={() => setFormat('roundrobin')}>
              Round robin
            </button>
          </div>
          <small className="muted">
            {format === 'knockout' ? 'Lose a match and you are out. Up to 16 players.' : 'Everyone plays everyone once. Up to 8 players.'}
          </small>
          <MatchOptionsPicker value={opts} onChange={setOpts} showRated={false} />
          <div className="eyebrow">Who's playing (you're in already)</div>
          {people && people.length === 0 && <small className="muted">Add some friends first. People you play are added for you.</small>}
          <div className="tourPick">
            {people?.map((p) => (
              <label key={p.username} className={picked.has(p.username) ? 'on' : ''}>
                <input type="checkbox" checked={picked.has(p.username)} onChange={() => toggle(p.username)} />
                {picked.has(p.username) && <Icon name="check" size={14} />}
                {p.username}
              </label>
            ))}
          </div>
          <div className="btnRow">
            <button className="btn primary" disabled={busy || !name.trim() || count < 3 || count > max} onClick={create}>
              Start with {count} players
            </button>
            <button className="btn ghost" onClick={() => setMaking(false)}>
              Cancel
            </button>
          </div>
          {count > max && <small className="muted">That's more than {max}. Take some out or pick a knockout.</small>}
          <small className="muted">The matches are set up straight away and everyone gets a notification.</small>
        </div>
      )}
      {list && list.length === 0 && !making && <div className="empty">Set up a knockout or a round robin for a group of friends.</div>}
      {list && list.length > 0 && (
        <div className="friendList tourList">
          {list.map((t) => (
            <a key={t.id} className="friendRow" href={href({ page: 'tournament', id: t.id })}>
              <span className="who">
                <strong>{t.name}</strong>
                <small className="muted">
                  {t.format === 'knockout' ? 'Knockout' : 'Round robin'} · {t.players} players ·{' '}
                  {t.status === 'done' ? `${t.winner} won` : t.status === 'cancelled' ? 'called off' : t.yourMatch ? 'your match is ready' : 'in progress'}
                </small>
              </span>
              <Icon name="next" />
            </a>
          ))}
        </div>
      )}
    </section>
  )
}
