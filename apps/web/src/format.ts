const kinds: Record<string, string> = {
  private: 'Private company',
  'public-undertaking': 'Public undertaking',
  authority: 'Public authority',
  unknown: 'Unknown kind',
}

export const kindLabel = (kind: string) => kinds[kind] ?? kind

export const money = (amount: number | null | undefined, currency = 'EUR') =>
  amount === null || amount === undefined
    ? ''
    : new Intl.NumberFormat('de-DE', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)

export const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('de-DE')

const sources: Record<string, string> = { ted: 'TED', oeffentlichevergabe: 'Bekanntmachungsservice' }

export const sourceLabel = (source: string) => sources[source] ?? source

const noticeTypes: Record<string, string> = {
  'cn-standard': 'Contract notice',
  'cn-social': 'Contract notice',
  'cn-desg': 'Design contest',
  'can-standard': 'Award notice',
  'can-social': 'Award notice',
  'can-modif': 'Modification',
  'pin-only': 'Prior information',
  'pin-buyer': 'Prior information',
  'pin-cfc-standard': 'Prior information',
  'pin-rtl': 'Prior information',
  corr: 'Correction',
  veat: 'Voluntary transparency',
}

export const noticeTypeLabel = (type: string | null | undefined) => (type ? (noticeTypes[type] ?? type) : '')
