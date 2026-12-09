import { Chip } from '@mui/material'

export type Outcome = 'match' | 'no-match' | 'below-threshold' | 'not-judged' | 'judge-failed'

const outcomes: Record<Outcome, { label: string; color: 'success' | 'default' | 'warning' | 'error' | 'info'; title: string }> = {
  match: { label: 'Match', color: 'success', title: 'The judge found what the set looks for' },
  'no-match': { label: 'No match', color: 'default', title: 'The signals reached the minimum, but the judge said no' },
  'below-threshold': { label: 'Below minimum', color: 'default', title: 'The signals did not reach the set\'s minimum score, so the judge was not asked' },
  'not-judged': { label: 'Not judged', color: 'info', title: 'The signals reached the minimum, but no judge could run (no API key)' },
  'judge-failed': { label: 'Judge failed', color: 'warning', title: 'The judge\'s answer could not be used' },
}

export function OutcomeChip({ outcome }: { outcome: Outcome }) {
  const { label, color, title } = outcomes[outcome]
  return <Chip size="small" label={label} color={color} variant={outcome === 'match' ? 'filled' : 'outlined'} title={title} />
}
