import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../api'

const fail = (body: { issues: { path: string; message: string }[] }) => new Error(body.issues.map(issue => issue.message).join(', '))

export const useCompanySearch = (q: string, privateOnly: boolean) =>
  useQuery({
    queryKey: ['companies', q, privateOnly],
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const response = await api.companies.$get({ query: privateOnly ? { q, kind: 'private' } : { q } })
      const body = await response.json()
      if ('issues' in body) throw fail(body)
      return body
    },
  })

export const useCompany = (id: string) =>
  useQuery({
    queryKey: ['company', id],
    queryFn: async () => {
      const response = await api.companies[':id'].$get({ param: { id } })
      const body = await response.json()
      if ('issues' in body) throw fail(body)
      return body
    },
  })

export const useProspects = (set: string, months: number) =>
  useQuery({
    queryKey: ['prospects', set, months],
    enabled: set !== '',
    queryFn: async () => {
      const response = await api.companies.prospects.$get({ query: { set, months: String(months) } })
      const body = await response.json()
      if ('issues' in body) throw fail(body)
      return body
    },
  })
