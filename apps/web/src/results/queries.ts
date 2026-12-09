import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../api'

export type ResultFilters = {
  set: string
  outcome: 'match' | 'candidates' | 'all'
  q?: string
  from?: string
  to?: string
  region?: string
  cpv?: string
  minValue?: string
}

const query = (filters: ResultFilters) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== '')) as ResultFilters

export const exportUrl = (filters: ResultFilters) => `/api/tenders/export.csv?${new URLSearchParams(query(filters)).toString()}`

export const useResults = (filters: ResultFilters, page: number, pageSize: number) =>
  useQuery({
    queryKey: ['tenders', filters, page, pageSize],
    enabled: filters.set !== '',
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const response = await api.tenders.$get({ query: { ...query(filters), page: String(page), pageSize: String(pageSize) } })
      const body = await response.json()
      if ('issues' in body) throw new Error(body.issues.map(issue => `${issue.path} ${issue.message}`).join(', '))
      return body
    },
  })

export const useTender = (id: string) =>
  useQuery({
    queryKey: ['tender', id],
    queryFn: async () => {
      const response = await api.tenders[':id'].$get({ param: { id } })
      const body = await response.json()
      if ('issues' in body) throw new Error(body.issues.map(issue => issue.message).join(', '))
      return body
    },
  })
