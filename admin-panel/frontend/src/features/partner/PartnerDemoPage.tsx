import { demoSource } from './demo'
import { PartnerCabinet } from './PartnerPage'

/** /partner/demo: the cabinet with made-up figures, without a sign-in and without a single request. */
export default function PartnerDemoPage() {
  return <PartnerCabinet source={demoSource} example />
}
