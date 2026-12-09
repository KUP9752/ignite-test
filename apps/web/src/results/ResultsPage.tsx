import {
  Alert,
  Box,
  Button,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import { DataGrid, type GridColDef } from '@mui/x-data-grid'
import { useEffect, useState } from 'react'
import { OutcomeChip, type Outcome } from '../OutcomeChip'
import { day, money } from '../format'
import { navigate, useRoute } from '../router'
import { useSearchSets } from '../searchSets/queries'
import { exportUrl, useResults, type ResultFilters } from './queries'

type Row = {
  id: string
  title: string | null
  latest: string
  buyers: string[]
  winners: string[]
  regions: string[]
  value: number | null
  outcome: Outcome
  score: number
  summary: string | null
}

function Wrapped({ text }: { text: string }) {
  return <Box sx={{ py: 1, whiteSpace: 'normal', lineHeight: 1.35 }}>{text}</Box>
}

const columns: GridColDef<Row>[] = [
  { field: 'latest', headerName: 'Latest notice', width: 115, valueFormatter: (value: string) => day(value) },
  {
    field: 'title',
    headerName: 'Tender',
    flex: 2,
    minWidth: 260,
    renderCell: ({ row }) => (
      <Box sx={{ py: 1, lineHeight: 1.35, whiteSpace: 'normal' }}>
        <Typography variant="body2" sx={{ fontWeight: 500 }}>{row.title ?? 'Untitled'}</Typography>
        {row.summary && <Typography variant="caption" color="text.secondary">{row.summary}</Typography>}
      </Box>
    ),
  },
  { field: 'buyers', headerName: 'Buyer', flex: 1, minWidth: 160, valueGetter: (value: string[]) => value.join(', '), renderCell: ({ value }) => <Wrapped text={value} /> },
  { field: 'winners', headerName: 'Winner', flex: 1, minWidth: 140, valueGetter: (value: string[]) => value.join(', '), renderCell: ({ value }) => <Wrapped text={value} /> },
  { field: 'regions', headerName: 'Region', width: 90, valueGetter: (value: string[]) => value.join(' ') },
  { field: 'value', headerName: 'Value', width: 120, align: 'right', headerAlign: 'right', valueFormatter: (value: number | null) => money(value) },
  { field: 'score', headerName: 'Score', width: 70, type: 'number' },
  { field: 'outcome', headerName: 'Result', width: 130, renderCell: ({ row }) => <OutcomeChip outcome={row.outcome} /> },
]

const outcomeHelp = {
  match: 'Tenders the judge matched',
  candidates: 'Every tender whose signals reached the set\'s minimum, judged or not',
  all: 'Every tender, the score of its signals first',
}

/** A search set's results: every tender that matched, or every candidate, with filters and a CSV export. */
export function ResultsPage() {
  const { params } = useRoute()
  const searchSets = useSearchSets()
  const filters: ResultFilters = {
    set: params.get('set') ?? searchSets.data?.find(set => set.key === 'forschungszulage')?.key ?? searchSets.data?.[0]?.key ?? '',
    outcome: (params.get('outcome') as ResultFilters['outcome'] | null) ?? 'match',
    q: params.get('q') ?? undefined,
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
    region: params.get('region') ?? undefined,
    cpv: params.get('cpv') ?? undefined,
    minValue: params.get('minValue') ?? undefined,
  }
  const [paging, setPaging] = useState({ page: 0, pageSize: 25 })
  const results = useResults(filters, paging.page, paging.pageSize)

  // a text field writes to the URL once typing pauses
  const [draft, setDraft] = useState({ q: filters.q ?? '', region: filters.region ?? '', cpv: filters.cpv ?? '', minValue: filters.minValue ?? '' })
  const update = (change: Partial<ResultFilters>) => {
    setPaging(current => ({ ...current, page: 0 }))
    navigate('results', { ...filters, ...change }, true)
  }
  useEffect(() => {
    const timer = setTimeout(() => {
      if (draft.q !== (filters.q ?? '') || draft.region !== (filters.region ?? '') || draft.cpv !== (filters.cpv ?? '') || draft.minValue !== (filters.minValue ?? '')) update(draft)
    }, 400)
    return () => clearTimeout(timer)
  })

  const selected = searchSets.data?.find(set => set.key === filters.set)

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'flex-end' }, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="h5" component="h1">Results</Typography>
          <Typography variant="body2" color="text.secondary">
            {selected?.description ?? 'Tenders evaluated against a search set.'}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <TextField select size="small" label="Search set" value={searchSets.data ? filters.set : ''} onChange={event => update({ set: event.target.value })} sx={{ minWidth: 220 }}>
            {(searchSets.data ?? []).map(set => <MenuItem key={set.key} value={set.key}>{set.name}</MenuItem>)}
          </TextField>
          <ToggleButtonGroup size="small" exclusive value={filters.outcome} onChange={(_, outcome) => outcome && update({ outcome })}>
            {(['match', 'candidates', 'all'] as const).map(outcome => (
              <Tooltip key={outcome} title={outcomeHelp[outcome]}>
                <ToggleButton value={outcome}>{outcome === 'match' ? 'Matches' : outcome === 'candidates' ? 'Candidates' : 'All'}</ToggleButton>
              </Tooltip>
            ))}
          </ToggleButtonGroup>
        </Stack>
      </Stack>

      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField size="small" label="Title contains" value={draft.q} onChange={event => setDraft({ ...draft, q: event.target.value })} sx={{ minWidth: 220 }} />
        <TextField size="small" label="From" type="date" value={filters.from ?? ''} onChange={event => update({ from: event.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField size="small" label="To" type="date" value={filters.to ?? ''} onChange={event => update({ to: event.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField size="small" label="Region (NUTS)" placeholder="DE2" value={draft.region} onChange={event => setDraft({ ...draft, region: event.target.value })} sx={{ width: 150 }} />
        <TextField size="small" label="CPV starts with" placeholder="73" value={draft.cpv} onChange={event => setDraft({ ...draft, cpv: event.target.value })} sx={{ width: 160 }} />
        <TextField size="small" label="Value at least (€)" type="number" value={draft.minValue} onChange={event => setDraft({ ...draft, minValue: event.target.value })} sx={{ width: 180 }} />
        <Box sx={{ flexGrow: 1 }} />
        <Button href={exportUrl(filters)} download disabled={!filters.set}>Export CSV</Button>
      </Stack>

      {results.isError && <Alert severity="error">{results.error.message}</Alert>}

      <DataGrid
        rows={(results.data?.rows ?? []) as Row[]}
        rowCount={results.data?.total ?? 0}
        columns={columns}
        loading={results.isFetching}
        paginationMode="server"
        paginationModel={paging}
        onPaginationModelChange={setPaging}
        pageSizeOptions={[25, 50, 100]}
        getRowHeight={() => 'auto'}
        disableColumnSorting
        disableColumnFilter
        disableRowSelectionOnClick
        onRowClick={({ row }) => navigate(`tenders/${row.id}`)}
        localeText={{ noRowsLabel: filters.outcome === 'match' ? 'No matches with these filters. Candidates shows the tenders still to be judged.' : 'No tenders with these filters.' }}
        sx={{ '& .MuiDataGrid-row': { cursor: 'pointer' }, minHeight: 400 }}
      />
    </Stack>
  )
}
