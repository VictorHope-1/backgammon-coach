// Shown to the player who sent an invite until their friend joins.
import { useState } from 'react'
import { Icon } from '../components/ui'
import { inviteLink } from './api'
import './friends.css'

export function InvitePanel({ code, length, onCancel }: { code: string; length: number; onCancel: () => void }) {
  const link = inviteLink(code)
  const [copied, setCopied] = useState(false)
  const text = `Fancy a game of backgammon? Join my ${length}-point match here: ${link} (or use the code ${code} in the app)`
  const canShare = typeof navigator.share === 'function'

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard blocked: the link is on screen to copy by hand
    }
  }

  return (
    <section className="card invitePanel">
      <div className="eyebrow">{length}-point match</div>
      <h1>Invite a friend</h1>
      <p>Send them the link, or give them this code to type in on the Play page.</p>
      <div className="inviteCode" aria-label="Join code">
        {code}
      </div>
      <div className="inviteLink">{link}</div>
      <div className="btnRow">
        {canShare && (
          <button className="btn primary lg" onClick={() => navigator.share({ title: 'Backgammon', text }).catch(() => {})}>
            Send link
          </button>
        )}
        <button className={`btn lg ${canShare ? 'secondary' : 'primary'}`} onClick={copy}>
          {copied ? (
            <>
              <Icon name="check" /> Copied
            </>
          ) : (
            'Copy link'
          )}
        </button>
      </div>
      <div className="inviteWaiting">
        <span className="spinner" aria-hidden /> Waiting for your friend to join. You can leave this page and come back.
      </div>
      <button className="btn ghost sm" onClick={onCancel}>
        Cancel invite
      </button>
    </section>
  )
}
