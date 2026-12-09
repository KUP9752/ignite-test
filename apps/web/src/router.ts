import { useSyncExternalStore } from 'react'

/** A page and its parameters, kept in the URL's hash so a link or a reload opens the same view: #/companies/<id>?tab=x */
export type Route = { path: string[]; params: URLSearchParams }

const read = (): Route => {
  const [path = '', query = ''] = window.location.hash.replace(/^#\/?/, '').split('?')
  return { path: path.split('/').filter(Boolean).map(decodeURIComponent), params: new URLSearchParams(query) }
}

let current = read()
const subscribe = (notify: () => void) => {
  const onChange = () => {
    current = read()
    notify()
  }
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export const useRoute = () => useSyncExternalStore(subscribe, () => current)

/** The hash link to a page, leaving out empty parameters. */
export const href = (path: string, params: Record<string, string | number | undefined> = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).flatMap(([key, value]) => (value === undefined || value === '' ? [] : [[key, String(value)]])),
  ).toString()
  return `#/${path}${query ? `?${query}` : ''}`
}

export const navigate = (path: string, params?: Record<string, string | number | undefined>, replace = false) => {
  const next = href(path, params)
  if (replace) window.history.replaceState(null, '', next)
  else window.history.pushState(null, '', next)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}
