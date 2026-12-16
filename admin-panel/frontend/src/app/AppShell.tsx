// AppShell — Sidebar + Topbar + общие модалки + Outlet.
// ⌘K / Ctrl+K listener, esc для CommandPalette, sync Sidebar.active с роутом.
// Защищён RequireAuth — authedUser гарантированно не null.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { type SectionId } from '@/mocks/fixtures'
import { Sidebar, Topbar, CommandPalette, RoleSwitcher, ContractModal } from '@/layout'
import { ToastHost } from '@/ui'
import { useT } from '@/i18n'
import { useUiStore } from './store'
import { SECTION_ROUTES } from './routes'
import { adminNavigationForRole } from './adminNavigation'
import { ModuleTabs } from '@/layout/ModuleTabs'
import { helperMenuFor } from '@/features/helper/helperAccess'
import { useAdministrativeCapabilities } from './useAdministrativeCapabilities'
import {
  canAccessSection,
  defaultSectionForRole,
  isTrainingWorkspaceRole,
  workspaceLabelForRole,
} from './accessPolicy'
import {
  trainingItem,
  trainingPath,
  trainingTabFromSearch,
  type TrainingTab,
} from './trainingNavigation'

export function AppShell() {
  const navigate = useNavigate()
  const location = useLocation()
  const t = useT()
  const isMobile = useNarrowAdminShell()
  const locationKey = `${location.pathname}${location.search}`
  const [mobileSidebarLocation, setMobileSidebarLocation] = useState<string | null>(null)
  const mobileSidebarOpen = isMobile && mobileSidebarLocation === locationKey
  const sidebarRef = useRef<HTMLElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const {
    canViewMerchInventory,
    canViewMerchPlacements,
    canViewMerchTasks,
    canViewMerchStaffAccess,
    canViewLedger,
  } = useAdministrativeCapabilities()

  const {
    authedUser,
    sidebarCollapsed,
    commandPaletteOpen,
    roleSwitcherOpen,
    contractModalOpen,
    toggleSidebar,
    openCommandPalette,
    closeCommandPalette,
    openRoleSwitcher,
    closeRoleSwitcher,
    openContractModal,
    closeContractModal,
    setActiveRole,
    logout,
  } = useUiStore()
  const canViewHelper = helperMenuFor(authedUser?.email)

  // Sync active section with current pathname.
  const activeSection = useMemo<SectionId>(() => {
    if (location.pathname.startsWith('/merch/staff-access')) return 'merch_tasks'
    const entry = (Object.entries(SECTION_ROUTES) as [SectionId, string][])
      .sort((a, b) => b[1].length - a[1].length)
      .find(([, path]) => location.pathname.startsWith(path))
    return entry?.[0] ?? defaultSectionForRole(authedUser?.role ?? 'HQ_HEAD')
  }, [authedUser?.role, location.pathname])

  const activeTrainingTab = useMemo(
    () =>
      trainingTabFromSearch(
        location.search,
        authedUser ? isTrainingWorkspaceRole(authedUser.role) : false,
      ),
    [authedUser, location.search],
  )
  const activeLabel =
    location.pathname === '/account'
      ? t('account.title')
      : location.pathname.startsWith('/helper')
        ? t('nav.helper')
      : location.pathname.startsWith('/merch/staff-access')
        ? 'Общие коды отключены'
        : activeSection === 'lms' && authedUser && isTrainingWorkspaceRole(authedUser.role)
          ? trainingItem(activeTrainingTab).sidebarLabel
          : t(`nav.${activeSection}`)

  const onSelectSection = (id: SectionId) => {
    if (
      authedUser &&
      (id === 'ledger'
        ? canViewLedger
        : id === 'merch_inventory'
          ? canViewMerchInventory
          : id === 'merch_placements'
            ? canViewMerchPlacements
            : id === 'merch_tasks'
              ? canViewMerchTasks
              : canAccessSection(authedUser.role, id))
    ) {
      setMobileSidebarLocation(null)
      navigate(SECTION_ROUTES[id])
    }
  }

  const onSelectTrainingTab = (tab: TrainingTab) => {
    if (authedUser && canAccessSection(authedUser.role, 'lms')) {
      setMobileSidebarLocation(null)
      navigate(trainingPath(tab))
    }
  }

  const onNavigate = (path: string) => {
    if (
      authedUser &&
      adminNavigationForRole(authedUser.role, {
        inventory: canViewMerchInventory,
        placements: canViewMerchPlacements,
        tasks: canViewMerchTasks,
        staffAccess: canViewMerchStaffAccess,
        ledger: canViewLedger,
        helper: canViewHelper,
      }).some((module) => module.items.some((item) => item.available && item.path === path))
    ) {
      setMobileSidebarLocation(null)
      // «Помощник» is a page of its own: it opens in a new tab and the admin stays where it was.
      if (path === '/helper') {
        window.open(path, '_blank', 'noopener')
        return
      }
      // «Аналитика» and the report by pharmacist read one period from the address: it stays when switching.
      const samePeriod = path.startsWith('/dashboard') && location.pathname.startsWith('/dashboard')
      navigate({ pathname: path, search: samePeriod ? location.search : '' })
    }
  }

  // Global ⌘K / Ctrl+K — toggle command palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setMobileSidebarLocation(null)
        if (commandPaletteOpen) closeCommandPalette()
        else openCommandPalette()
      } else if (e.key === 'Escape' && commandPaletteOpen) {
        closeCommandPalette()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [commandPaletteOpen, openCommandPalette, closeCommandPalette])

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const handleSidebarToggle = () => {
    if (isMobile)
      setMobileSidebarLocation((openAt) => (openAt === locationKey ? null : locationKey))
    else toggleSidebar()
  }

  useEffect(() => {
    const closeOnHistoryNavigation = () => setMobileSidebarLocation(null)
    window.addEventListener('popstate', closeOnHistoryNavigation)
    return () => window.removeEventListener('popstate', closeOnHistoryNavigation)
  }, [])

  useEffect(() => {
    const sidebar = sidebarRef.current
    const content = contentRef.current
    if (!mobileSidebarOpen || !sidebar || !content) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // Capture the opener before making the workspace inert; inert may blur it.
    content.inert = true
    sidebar.querySelector<HTMLElement>('[data-mobile-navigation-close]')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMobileSidebarLocation(null)
        return
      }
      if (event.key !== 'Tab') return
      const targets = Array.from(
        sidebar.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0 && !element.closest('[inert]'))
      const first = targets[0]
      const last = targets.at(-1)
      if (!first || !last) {
        event.preventDefault()
        sidebar.focus()
      } else if (
        event.shiftKey &&
        (document.activeElement === first || !sidebar.contains(document.activeElement))
      ) {
        event.preventDefault()
        last.focus()
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !sidebar.contains(document.activeElement))
      ) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      content.inert = false
      document.removeEventListener('keydown', onKey, true)
      if (
        previous?.isConnected &&
        (document.activeElement === document.body || sidebar.contains(document.activeElement))
      ) {
        previous.focus({ preventScroll: true })
      }
    }
  }, [mobileSidebarOpen])

  // RequireAuth уже гарантирует не-null user; этот guard — для TS narrowing.
  if (!authedUser) return null

  // Смена роли — ДЕМО-механика (подменяет authedUser фейком без нового JWT):
  // UI показывал бы чужую личность, а API-запросы шли бы под исходным токеном.
  // В проде прячем и пункт меню, и саму модалку — роли назначает админ на бэке.
  const roleSwitchEnabled = import.meta.env.DEV

  return (
    <ToastHost>
      <div className="admin-console flex h-dvh w-full min-w-0 overflow-hidden bg-paper">
        {mobileSidebarOpen && (
          <button
            type="button"
            aria-label="Закрыть основную навигацию"
            tabIndex={-1}
            className="scrim fixed inset-0 z-40 md:hidden"
            onClick={() => setMobileSidebarLocation(null)}
          />
        )}
        <Sidebar
          navigationRef={sidebarRef}
          active={activeSection}
          onSelect={onSelectSection}
          collapsed={isMobile ? false : sidebarCollapsed}
          mobileOpen={mobileSidebarOpen}
          onMobileClose={() => setMobileSidebarLocation(null)}
          onToggle={handleSidebarToggle}
          onContractOpen={() => {
            setMobileSidebarLocation(null)
            openContractModal()
          }}
          user={authedUser}
          activeTrainingTab={activeTrainingTab}
          onSelectTrainingTab={onSelectTrainingTab}
          pathname={location.pathname}
          onNavigate={onNavigate}
          canViewMerchInventory={canViewMerchInventory}
          canViewMerchPlacements={canViewMerchPlacements}
          canViewMerchTasks={canViewMerchTasks}
          canViewMerchStaffAccess={canViewMerchStaffAccess}
          canViewLedger={canViewLedger}
          canViewHelper={canViewHelper}
        />
        <div ref={contentRef} className="flex min-w-0 flex-1 flex-col">
          <Topbar
            sectionLabel={activeLabel}
            workspaceLabel={workspaceLabelForRole(authedUser.role)}
            role={authedUser}
            onRoleSwitch={roleSwitchEnabled ? openRoleSwitcher : undefined}
            onLogout={handleLogout}
            onProfile={() => {
              setMobileSidebarLocation(null)
              navigate('/account')
            }}
            onMenu={handleSidebarToggle}
            onCommand={openCommandPalette}
          />
          <main className="scrollbar-thin min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pb-8 pt-4 sm:px-5">
            <ModuleTabs
              modules={adminNavigationForRole(authedUser.role, {
                inventory: canViewMerchInventory,
                placements: canViewMerchPlacements,
                tasks: canViewMerchTasks,
                staffAccess: canViewMerchStaffAccess,
                ledger: canViewLedger,
                helper: canViewHelper,
              })}
              active={activeSection}
              activeTrainingTab={activeTrainingTab}
              pathname={location.pathname}
              onNavigate={onNavigate}
            />
            <Outlet />
          </main>
        </div>

        {roleSwitchEnabled && (
          <RoleSwitcher
            open={roleSwitcherOpen}
            onClose={closeRoleSwitcher}
            current={authedUser}
            onPick={setActiveRole}
          />
        )}
        <ContractModal open={contractModalOpen} onClose={closeContractModal} user={authedUser} />
        {commandPaletteOpen && (
          <CommandPalette
            user={authedUser}
            onClose={closeCommandPalette}
            onNav={onSelectSection}
            onNavigate={onNavigate}
            onOpenPharmacy={(id) => {
              if (canAccessSection(authedUser.role, 'pharmacies')) {
                setMobileSidebarLocation(null)
                navigate(`/pharmacies/${id}`)
              }
            }}
            canViewMerchInventory={canViewMerchInventory}
            canViewMerchPlacements={canViewMerchPlacements}
            canViewMerchTasks={canViewMerchTasks}
            canViewMerchStaffAccess={canViewMerchStaffAccess}
            canViewLedger={canViewLedger}
            canViewHelper={canViewHelper}
          />
        )}
      </div>
    </ToastHost>
  )
}

function useNarrowAdminShell() {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const media = window.matchMedia('(max-width: 767px)')
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  return matches
}
