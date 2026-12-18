// Position codes, so positions can be pasted in from other programs and shared:
// - gnubg's Position ID (14 characters), as used by GNU Backgammon and many sites.
// - XG's XGID ("XGID=-b----E-C---eE---c-e----B-:0:0:1:52:0:0:0:0:10").
// - Our own share code: the position ID plus dice, cube and match score.
import type { Cube, Dice } from '../game/match'
import type { Position, Side } from '../game/rules'

/** Everything the analysis board needs. Player 0 (bottom) is always the one on roll. */
export interface Setup {
  pos: Position
  dice: Dice | null
  cube: Cube
  /** 0 = money game. */
  length: number
  score: [number, number]
  crawford: boolean
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** gnubg Position ID: the opponent's checkers then the player on roll's, as unary runs. */
export function positionId(pos: Position): string {
  const bytes = new Uint8Array(10)
  let bit = 0
  for (const side of [pos[1], pos[0]]) {
    for (let i = 0; i < 25; i++) {
      for (let k = 0; k < side[i]; k++) {
        bytes[bit >> 3] |= 1 << (bit & 7)
        bit++
      }
      bit++
    }
  }
  // 80 bits -> 14 base64 characters, no padding
  let out = ''
  let acc = 0
  let n = 0
  for (const b of bytes) {
    acc = (acc << 8) | b
    n += 8
    while (n >= 6) {
      out += B64[(acc >> (n - 6)) & 63]
      n -= 6
    }
  }
  if (n > 0) out += B64[(acc << (6 - n)) & 63]
  return out
}

export function parsePositionId(id: string): Position | null {
  const s = id.trim()
  if (!/^[A-Za-z0-9+/]{14}$/.test(s)) return null
  const bytes: number[] = []
  let acc = 0
  let n = 0
  for (const c of s) {
    acc = (acc << 6) | B64.indexOf(c)
    n += 6
    if (n >= 8) {
      bytes.push((acc >> (n - 8)) & 255)
      n -= 8
    }
  }
  const sides: Side[] = [new Array(25).fill(0), new Array(25).fill(0)]
  let side = 0
  let point = 0
  for (let bit = 0; bit < 80 && side < 2; bit++) {
    if (bytes[bit >> 3] & (1 << (bit & 7))) sides[side][point]++
    else if (++point === 25) {
      side++
      point = 0
    }
  }
  const pos: Position = [sides[1], sides[0]]
  return valid(pos) ? pos : null
}

/** 15 checkers or fewer each, and no point shared. */
export function valid(pos: Position): boolean {
  for (const s of pos) if (s.reduce((a, b) => a + b, 0) > 15) return false
  for (let i = 0; i < 24; i++) if (pos[0][i] && pos[1][23 - i]) return false
  return true
}

const flip = (p: Position): Position => [p[1], p[0]]

/** XGID, from the point of view of whoever is on roll (they become the bottom player). */
export function parseXgid(text: string): Setup | null {
  const m = /XGID=([-A-Pa-p]{26}):(-?\d+):(-?\d+):(-?1):(\d\d|D|B|R)?:(\d+):(\d+):(\d+):(\d+)/.exec(text.trim())
  if (!m) return null
  const [, board, cubeLog, owner, turn, dice, sx, so, crawford, length] = m
  const x: Side = new Array(25).fill(0)
  const o: Side = new Array(25).fill(0)
  for (let k = 1; k <= 24; k++) {
    const c = board[k]
    if (c === '-') continue
    if (c >= 'A' && c <= 'P') x[k - 1] = c.charCodeAt(0) - 64
    else o[24 - k] = c.charCodeAt(0) - 96
  }
  if (board[25] !== '-') x[24] = board.charCodeAt(25) - 64
  if (board[0] !== '-') o[24] = board.charCodeAt(0) - 96
  let pos: Position = [x, o]
  let score: [number, number] = [Number(sx), Number(so)]
  let cubeOwner = Number(owner) === 1 ? 0 : Number(owner) === -1 ? 1 : -1
  if (turn === '-1') {
    pos = flip(pos)
    score = [score[1], score[0]]
    cubeOwner = cubeOwner === -1 ? -1 : cubeOwner === 0 ? 1 : 0
  }
  if (!valid(pos)) return null
  const d = dice && /^[1-6][1-6]$/.test(dice) ? ([Number(dice[0]), Number(dice[1])] as Dice) : null
  return {
    pos,
    dice: d,
    cube: { value: 2 ** Number(cubeLog), owner: cubeOwner as -1 | 0 | 1 },
    length: Number(length),
    score,
    crawford: Number(crawford) === 1 && Number(length) > 0,
  }
}

export function toXgid(s: Setup): string {
  const chars: string[] = new Array(26).fill('-')
  const [x, o] = s.pos
  for (let k = 1; k <= 24; k++) {
    if (x[k - 1]) chars[k] = String.fromCharCode(64 + x[k - 1])
    else if (o[24 - k]) chars[k] = String.fromCharCode(96 + o[24 - k])
  }
  if (x[24]) chars[25] = String.fromCharCode(64 + x[24])
  if (o[24]) chars[0] = String.fromCharCode(96 + o[24])
  const owner = s.cube.owner === -1 ? 0 : s.cube.owner === 0 ? 1 : -1
  const dice = s.dice ? `${s.dice[0]}${s.dice[1]}` : '00'
  return `XGID=${chars.join('')}:${Math.round(Math.log2(s.cube.value))}:${owner}:1:${dice}:${s.score[0]}:${s.score[1]}:${s.crawford ? 1 : 0}:${s.length}:10`
}

/** Short code for a share link: position ID, dice, cube, match. */
export function shareCode(s: Setup): string {
  const cube = `${s.cube.value}${s.cube.owner === -1 ? 'c' : s.cube.owner === 0 ? 'y' : 'o'}`
  const match = s.length ? `${s.length}.${s.score[0]}.${s.score[1]}${s.crawford ? 'c' : ''}` : 'm'
  return `${positionId(s.pos)}_${s.dice ? s.dice.join('') : '0'}_${cube}_${match}`
}

export function parseShareCode(code: string): Setup | null {
  const [id, dice, cube, match] = code.split('_')
  const pos = id ? parsePositionId(id) : null
  if (!pos) return null
  const d = /^[1-6][1-6]$/.test(dice ?? '') ? ([Number(dice[0]), Number(dice[1])] as Dice) : null
  const cm = /^(\d+)([cyo])$/.exec(cube ?? '')
  const value = cm ? Math.min(64, Math.max(1, Number(cm[1]))) : 1
  const owner = cm ? (cm[2] === 'c' ? -1 : cm[2] === 'y' ? 0 : 1) : -1
  const mm = /^(\d+)\.(\d+)\.(\d+)(c?)$/.exec(match ?? '')
  return {
    pos,
    dice: d,
    cube: { value, owner: owner as -1 | 0 | 1 },
    length: mm ? Number(mm[1]) : 0,
    score: mm ? [Number(mm[2]), Number(mm[3])] : [0, 0],
    crawford: !!mm?.[4],
  }
}

/** Anything a player might paste: a share code, a link, an XGID or a gnubg Position ID (optionally with a Match ID after a colon). */
export function parseAny(text: string): Setup | null {
  const t = text.trim()
  if (t.includes('XGID=')) return parseXgid(t)
  const link = /#\/analyse\/([A-Za-z0-9+/_.%]+)/.exec(t)
  if (link) return parseShareCode(decodeURIComponent(link[1]))
  if (t.includes('_')) return parseShareCode(t)
  const id = t.replace(/^Position ID:\s*/i, '').split(/[:\s]/)[0]
  const pos = parsePositionId(id)
  return pos ? { pos, dice: null, cube: { value: 1, owner: -1 }, length: 0, score: [0, 0], crawford: false } : null
}
