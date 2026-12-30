// React Router v6 — 12 routes + /login. Каждая защищённая секция lazy-loaded.
// /login отдельный (без AppShell). RequireAuth защищает всё кроме /login.

import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './AppShell'
import { RequireAuth } from './RequireAuth'
import NotFoundPage from './NotFoundPage'
import type { SectionId } from '@/mocks/fixtures'
import { useUiStore } from './store'
import AdministrativeHome from './AdministrativeHome'
import { SectionRoute } from './SectionRoute'
import { PublicPortal } from './PublicPortal'

const LoginPage = lazy(() => import('@/features/auth/LoginPage'))
const LearnerTraining = lazy(() => import('@/features/learner/LearnerTrainingPage'))
const LearnerOneTimeEntry = lazy(() => import('@/features/learner/LearnerOneTimeEntryPage'))
const MerchClaim = lazy(() => import('@/features/merch/MerchClaimPage'))
const Dashboard = lazy(() => import('@/features/dashboard/DashboardPage'))
const PharmacistReport = lazy(() => import('@/features/dashboard/PharmacistReportPage'))
const PromoProductsReport = lazy(() => import('@/features/dashboard/PromoProductsPage'))
const SalesReport = lazy(() => import('@/features/dashboard/SalesReportPage'))
const HelperApp = lazy(() => import('@/helper-app/HelperApp'))
const CampaignReports = lazy(() => import('@/features/reports/CampaignReportsPage'))
const Promo = lazy(() => import('@/features/promo/PromoPage'))
const PromoDetail = lazy(() => import('@/features/promo/PromoDetailPage'))
const Rules = lazy(() => import('@/features/rules/RulesPage'))
const Screens = lazy(() => import('@/features/screens/ScreensPage'))
const PharmacyDetail = lazy(() => import('@/features/pharmacies/PharmacyDetailPage'))
const Finance = lazy(() => import('@/features/finance/FinancePage'))
const Lift = lazy(() => import('@/features/lift/LiftPage'))
const LMS = lazy(() => import('@/features/lms/LMSPage'))
const Settings = lazy(() => import('@/features/settings/SettingsPage'))
const AccountProfile = lazy(() => import('@/features/settings/AccountProfilePage'))
const Fulfillment = lazy(() => import('@/features/fulfillment/FulfillmentPage'))
const MerchInventory = lazy(() => import('@/features/merch/MerchInventoryPage'))
const MerchPlacements = lazy(() => import('@/features/merch/MerchPlacementsPage'))
const MerchTasks = lazy(() => import('@/features/merch/MerchTasksPage'))
const Ledger = lazy(() => import('@/features/reports/LedgerPage'))
const PublicMerchTask = lazy(() => import('@/features/merch/PublicMerchTaskPage'))
const StaffAccess = lazy(() => import('@/features/merch/StaffAccessPage'))
const AdminStaffAccess = lazy(() => import('@/features/merch/AdminStaffAccessPage'))
const MerchPortal = lazy(() => import('@/features/merch/MerchPortalPage'))
const ProducerLogin = lazy(() => import('@/features/merch/ProducerLoginPage'))
const Partner = lazy(() => import('@/features/partner/PartnerPage'))
const PartnerDemo = lazy(() => import('@/features/partner/PartnerDemoPage'))
const Producer = lazy(() => import('@/features/merch/ProducerPage'))

function PageFallback() {
  return (
    <div className="flex items-center justify-center py-20 text-[13px] text-ink-400">Загрузка…</div>
  )
}

function withSuspense(node: React.ReactNode) {
  return <Suspense fallback={<PageFallback />}>{node}</Suspense>
}

function publicPortal(node: React.ReactNode) {
  return <PublicPortal>{withSuspense(node)}</PublicPortal>
}

function protectedPage(section: SectionId, page: React.ReactNode) {
  return <SectionRoute section={section}>{withSuspense(page)}</SectionRoute>
}

function HomeRedirect() {
  const user = useUiStore((state) => state.authedUser)
  const isPhone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(max-width: 767px)').matches || window.innerWidth < 768)
  return user ? <AdministrativeHome /> : <Navigate to={isPhone ? '/learn' : '/login'} replace />
}

export function AppRouter() {
  return (
    <Routes>
      {/* Public — login screen без AppShell */}
      <Route path="/login" element={withSuspense(<LoginPage />)} />
      <Route path="/producer/login" element={publicPortal(<ProducerLogin />)} />
      <Route path="/tasks/staff" element={publicPortal(<PublicMerchTask />)} />
      <Route path="/staff" element={publicPortal(<StaffAccess />)} />
      <Route path="/merch/staff" element={publicPortal(<StaffAccess />)} />
      <Route path="/merch/portal" element={publicPortal(<MerchPortal />)} />
      {/* The owner of a course watches its results (INK-942); a realm of its own, outside the console. */}
      <Route path="/partner" element={publicPortal(<Partner />)} />
      <Route path="/partner/demo" element={publicPortal(<PartnerDemo />)} />
      <Route path="/producer" element={publicPortal(<Producer />)} />
      <Route path="/learn" element={withSuspense(<LearnerTraining />)} />
      <Route path="/learn/enter" element={withSuspense(<LearnerOneTimeEntry />)} />
      <Route path="/learn/merch/tasks/:taskId" element={withSuspense(<LearnerTraining />)} />
      <Route path="/learn/merch/visits" element={withSuspense(<LearnerTraining />)} />
      <Route path="/learn/merch/claim" element={withSuspense(<MerchClaim />)} />
      <Route path="/learn/catalog" element={withSuspense(<LearnerTraining />)} />
      <Route path="/learn/receipts" element={withSuspense(<LearnerTraining />)} />
      <Route path="/learn/training" element={withSuspense(<LearnerTraining />)} />
      <Route path="/learn/recommendations" element={withSuspense(<LearnerTraining />)} />
      <Route path="/learn/earn" element={withSuspense(<LearnerTraining />)} />
      <Route path="/learn/certificates" element={withSuspense(<LearnerTraining />)} />
      <Route path="/learn/profile" element={withSuspense(<LearnerTraining />)} />
      <Route path="/learn/course/:assignmentId" element={withSuspense(<LearnerTraining />)} />
      <Route
        path="/learn/course/:assignmentId/lesson/:lessonId"
        element={withSuspense(<LearnerTraining />)}
      />

      <Route path="/" element={<HomeRedirect />} />

      {/* Private — всё за RequireAuth → AppShell с Sidebar + Topbar */}
      <Route element={<RequireAuth />}>
        {/* «Помощник» is a page of its own, without the admin shell (INK-542). */}
        <Route path="/helper" element={withSuspense(<HelperApp />)} />
        <Route element={<AppShell />}>
          <Route path="/account" element={withSuspense(<AccountProfile />)} />
          <Route path="/dashboard" element={protectedPage('dashboard', <Dashboard />)} />
          <Route path="/dashboard/sales" element={protectedPage('dashboard', <SalesReport />)} />
          <Route
            path="/dashboard/pharmacists"
            element={protectedPage('dashboard', <PharmacistReport />)}
          />
          <Route
            path="/dashboard/promo-products"
            element={protectedPage('dashboard', <PromoProductsReport />)}
          />
          <Route
            path="/dashboard/reports"
            element={protectedPage('dashboard', <CampaignReports />)}
          />
          <Route path="/promo" element={protectedPage('promo', <Promo />)} />
          <Route path="/promo/:id" element={protectedPage('promo', <PromoDetail />)} />
          <Route path="/rules" element={protectedPage('rules', <Rules />)} />
          <Route path="/screens" element={protectedPage('screens', <Screens />)} />
          {/* Баннеры переехали внутрь раздела «Экраны» (вкладка). Редирект для старых ссылок. */}
          <Route path="/banners" element={<Navigate to="/screens" replace />} />
          {/* Owner, 17.12.2026: «Аптеки и товары», «Фармацевты», «Сверка чеков», «Витрина» and the AI exam are
              gone; old links land on the nearest living page. A pharmacy card still opens from the search. */}
          <Route path="/pharmacies" element={<Navigate to="/screens" replace />} />
          <Route path="/pharmacies/:id" element={protectedPage('pharmacies', <PharmacyDetail />)} />
          <Route path="/pharmacists" element={<Navigate to="/dashboard" replace />} />
          <Route path="/reconcile" element={<Navigate to="/dashboard" replace />} />
          <Route path="/ai-exam" element={<Navigate to="/lms" replace />} />
          <Route path="/finance" element={protectedPage('finance', <Finance />)} />
          <Route path="/lift" element={protectedPage('lift', <Lift />)} />
          <Route path="/lms" element={protectedPage('lms', <LMS />)} />
          {/* New scope is verified by the server capability, independent of legacy role navigation. */}
          <Route path="/merch/inventory" element={withSuspense(<MerchInventory />)} />
          <Route path="/merch/placements" element={withSuspense(<MerchPlacements />)} />
          <Route path="/merch/tasks" element={withSuspense(<MerchTasks />)} />
          <Route path="/merch/staff-access" element={withSuspense(<AdminStaffAccess />)} />
          <Route path="/finance/ledger" element={withSuspense(<Ledger />)} />
          <Route path="/settings" element={protectedPage('settings', <Settings />)} />
          <Route path="/storefront" element={<Navigate to="/screens" replace />} />
          <Route path="/fulfillment" element={protectedPage('fulfillment', <Fulfillment />)} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  )
}
