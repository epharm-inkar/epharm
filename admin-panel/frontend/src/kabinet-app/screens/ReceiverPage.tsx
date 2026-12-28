// What a pharmacist (or a manager) opens by the link of a task: read, take a photo, send. No account.

import { useState, type ChangeEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { pageApi, useReportPage, type ReportPage } from '../api'
import { day } from '../format'
import { problem } from '../session'
import { Empty, Skeleton } from '../ui'

const SIDE = 1600

/** A phone photo is 5-10 MB: a smaller copy goes over a weak connection in seconds. What cannot be read is sent as is. */
async function smaller(file: File): Promise<Blob> {
  try {
    const picture = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const k = Math.min(1, SIDE / Math.max(picture.width, picture.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(picture.width * k)
    canvas.height = Math.round(picture.height * k)
    canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height)
    return await new Promise((done) => canvas.toBlob((b) => done(b ?? file), 'image/jpeg', 0.85))
  } catch {
    return file
  }
}

export function ReceiverPage() {
  const { token = '' } = useParams()
  const q = useReportPage(token)
  if (q.isPending) return <main className="alone"><Skeleton rows={5} /></main>
  if (q.isError) return <main className="alone"><Empty title="Задание не открылось"><p>{problem(q.error)}</p></Empty></main>
  return <Form token={token} p={q.data} />
}

function Form({ token, p }: { token: string; p: ReportPage }) {
  const client = useQueryClient()
  const [comment, setComment] = useState(p.comment)
  const [name, setName] = useState(p.doneBy || p.person)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const open = !p.cancelled && (p.status === 'new' || p.status === 'returned')
  const run = async (what: string, act: () => Promise<ReportPage>) => {
    setBusy(what)
    setError('')
    try {
      client.setQueryData(['page', token], await act())
    } catch (e) {
      setError(problem(e))
    } finally {
      setBusy('')
    }
  }
  const add = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    void (async () => {
      for (const f of files) await run('Отправляю фото…', async () => pageApi.photo(token, await smaller(f)))
    })()
  }
  return (
    <main className="alone receiver">
      <p className="muted">{p.receiver}</p>
      <h1>{p.title}</h1>
      <p><b>Срок {day(p.dueOn)}</b></p>
      {p.body && <p className="body">{p.body}</p>}
      {p.cancelled && <p className="bad strong">Задание отменили, делать ничего не нужно.</p>}
      {p.status === 'returned' && !p.cancelled && <p className="bad strong">Нужно переделать: {p.reviewNote}</p>}
      {p.status === 'sent' && <p className="good strong">Отчёт отправлен, его проверят.</p>}
      {p.status === 'accepted' && <p className="good strong">Отчёт приняли. Спасибо!</p>}
      {p.photos.length > 0 && (
        <div className="photos big-photos">{p.photos.map((url, i) => (
          <figure key={url}><img src={url} alt={`Фото ${i + 1}`} />{open && <button className="btn" disabled={Boolean(busy)} onClick={() => void run('Убираю…', () => pageApi.drop(token, i))}>Убрать</button>}</figure>
        ))}</div>
      )}
      {open && (
        <>
          <label className={`btn photo ${p.photo && !p.photos.length ? 'main' : ''}`}>
            {busy || (p.photos.length ? 'Добавить ещё фото' : 'Сделать фото')}
            <input type="file" accept="image/*" onChange={add} disabled={Boolean(busy)} multiple />
          </label>
          {!p.photo && <p className="muted">Фото по желанию.</p>}
          <label className="lab">Комментарий, если нужен
            <textarea className="field" rows={3} value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} />
          </label>
          <label className="lab">Кто выполнил
            <input className="field" value={name} maxLength={120} autoComplete="name" onChange={(e) => setName(e.target.value)} placeholder="Фамилия и имя" />
          </label>
          {p.photo && !p.photos.length && <p className="muted">К этому заданию нужно фото.</p>}
          <button className="btn main" disabled={Boolean(busy) || name.trim().length < 2 || (p.photo && !p.photos.length)} onClick={() => void run('Отправляю…', () => pageApi.send(token, comment, name))}>Отправить отчёт</button>
        </>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
    </main>
  )
}
