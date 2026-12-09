import { Share, Smartphone, X } from 'lucide-react'
import { useState } from 'react'
import { useLearnerT } from './learner-i18n'
import { INSTALL_DISMISSED_KEY, promptInstall, useInstallMode } from './pwa'

function wasDismissed(): boolean {
  try {
    return window.localStorage.getItem(INSTALL_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * «Установите ePharm на телефон» on the cabinet's home page (INK-444). Android and other Chromium browsers get the
 * system install dialog from one button; an iPhone has none, so it gets the two taps of Safari. Hidden when the
 * cabinet is already open as an app, after installing, or once the pharmacist closed it.
 */
export function InstallAppCard({ className = '' }: { className?: string }) {
  const t = useLearnerT()
  const mode = useInstallMode()
  const [dismissed, setDismissed] = useState(wasDismissed)
  if (mode === 'none' || dismissed) return null

  const dismiss = () => {
    setDismissed(true)
    try {
      window.localStorage.setItem(INSTALL_DISMISSED_KEY, '1')
    } catch {
      // Private mode: the card simply comes back next time.
    }
  }

  return (
    <section
      data-testid="install-app-card"
      aria-labelledby="install-app-title"
      className={`relative flex gap-3 rounded-2xl border border-[#BDEDE8] bg-white p-4 shadow-card ${className}`}
    >
      <img src="/pwa/icon-192.png" alt="" className="h-12 w-12 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 pr-6">
        <h2 id="install-app-title" className="text-[15px] font-extrabold text-ink-900">
          {t('Установите ePharm на телефон')}
        </h2>
        {mode === 'prompt' ? (
          <>
            <p className="mt-0.5 text-[13px] leading-5 text-ink-500">
              {t('Иконка будет на экране, кабинет откроется как приложение, без браузера')}
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm mt-3"
              onClick={() => void promptInstall()}
            >
              <Smartphone size={16} /> {t('Установить')}
            </button>
          </>
        ) : (
          <p className="mt-0.5 flex gap-1.5 text-[13px] leading-5 text-ink-500">
            <Share className="mt-0.5 shrink-0 text-brand-green-700" size={15} aria-hidden="true" />
            <span>{t('В Safari нажмите «Поделиться», затем «На экран Домой»')}</span>
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('Не сейчас')}
        className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full text-ink-400 hover:bg-paper-hover"
      >
        <X size={18} />
      </button>
    </section>
  )
}
