/** The code of the game is loaded apart: if it does not come, say so instead of leaving a blank screen. */
import { Component, type ReactNode } from 'react'
import { Screen } from '../screens/Screen'
import { toGames } from './common'
import { T } from './text'

export class PhoneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    // Only a new load of the page asks for the file again, and learns the names of a newer version.
    return (
      <Screen
        testid="phone-load-failed"
        onBack={() => (this.setState({ failed: false }), toGames())}
        footer={
          <button type="button" className="primary" onClick={() => location.reload()}>
            {T.retry}
          </button>
        }
      >
        <p className="waiting-note">{T.loadFailed}</p>
      </Screen>
    )
  }
}

export const PhoneLoading = () => <p className="waiting-note">{T.connecting}…</p>
