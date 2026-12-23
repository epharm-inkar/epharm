// The name of a city, a division or a manager (МАС) that may be unknown: «Дивизион 6», «Город не указан».

import { useT } from '@/i18n'
import type { Dimension } from './substitutionGroups'

/** The name of a row or of the chosen place: an unknown city, division or manager gets a name too. */
export function usePlaceTitle() {
  const t = useT()
  return (by: Dimension, name: string) => {
    if (by === 'division') return name ? t('subst.division', { n: name }) : t('subst.noDivision')
    if (by === 'manager') return name || t('subst.noManager')
    if (by === 'city') return name || t('subst.noCity')
    return name || t('subst.noPharmacy')
  }
}
