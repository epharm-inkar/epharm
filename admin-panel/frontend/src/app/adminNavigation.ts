import type { ComponentType } from 'react'
import { Sparkles } from 'lucide-react'
import type { AdminRole } from '@/lib/api-types'
import { SECTIONS, type SectionId } from '@/mocks/fixtures'
import {
  IconDashboard,
  IconLMS,
  IconPharmacist,
  IconPharmacy,
  IconPromo,
  IconSettings,
  IconLayers,
} from '@/ui/icons'
import { canAccessSection, isTrainingWorkspaceRole } from './accessPolicy'
import { SECTION_ROUTES } from './routes'
import { TRAINING_NAVIGATION, trainingPath, type TrainingTab } from './trainingNavigation'

export type AdminModuleId =
  | 'helper'
  | 'analytics'
  | 'motivation'
  | 'training'
  | 'merch'
  | 'network'
  | 'pharmacists'
  | 'management'
export interface AdminNavigationItem {
  id: string
  labelKey?: string
  label?: string
  section?: SectionId
  trainingTab?: TrainingTab
  path?: string
  available: boolean
  hqOnly?: boolean
}
export interface AdminNavigationModule {
  id: AdminModuleId
  Icon: ComponentType<{ size?: number; className?: string }>
  items: AdminNavigationItem[]
}

const section = (id: SectionId): AdminNavigationItem => ({
  id,
  section: id,
  labelKey: `nav.${id}`,
  path: SECTION_ROUTES[id],
  available: true,
})

/** Existing route identities stay unchanged; grouping never grants server permissions. */
const ADMIN_NAVIGATION: readonly AdminNavigationModule[] = [
  {
    // INK-542 (owner, 14.12.2026): the assistant demo, only for the shared HQ account; the server decides who.
    id: 'helper',
    Icon: Sparkles,
    items: [{ id: 'helper', section: 'dashboard', labelKey: 'nav.helper', path: '/helper', available: true }],
  },
  {
    id: 'analytics',
    Icon: IconDashboard,
    // «Аналитика lift» and «Отчёты по кампаниям» are out of the menu (owner, 01.12.2026: nobody uses them);
    // /lift and /dashboard/reports still open for old links.
    items: [
      section('dashboard'),
      {
        // Sasha, 14.12.2026: how all sales, promo and promo by tips grow or fall, by city and division.
        id: 'sales_report',
        section: 'dashboard',
        labelKey: 'nav.sales_report',
        path: '/dashboard/sales',
        available: true,
      },
      {
        id: 'pharmacist_report',
        section: 'dashboard',
        labelKey: 'nav.pharmacist_report',
        path: '/dashboard/pharmacists',
        available: true,
      },
      {
        // Sasha, 05.12.2026: which promo products sell well and which do not, a tab next to the pharmacists.
        id: 'promo_report',
        section: 'dashboard',
        labelKey: 'nav.promo_report',
        path: '/dashboard/promo-products',
        available: true,
      },
    ],
  },
  {
    id: 'motivation',
    Icon: IconPromo,
    // «Rules Engine» is out of the menu (owner, 26.11.2026); /rules still opens for old links.
    items: [
      section('promo'),
      section('reconcile'),
      section('ledger'),
      section('finance'),
    ],
  },
  {
    id: 'training',
    Icon: IconLMS,
    items: [
      ...TRAINING_NAVIGATION.map((item) => ({
        id: `training_${item.value}`,
        section: 'lms' as const,
        trainingTab: item.value,
        label: item.sidebarLabel,
        path: trainingPath(item.value),
        available: true,
      })),
      section('ai_exam'),
    ],
  },
  {
    id: 'merch',
    Icon: IconLayers,
    items: [section('merch_placements'), section('merch_tasks'), section('merch_inventory')],
  },
  {
    id: 'network',
    Icon: IconPharmacy,
    items: [
      section('pharmacies'),
      section('storefront'),
      section('screens'),
      section('fulfillment'),
    ],
  },
  { id: 'pharmacists', Icon: IconPharmacist, items: [section('pharmacists')] },
  { id: 'management', Icon: IconSettings, items: [section('settings')] },
]

export interface MerchNavigationCapabilities {
  inventory?: boolean
  placements?: boolean
  tasks?: boolean
  staffAccess?: boolean
  ledger?: boolean
  helper?: boolean
}
export function adminNavigationForRole(
  role: AdminRole,
  capabilities: boolean | MerchNavigationCapabilities = false,
): AdminNavigationModule[] {
  const caps = typeof capabilities === 'boolean' ? { inventory: capabilities } : capabilities
  const merchGranted = caps.inventory || caps.placements || caps.tasks
  return ADMIN_NAVIGATION.map((module) => ({
    ...module,
    items: module.items.flatMap((item) => {
      if (item.section === 'ledger') return caps.ledger ? [item] : []
      if (item.id === 'helper') return caps.helper ? [item] : []
      if (item.section?.startsWith('merch_')) {
        const permitted =
          item.section === 'merch_inventory'
            ? caps.inventory
            : item.section === 'merch_placements'
              ? caps.placements
              : caps.tasks
        if (permitted) return [item]
        return item.section !== 'merch_inventory' &&
          (!isTrainingWorkspaceRole(role) || merchGranted)
          ? [{ ...item, available: false, path: undefined }]
          : []
      }
      return item.section &&
        canAccessSection(role, item.section) &&
        (!item.hqOnly || role === 'HQ_HEAD' || role === 'SYSTEM_ADMIN')
        ? [item]
        : []
    }),
  })).filter((module) => module.items.length > 0)
}

export function activeNavigationItem(
  item: AdminNavigationItem,
  active: SectionId,
  trainingTab: TrainingTab,
  pathname: string,
): boolean {
  if (item.trainingTab) return active === 'lms' && item.trainingTab === trainingTab
  if (item.id === 'helper') return pathname.startsWith('/helper')
  if (item.id === 'campaign_reports') return pathname.startsWith('/dashboard/reports')
  if (item.id === 'sales_report') return pathname.startsWith('/dashboard/sales')
  if (item.id === 'pharmacist_report') return pathname.startsWith('/dashboard/pharmacists')
  if (item.id === 'promo_report') return pathname.startsWith('/dashboard/promo-products')
  return (
    item.section === active &&
    !pathname.startsWith('/helper') &&
    !(item.section === 'merch_tasks' && pathname.startsWith('/merch/staff-access')) &&
    !(
      active === 'dashboard' &&
      (pathname.startsWith('/dashboard/reports') ||
        pathname.startsWith('/dashboard/sales') ||
        pathname.startsWith('/dashboard/pharmacists') ||
        pathname.startsWith('/dashboard/promo-products'))
    )
  )
}

export function navigationIcon(item: AdminNavigationItem) {
  if (item.trainingTab)
    return TRAINING_NAVIGATION.find((tab) => tab.value === item.trainingTab)?.Icon
  return SECTIONS.find((entry) => entry.id === item.section)?.Icon
}
