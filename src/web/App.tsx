import { useEffect } from 'react'
import { useRoute } from './router'
import { Bot } from './screens/Bot'
import { Games } from './screens/Games'
import { Home } from './screens/Home'
import { MapPicker } from './screens/MapPicker'
import { Play } from './screens/Play'
import { Profile } from './screens/Profile'
import { Queue } from './screens/Queue'
import { Room } from './screens/Room'
import { Rules } from './screens/Rules'
import { showBack } from './telegram'

export function App() {
  const { route, key } = useRoute()
  useEffect(() => showBack(route.name !== 'games'), [route.name])
  switch (route.name) {
    case 'new':
      return <MapPicker key={key} mode={route.mode} />
    case 'games':
      return <Games />
    case 'profile':
      return <Profile />
    case 'rules':
      return <Rules />
    case 'room':
      return <Room key={route.code} code={route.code} />
    case 'play':
      return <Play key={route.friend} friend={route.friend} />
    case 'queue':
      return <Queue key={key} map={route.map} />
    case 'bot':
      return <Bot key={key} map={route.map} seed={route.seed} first={route.first} hand={route.hand} />
    default:
      return <Home />
  }
}
