// Settings → «API для дашбордов» (owner, 14.12.2026: «придумать какой-то пароль сложный, чтобы я сам его задал»). The head
// of HQ types or generates the key, saves it and copies it into the dashboard; the server keeps only its hash, so after
// saving nobody can show it again. A new key replaces the old one at once.

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Field, Input, SectionCard, useToast } from '@/ui'
import { api } from '@/lib/api'
import { describeError } from '@/lib/describeError'
import type { PublicApiKeyStatusDto } from '@/lib/api-types'
import { useT } from '@/i18n'
import { generateKey, keyLooksValid } from './apiKeyRules'

const KEY_PATH = '/api/admin/public-api/key'
const STATUS_KEY = ['settings', 'public-api-key'] as const
function apiBase(): string {
  const base = (api.defaults.baseURL as string | undefined) || window.location.origin
  return `${base.replace(/\/$/, '')}/api/public/v1`
}

const when = (iso: string) => new Date(iso).toLocaleString('ru-RU')

export default function PublicApiKey() {
  const t = useT()
  const toast = useToast()
  const client = useQueryClient()
  const [key, setKey] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const status = useQuery<PublicApiKeyStatusDto>({
    queryKey: STATUS_KEY,
    queryFn: () => api.get<PublicApiKeyStatusDto>(KEY_PATH).then((r) => r.data),
  })
  const onDone = (next: PublicApiKeyStatusDto) => client.setQueryData(STATUS_KEY, next)
  const save = useMutation({
    mutationFn: (value: string) => api.put<PublicApiKeyStatusDto>(KEY_PATH, { key: value }).then((r) => r.data),
    onSuccess: (next, value) => {
      onDone(next)
      setSaved(value)
      setKey('')
      toast.push(t('apikey.saved'), { kind: 'success' })
    },
    onError: (error) => toast.push(describeError(error), { kind: 'error' }),
  })
  const disable = useMutation({
    mutationFn: () => api.delete<PublicApiKeyStatusDto>(KEY_PATH).then((r) => r.data),
    onSuccess: (next) => {
      onDone(next)
      setSaved(null)
    },
    onError: (error) => toast.push(describeError(error), { kind: 'error' }),
  })
  const copy = (value: string) => {
    void navigator.clipboard?.writeText(value).then(() => toast.push(t('apikey.copied'), { kind: 'success' }))
  }
  const s = status.data
  const busy = save.isPending || disable.isPending
  const base = apiBase()

  return (
    <SectionCard title={t('apikey.title')} subtitle={t('apikey.subtitle')}>
      <div className="flex flex-col gap-4" data-testid="apikey">
        <div className="text-[13px] text-ink-700" role="status" data-testid="apikey-status">
          {!s ? (
            status.isError ? describeError(status.error) : t('apikey.loading')
          ) : s.enabled ? (
            <>
              <div className="font-bold text-green-700">{t('apikey.on', { e: s.keyEnding ?? '' })}</div>
              {s.setAt && (
                <div className="text-[12px] text-ink-500">{t('apikey.setBy', { who: s.setBy ?? '', when: when(s.setAt) })}</div>
              )}
              <div className="text-[12px] text-ink-500">
                {s.lastUsedAt ? t('apikey.lastUsed', { when: when(s.lastUsedAt) }) : t('apikey.neverUsed')}
              </div>
            </>
          ) : (
            <div className="font-bold text-ink-700">{t('apikey.off')}</div>
          )}
        </div>

        {saved && (
          <div className="hairline flex flex-wrap items-center gap-2 rounded-md border bg-brand-green-50 px-3 py-2" data-testid="apikey-saved">
            <code className="min-w-0 flex-1 break-all text-[13px] font-bold text-ink-900">{saved}</code>
            <Button size="sm" variant="outline" onClick={() => copy(saved)}>
              {t('apikey.copy')}
            </Button>
          </div>
        )}

        <Field label={t('apikey.field')} hint={t('apikey.hint')}>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={key}
              onChange={(e) => setKey(e.target.value.trim())}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              data-testid="apikey-input"
            />
            <Button variant="outline" onClick={() => setKey(generateKey())} disabled={busy}>
              {t('apikey.generate')}
            </Button>
          </div>
        </Field>
        {s?.enabled && <p className="text-[12px] text-ink-500">{t('apikey.replaceWarn')}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => save.mutate(key)} disabled={busy || !keyLooksValid(key)} data-testid="apikey-save">
            {t('apikey.save')}
          </Button>
          {s?.enabled && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                if (confirm(t('apikey.disableConfirm'))) disable.mutate()
              }}
            >
              {t('apikey.disable')}
            </Button>
          )}
        </div>
        <div className="hairline border-t pt-3 text-[12px] text-ink-500">
          <p className="break-all">{t('apikey.howTo', { url: base })}</p>
          <a
            href={`${base}/docs`}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex min-h-9 items-center font-bold text-brand-green-700 hover:underline"
          >
            {t('apikey.docs')}
          </a>
        </div>
      </div>
    </SectionCard>
  )
}
