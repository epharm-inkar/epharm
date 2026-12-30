import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

/** Accesses of course owners (INK-942), given on a course card. */
export interface PartnerAccess {
  id: string
  company: string
  login: string
  programIds: string[]
  createdAt: string
  lastSeenAt: string | null
}
/** The password comes once, with the answer that made it. */
export interface PartnerPassword {
  partner: PartnerAccess
  password: string
}

const PATH = '/api/admin/training/partners'
// Starts with «access»: such keys are never kept in the browser's storage.
const KEY = ['access-course-partners'] as const

export function usePartnerAccesses() {
  return useQuery({ queryKey: KEY, queryFn: () => api.get<PartnerAccess[]>(PATH).then((r) => r.data) })
}

function useChange<T, R>(change: (input: T) => Promise<R>) {
  const client = useQueryClient()
  return useMutation({ mutationFn: change, onSuccess: () => client.invalidateQueries({ queryKey: KEY }) })
}

export const useCreatePartner = () =>
  useChange((body: { company: string; login: string; programId: string }) =>
    api.post<PartnerPassword>(PATH, body).then((r) => r.data),
  )

export const useRenewPartnerPassword = () =>
  useChange((id: string) => api.post<PartnerPassword>(`${PATH}/${id}/password`).then((r) => r.data))

export const useOpenCourse = () =>
  useChange(({ id, programId }: { id: string; programId: string }) =>
    api.put<PartnerAccess>(`${PATH}/${id}/programs/${programId}`).then((r) => r.data),
  )

export const useCloseCourse = () =>
  useChange(({ id, programId }: { id: string; programId: string }) =>
    api.delete<PartnerAccess>(`${PATH}/${id}/programs/${programId}`).then((r) => r.data),
  )
