// Chat under a friend game: quick messages, emoji and a short text box.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ChatMessage } from '../game/online'

const QUICK = ['Good luck', 'Nice roll', 'Unlucky', 'Good game', 'Thanks', '👍', '😅', '🎲', '😮']

export function Chat({ messages, names, onSend, disabled }: { messages: ChatMessage[]; names: [string, string]; onSend: (t: string) => Promise<void>; disabled?: boolean }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])
  const send = async (t: string) => {
    if (!t.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSend(t)
      setText('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    send(text)
  }
  return (
    <div className="card chatCard">
      <div className="eyebrow">Chat</div>
      <div className="chatList" ref={list} aria-live="polite">
        {messages.length === 0 && <span className="muted">Say hello.</span>}
        {messages.map((m, i) => (
          <div key={i} className={`chatMsg ${m.seat === 0 ? 'mine' : 'theirs'}`}>
            <span className="chatWho">{names[m.seat]}</span>
            <span className="chatText">{m.text}</span>
          </div>
        ))}
      </div>
      <div className="chatQuick">
        {QUICK.map((q) => (
          <button key={q} className="chip" disabled={disabled || busy} onClick={() => send(q)}>
            {q}
          </button>
        ))}
      </div>
      <form className="chatForm" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Message" aria-label="Message" disabled={disabled} />
        <button className="btn secondary sm" type="submit" disabled={disabled || busy || !text.trim()}>
          Send
        </button>
      </form>
      {error && <small className="reminderError">{error}</small>}
    </div>
  )
}
