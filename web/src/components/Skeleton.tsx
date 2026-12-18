// Grey placeholder shapes shown while a page loads, instead of a spinner on a blank screen.
import { Logo } from './ui'

export function PageSkeleton() {
  return (
    <div className="shell" aria-busy="true" aria-label="Loading">
      <header className="appbar">
        <div className="appbarLeft">
          <span className="brandLink">
            <Logo />
            <span className="brand">Gammonly</span>
          </span>
        </div>
      </header>
      <main className="page skeletonPage">
        <div className="skel skelBoard" />
        <div className="skelSide">
          <div className="skel skelCard" />
          <div className="skel skelCard short" />
          <div className="skel skelCard" />
        </div>
      </main>
    </div>
  )
}
