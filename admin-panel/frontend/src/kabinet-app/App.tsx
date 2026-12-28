// The cabinet of division heads and pharmacy network managers (INK-861): reviews, complaints, tasks, sales and courses of
// one's own pharmacies. An application of its own at /kabinet/, beside the ePharm admin. While it is tested an administrator
// looks at it with the eyes of any division head, manager or pharmacy.

import { useEffect, useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { createClient, useMe, useShow, type Me } from './api'
import { DEMO } from './demo/on'
import { Frame } from './Frame'
import { useView } from './nav'
import { enterByLink, onSessionChange, problem, statusOf } from './session'
import { Empty, Failed, Skeleton, Toasts } from './ui'
import { Cameras } from './screens/Cameras'
import { Learning } from './screens/Learning'
import { Listen } from './screens/Listen'
import { Login } from './screens/Login'
import { Merch } from './screens/Merch'
import { Messages } from './screens/Messages'
import { More } from './screens/More'
import { Network } from './screens/Network'
import { NewTask } from './screens/NewTask'
import { NoSource } from './screens/NoSource'
import { PharmacyPage } from './screens/PharmacyPage'
import { ProductPage, Products } from './screens/Products'
import { ReceiverPage } from './screens/ReceiverPage'
import { Saved } from './screens/Saved'
import { TaskPage } from './screens/TaskPage'
import { Tasks } from './screens/Tasks'
import { Today } from './screens/Today'
import { ComplaintPage, Voice } from './screens/Voice'

function Cabinet() {
  const me = useMe()
  if (me.isPending) return <main className="alone"><Skeleton rows={4} /></main>
  if (me.isError) {
    if (statusOf(me.error) === 401) return <Login />
    if (statusOf(me.error) === 403) return <Login denied={problem(me.error)} />
    return <main className="alone"><Failed error={me.error} again={() => void me.refetch()} /></main>
  }
  return <Pages me={me.data} />
}

function Pages({ me }: { me: Me }) {
  const view = useView({ role: me.role, id: me.scopeId })
  const show = useShow()
  const soon = <NoSource title="Данных пока нет" text="Раздел заполнится, когда подключим источник." />
  return (
    <Frame me={me} view={view}>
      <Routes>
        <Route path="/" element={<Today view={view} />} />
        <Route path="/network" element={<Network view={view} />} />
        <Route path="/pharmacy/:id" element={<PharmacyPage view={view} />} />
        <Route path="/products" element={<Products view={view} />} />
        <Route path="/products/:id" element={<ProductPage view={view} />} />
        <Route path="/voice" element={<Voice view={view} me={me} />} />
        <Route path="/voice/:id" element={<ComplaintPage view={view} />} />
        <Route path="/tasks" element={<Tasks view={view} />} />
        <Route path="/tasks/new" element={<NewTask view={view} me={me} />} />
        <Route path="/tasks/:id" element={<TaskPage view={view} />} />
        <Route path="/learning" element={<Learning view={view} />} />
        <Route path="/learning/:id" element={<Learning view={view} />} />
        <Route path="/saved" element={<Saved view={view} />} />
        <Route path="/listen" element={show.on ? <Listen view={view} /> : soon} />
        <Route path="/merch" element={show.on ? <Merch view={view} /> : soon} />
        {DEMO && <Route path="/cameras" element={<Cameras view={view} />} />}
        <Route path="/more" element={<More me={me} />} />
        {me.admin && <Route path="/messages" element={<Messages me={me} />} />}
        <Route path="*" element={<Empty title="Такой страницы нет"><p>Выберите раздел в меню.</p></Empty>} />
      </Routes>
    </Frame>
  )
}

export function App() {
  const [client, setClient] = useState(createClient)
  const [ready, setReady] = useState(!window.location.hash.startsWith('#enter='))
  const [linkProblem, setLinkProblem] = useState('')
  // Another person signs in on the same browser: nothing of the previous one may stay on the screen.
  useEffect(() => onSessionChange(() => setClient(createClient())), [])
  useEffect(() => {
    if (ready) return
    enterByLink().catch((e: unknown) => setLinkProblem(problem(e))).finally(() => setReady(true))
  }, [ready])
  if (!ready) return <main className="alone"><Skeleton rows={4} /></main>
  if (linkProblem) return <main className="alone"><Empty title="Ссылка не открылась"><p>{linkProblem}</p></Empty></main>
  return (
    <QueryClientProvider client={client}>
      <Toasts>
        <BrowserRouter basename={DEMO ? '/kabinet/demo' : '/kabinet'}>
          <Routes>
            {!DEMO && <Route path="/t/:token" element={<ReceiverPage />} />}
            <Route path="*" element={<Cabinet />} />
          </Routes>
        </BrowserRouter>
      </Toasts>
    </QueryClientProvider>
  )
}
