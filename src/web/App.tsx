import { lazy, Suspense, useEffect } from 'react'
import { useRoute } from './router'
import { Bot } from './screens/Bot'
import { Games } from './screens/Games'
import { Home } from './screens/Home'
import { MapPicker } from './screens/MapPicker'
import { Play } from './screens/Play'
import { Queue } from './screens/Queue'
import { Room } from './screens/Room'
import { Rules } from './screens/Rules'
import { PhoneBoundary, PhoneLoading } from './phone/Boundary'
import { t } from './i18n'
import { useTrouble } from './server'
import { showBack, tintBars } from './telegram'

/** Games of their own weight: their code comes only when they are opened. */
const PhoneApp = lazy(() => import('./phone/PhoneApp'))
const BearApp = lazy(() => import('./bear/BearApp'))
const CrowdApp = lazy(() => import('./crowd/CrowdApp'))
const RailApp = lazy(() => import('./rail/RailApp'))
const KitchenApp = lazy(() => import('./kitchen/KitchenApp'))
const SubApp = lazy(() => import('./sub/SubApp'))

/** Over any screen: the trouble is with the server, not with the player's network. */
function TroubleBar() {
  const trouble = useTrouble()
  return trouble && <p className="trouble" role="alert" data-testid="trouble">{t(trouble)}</p>
}

export const App = () => (
  <>
    <Screens />
    <TroubleBar />
  </>
)

function Screens() {
  const { route, key } = useRoute()
  useEffect(() => {
    showBack(route.name !== 'games')
    tintBars(route.name === 'games')
  }, [route.name])
  switch (route.name) {
    case 'new':
      return <MapPicker key={key} mode={route.mode} />
    case 'games':
      return <Games />
    case 'phone':
      return (
        <PhoneBoundary>
          <Suspense fallback={<PhoneLoading />}>
            <PhoneApp code={route.code} friend={route.friend} />
          </Suspense>
        </PhoneBoundary>
      )
    case 'sub':
      return (
        <PhoneBoundary>
          <Suspense fallback={<PhoneLoading />}>
            <SubApp code={route.code} friend={route.friend} />
          </Suspense>
        </PhoneBoundary>
      )
    case 'bear':
      return (
        <PhoneBoundary>
          <Suspense fallback={<PhoneLoading />}>
            <BearApp code={route.code} friend={route.friend} />
          </Suspense>
        </PhoneBoundary>
      )
    case 'crowd':
      return (
        <PhoneBoundary>
          <Suspense fallback={<PhoneLoading />}>
            <CrowdApp code={route.code} friend={route.friend} seed={route.seed} seconds={route.seconds} />
          </Suspense>
        </PhoneBoundary>
      )
    case 'rail':
      return (
        <PhoneBoundary>
          <Suspense fallback={<PhoneLoading />}>
            <RailApp code={route.code} friend={route.friend} seed={route.seed} />
          </Suspense>
        </PhoneBoundary>
      )
    case 'kitchen':
      return (
        <PhoneBoundary>
          <Suspense fallback={<PhoneLoading />}>
            <KitchenApp code={route.code} friend={route.friend} seed={route.seed} seconds={route.seconds} />
          </Suspense>
        </PhoneBoundary>
      )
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
