import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'

export type Issue = { path: string; message: string }

export type SaveResult =
  | { ok: true; key: string; definition: unknown }
  | { ok: false; issues: Issue[] }

const listKey = ['search-sets']

export const useSearchSets = () =>
  useQuery({
    queryKey: listKey,
    queryFn: async () => {
      const response = await api['search-sets'].$get()
      if (!response.ok) throw new Error(`Loading search sets failed with ${response.status}`)
      return response.json()
    },
  })

export const useLoadSearchSet = () => {
  const queryClient = useQueryClient()
  return (key: string) =>
    queryClient.fetchQuery({
      queryKey: [...listKey, key],
      staleTime: 0,
      queryFn: async () => {
        const response = await api['search-sets'][':key'].$get({ param: { key } })
        const body = await response.json()
        if ('issues' in body) throw new Error(body.issues.map(issue => issue.message).join(', '))
        return body
      },
    })
}

type SaveInput = { isNew: boolean; key: string; definition: unknown }

export const useSaveSearchSet = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ isNew, key, definition }: SaveInput): Promise<SaveResult> => {
      const response = isNew
        ? await api['search-sets'].$post({ json: { key, definition } })
        : await api['search-sets'][':key'].$put({ param: { key }, json: definition })
      const body = await response.json()
      if ('issues' in body) return { ok: false, issues: body.issues }
      return { ok: true, key: body.key, definition: body.definition }
    },
    onSuccess: result => {
      if (result.ok) return queryClient.invalidateQueries({ queryKey: listKey })
    },
  })
}
