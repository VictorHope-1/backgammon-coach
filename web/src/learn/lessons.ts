// The learning path: short lessons from the rules to a first game against gnubg.
// Each lesson is a list of steps: explanations on a board, moves to try yourself
// (checked against a goal), and quick quizzes. The last lesson is a practice game.
import type { Dice } from '../game/match'
import { checkersLeft, initialPosition, type Position, type Side } from '../game/rules'

export type Step =
  | { kind: 'info'; title: string; text: string[]; pos?: Position; dice?: Dice; highlight?: number[] }
  | {
      kind: 'move'
      title: string
      text: string[]
      pos: Position
      dice: Dice
      /** Is the position after your move what the step asks for? */
      goal: (after: Position) => boolean
      hint: string
      success: string
    }
  | { kind: 'quiz'; title: string; text: string[]; pos?: Position; options: string[]; answer: number; explain: string }

export interface Lesson {
  id: string
  title: string
  blurb: string
  /** 'practice' = play a full game against gnubg instead of steps. */
  practice?: boolean
  steps: Step[]
}

/** A side from {point: checkers} in its owner's own numbering (25 = bar). */
function side(m: Record<number, number>): Side {
  const s = new Array(25).fill(0)
  for (const [k, v] of Object.entries(m)) s[Number(k) - 1] = v
  return s
}

/**
 * A position from your checkers and the opponent's, both given in YOUR point numbers
 * (what you see printed on the board). 25 = that player's bar.
 */
function board(me: Record<number, number>, opp: Record<number, number>): Position {
  const o: Record<number, number> = {}
  for (const [k, v] of Object.entries(opp)) {
    const p = Number(k)
    o[p === 25 ? 25 : 25 - p] = v
  }
  return [side(me), side(o)]
}

const START = initialPosition()
const made = (pos: Position, point: number) => pos[0][point - 1] >= 2

export const LESSONS: Lesson[] = [
  {
    id: 'board',
    title: 'The board and the goal',
    blurb: 'Where the checkers start and how you win.',
    steps: [
      {
        kind: 'info',
        title: 'Welcome to backgammon',
        text: [
          "Backgammon is a race with dice for two players. You have the 15 white checkers and your opponent has the 15 black ones.",
          "The board has 24 narrow triangles called points, numbered from your side: 1 to 24. This is how every game starts.",
        ],
        pos: START,
      },
      {
        kind: 'info',
        title: 'Which way you move',
        text: [
          'You move your checkers from the high numbers to the low ones: from 24 round the board down to 1, so from the top left, across the top, and back along the bottom to the bottom right.',
          'Your opponent moves the opposite way, towards your 24-point.',
        ],
        pos: START,
        highlight: [24, 13, 12, 1],
      },
      {
        kind: 'info',
        title: 'Your home board',
        text: [
          'Points 1 to 6, bottom right, are your home board. Your opponent\'s home board is your 19 to 24, top right.',
          'You win by bringing all 15 of your checkers into your home board and then taking them off the board ("bearing off") before your opponent does.',
        ],
        pos: START,
        highlight: [1, 2, 3, 4, 5, 6],
      },
      {
        kind: 'info',
        title: 'Counting the race',
        text: [
          'The pip count is how far all your checkers still have to travel: a checker on the 13-point needs 13 pips, and so on. At the start both players need 167.',
          'The app shows both pip counts during a game, so you always know who is ahead in the race.',
        ],
        pos: START,
      },
      {
        kind: 'quiz',
        title: 'Quick check',
        text: ['Where do your checkers need to get to before you can start bearing them off?'],
        pos: START,
        options: ['Points 19 to 24 (top right)', 'Points 1 to 6 (bottom right)', 'The middle bar'],
        answer: 1,
        explain: 'Your home board is points 1 to 6. Once all 15 of your checkers are there, you can start bearing off.',
      },
    ],
  },
  {
    id: 'moving',
    title: 'Moving checkers',
    blurb: 'How the dice work and where you can land.',
    steps: [
      {
        kind: 'info',
        title: 'Two dice, two moves',
        text: [
          'Each turn you roll two dice. Each die is a separate move: with 6-5 you move one checker 6 points and one checker 5 points, or the same checker 6 and then 5.',
          'You can land on an empty point, a point with your own checkers, or a point with just one opponent checker. You can\'t land on a point with two or more opponent checkers: it is blocked.',
        ],
        pos: START,
        dice: [6, 5],
      },
      {
        kind: 'move',
        title: 'Try it: run a back checker',
        text: [
          'You rolled 6-5. Move one of your two checkers on the 24-point all the way to the 13-point, using both dice.',
          'Tap the checker on 24, then tap where it should go. Green markers show the legal landing spots.',
        ],
        pos: START,
        dice: [6, 5],
        goal: (p) => p[0][23] === 1 && p[0][12] === 6,
        hint: 'Tap a checker on 24, then the marker on 13 (6 + 5 = 11 points).',
        success: 'That\'s "lover\'s leap", 24/13: the classic way to play an opening 6-5.',
      },
      {
        kind: 'info',
        title: 'Making a point',
        text: [
          'Two or more of your checkers on one point "make" that point. It is safe there: your opponent cannot land on it.',
          'Made points in front of your opponent\'s back checkers block them. The most valuable points are your 5-point, 4-point and 7-point (the "bar point").',
        ],
        pos: START,
        highlight: [5, 4, 7],
      },
      {
        kind: 'move',
        title: 'Try it: make your 5-point',
        text: ['You rolled 3-1. Use both dice to put two checkers on your 5-point.'],
        pos: START,
        dice: [3, 1],
        goal: (p) => made(p, 5),
        hint: 'Move one checker from 8 with the 3 and one from 6 with the 1.',
        success: 'Nice. 8/5 6/5 makes your 5-point, which is why 3-1 is the best opening roll there is.',
      },
      {
        kind: 'quiz',
        title: 'Using the whole roll',
        text: ['You must use both dice if you legally can. What if only one of them can be played?'],
        options: ['You lose the whole turn', 'You play that one. If you could play either but not both, it has to be the larger', "You can choose not to move"],
        answer: 1,
        explain: "You have to use as many dice as you can. If only one can be played, play the larger one if possible. If you can't move at all, your turn is skipped (the app does that for you).",
      },
    ],
  },
  {
    id: 'doubles',
    title: 'Rolling doubles',
    blurb: 'Two of the same number means four moves.',
    steps: [
      {
        kind: 'info',
        title: 'Doubles count twice',
        text: ['When both dice show the same number, you play that number four times. 6-6 is 24 pips of movement, the biggest roll in the game.'],
        pos: START,
        dice: [6, 6],
      },
      {
        kind: 'move',
        title: 'Try it: play 6-6',
        text: ['You rolled 6-6. Make both your 18-point (from 24) and your bar point, the 7-point (from 13).'],
        pos: START,
        dice: [6, 6],
        goal: (p) => made(p, 18) && made(p, 7),
        hint: 'Move two checkers 24 to 18, and two checkers 13 to 7.',
        success: '24/18(2) 13/7(2) is the usual way to play an early 6-6.',
      },
    ],
  },
  {
    id: 'hitting',
    title: 'Hitting and the bar',
    blurb: 'What happens when a checker gets hit.',
    steps: [
      {
        kind: 'info',
        title: 'Blots can be hit',
        text: [
          'A single checker on its own is called a blot. If your opponent lands on it, it is hit: it goes to the bar in the middle and has to start again from the beginning.',
          'Here your opponent has left a blot on your 4-point.',
        ],
        pos: board({ 24: 2, 13: 5, 8: 3, 6: 5 }, { 1: 1, 4: 1, 12: 5, 17: 3, 19: 5 }),
        highlight: [4],
      },
      {
        kind: 'move',
        title: 'Try it: hit the blot',
        text: ['You rolled 4-2. Hit the black blot on your 4-point.'],
        pos: board({ 24: 2, 13: 5, 8: 3, 6: 5 }, { 1: 1, 4: 1, 12: 5, 17: 3, 19: 5 }),
        dice: [4, 2],
        goal: (p) => p[1][24] >= 1,
        hint: 'A checker on 8 can reach 4 with the 4, or one on 6 with the 2.',
        success: 'Got it. The black checker is on the bar and has to come back in through your home board.',
      },
      {
        kind: 'info',
        title: 'Coming in from the bar',
        text: [
          'If one of your checkers is on the bar, you must bring it back in before moving anything else. It enters in your opponent\'s home board, your points 19 to 24: a 1 enters on 24, a 2 on 23, up to a 6 on 19.',
          'It can only enter on a point that is not blocked. If every number you rolled is blocked, you can\'t move at all that turn.',
        ],
        pos: board({ 25: 1, 6: 5, 8: 2, 13: 5, 24: 2 }, { 20: 2, 19: 4, 17: 3, 12: 4, 1: 2 }),
        highlight: [19, 20, 21, 22, 23, 24],
      },
      {
        kind: 'move',
        title: 'Try it: enter from the bar',
        text: ['Your checker is on the bar and you rolled 5-3. The 5 would enter on your 20-point, but black holds it. Enter with the 3, then play the 5 anywhere.'],
        pos: board({ 25: 1, 6: 5, 8: 2, 13: 5, 24: 2 }, { 20: 2, 19: 4, 17: 3, 12: 4, 1: 2 }),
        dice: [5, 3],
        goal: (p) => p[0][24] === 0,
        hint: 'Tap the checker on the bar, then the marker on 22. Then move any checker 5 points.',
        success: "You're back in. Before you leave a blot in front of a strong board, count how many numbers would get you back in.",
      },
    ],
  },
  {
    id: 'bearoff',
    title: 'Bearing off',
    blurb: 'Taking your checkers off to win the race.',
    steps: [
      {
        kind: 'info',
        title: 'All home, then off',
        text: [
          'Once all 15 of your checkers are in your home board, you can bear them off. A 6 takes a checker off the 6-point, a 4 off the 4-point, and so on.',
          'You can also use a die to move a checker inside your home board instead.',
        ],
        pos: board({ 6: 3, 5: 3, 4: 3, 3: 2, 2: 2, 1: 2 }, { 19: 3, 20: 3, 21: 3, 22: 2, 23: 2, 24: 2 }),
      },
      {
        kind: 'move',
        title: 'Try it: bear off two',
        text: ['You rolled 6-4. Bear off two checkers.'],
        pos: board({ 6: 3, 5: 3, 4: 3, 3: 2, 2: 2, 1: 2 }, { 19: 3, 20: 3, 21: 3, 22: 2, 23: 2, 24: 2 }),
        dice: [6, 4],
        goal: (p) => checkersLeft(p[0]) === 13,
        hint: 'Tap a checker on 6, then the tray on the right. Then the same from 4.',
        success: 'Two off, 13 to go.',
      },
      {
        kind: 'move',
        title: 'Try it: higher numbers',
        text: [
          'If you roll a number higher than your highest checker, you bear off from the highest point instead.',
          'You rolled 6-5, and your highest checkers are on the 4-point. Bear off two.',
        ],
        pos: board({ 4: 3, 3: 4, 2: 4, 1: 4 }, { 19: 3, 20: 3, 21: 3, 22: 2, 23: 2, 24: 2 }),
        dice: [6, 5],
        goal: (p) => checkersLeft(p[0]) === 13,
        hint: 'Both dice take a checker off the 4-point.',
        success: "That's it. With nothing on 5 or 6, both dice take checkers off the 4-point.",
      },
    ],
  },
  {
    id: 'winning',
    title: 'Winning: gammons and backgammons',
    blurb: 'Not every win is worth the same.',
    steps: [
      {
        kind: 'info',
        title: 'Three kinds of win',
        text: [
          'Single game (1 point): you bear off all your checkers and your opponent has borne off at least one.',
          'Gammon (2 points): your opponent hasn\'t borne off any.',
          'Backgammon (3 points): your opponent hasn\'t borne off any and still has a checker on the bar or in your home board.',
        ],
      },
      {
        kind: 'quiz',
        title: 'Quick check',
        text: ['You bear off your last checker. Your opponent has none off yet, but all their checkers are in their own home board. What do you win?'],
        options: ['A single game, 1 point', 'A gammon, 2 points', 'A backgammon, 3 points'],
        answer: 1,
        explain: "None of their checkers are off, so it's a gammon. It would be a backgammon only if one were still on the bar or in your home board.",
      },
    ],
  },
  {
    id: 'cube',
    title: 'The doubling cube',
    blurb: 'How doubling works, and when to take or pass.',
    steps: [
      {
        kind: 'info',
        title: 'Doubling',
        text: [
          'The cube with 64 on it sits in the middle at the start, meaning the game is worth 1. Before you roll, if you think you\'re winning, you can double: offer to play on for twice the stakes.',
          'Your opponent then either takes (the game is now worth 2, and they own the cube, so only they can double next), or passes (they give up the game and lose the current stake, 1 point).',
        ],
        pos: START,
      },
      {
        kind: 'quiz',
        title: 'Take or pass?',
        text: ['Your opponent doubles. You think you will win about 15% of the time from here. Should you take?'],
        options: ['Take', 'Pass'],
        answer: 1,
        explain:
          'Pass. Roughly speaking you need about 25% winning chances to take (a little less, as owning the cube helps you). At 15% you lose more on average by playing for 2 points than by giving up 1 now.',
      },
      {
        kind: 'quiz',
        title: 'Who owns the cube?',
        text: ['You take a double, so the cube shows 2. Who can make the next double, to 4?'],
        options: ['Only you', 'Only your opponent', 'Either player'],
        answer: 0,
        explain: 'After you take, you own the cube: only you can redouble. That is part of why a take can be right with less than 50% to win.',
      },
      {
        kind: 'info',
        title: 'Match play',
        text: [
          'Games against Monty here are matches to 1, 3, 5 or 7 points. The Crawford rule applies: in the first game after someone gets within one point of winning, nobody may double.',
        ],
      },
    ],
  },
  {
    id: 'openings',
    title: 'Good opening moves',
    blurb: 'The best way to play the first roll.',
    steps: [
      {
        kind: 'info',
        title: 'Opening moves',
        text: [
          'Strong players know the best play for every opening roll. The best rolls make a new point at the front of your board; the others split or bring builders down.',
          "Here are four you'll use all the time.",
        ],
        pos: START,
      },
      {
        kind: 'move',
        title: '4-2: make the 4-point',
        text: ['You rolled 4-2. Make your 4-point.'],
        pos: START,
        dice: [4, 2],
        goal: (p) => made(p, 4),
        hint: 'One checker from 8 with the 4, one from 6 with the 2.',
        success: '8/4 6/4. Only 3-1 is a better opening roll.',
      },
      {
        kind: 'move',
        title: '6-1: make the bar point',
        text: ['You rolled 6-1. Make your 7-point, the bar point.'],
        pos: START,
        dice: [6, 1],
        goal: (p) => made(p, 7),
        hint: 'One checker from 13 with the 6, one from 8 with the 1.',
        success: "13/7 8/7. That point sits right in front of black's back checkers and stops their 6s.",
      },
      {
        kind: 'move',
        title: '5-3: make the 3-point',
        text: ['You rolled 5-3. Make a new point in your home board.'],
        pos: START,
        dice: [5, 3],
        goal: (p) => made(p, 3),
        hint: '8 with the 5 and 6 with the 3 both land on 3.',
        success: "8/3 6/3. It's a bit deep, but a new point in your home board is worth having.",
      },
      {
        kind: 'info',
        title: "There's more in Puzzles",
        text: ['Once you finish here, the Puzzles tab has thousands of positions where one move is clearly best, from the opening to the bear-off. Each one comes with an explanation.'],
        pos: START,
      },
    ],
  },
  {
    id: 'practice',
    title: 'Practice game',
    blurb: "A full game against Monty. Ask for a hint whenever you're stuck.",

    practice: true,
    steps: [],
  },
]
