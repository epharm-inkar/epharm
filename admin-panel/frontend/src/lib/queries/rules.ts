// Rules Engine — TanStack Query хуки.
// Каждый mutation инвалидирует список — таблица обновляется без локального state.

import { useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type {
  RuleDto,
  RuleStatus,
  RuleType,
} from '@/lib/api-types'

export interface RuleListFilter {
  type?: RuleType
  status?: RuleStatus
}

const rulesKeys = {
  all: ['rules'] as const,
  list: (filter?: RuleListFilter) => [...rulesKeys.all, 'list', filter ?? {}] as const,
  detail: (id: string) => [...rulesKeys.all, 'detail', id] as const,
}

export function useRules(
  filter: RuleListFilter = {},
  options?: Partial<UseQueryOptions<RuleDto[]>>,
) {
  return useQuery<RuleDto[]>({
    queryKey: rulesKeys.list(filter),
    queryFn: () => api.get<RuleDto[]>('/api/admin/rules', { params: filter }).then((r) => r.data),
    ...options,
  })
}
