import { Alert, Box, Chip, MenuItem, Stack, TextField, Typography } from '@mui/material'
import { DataGrid, type GridColDef } from '@mui/x-data-grid'
import { day } from '../format'
import { navigate, useRoute } from '../router'
import { useSearchSets } from '../searchSets/queries'
import { useProspects } from './queries'

type Row = { id: string; name: string; matches: number; recent: number; before: number; asBuyer: number; asWinner: number; lastMatch: string; hot: boolean }

/** Private companies ranked by the tenders they took part in that matched a set, growing ones first. */
export function ProspectsPage() {
  const { params } = useRoute()
  const searchSets = useSearchSets()
  const set = params.get('set') ?? searchSets.data?.find(entry => entry.key === 'forschungszulage')?.key ?? searchSets.data?.[0]?.key ?? ''
  const months = Number(params.get('months') ?? 6)
  const prospects = useProspects(set, months)

  const columns: GridColDef<Row>[] = [
    {
      field: 'name',
      headerName: 'Company',
      flex: 2,
      minWidth: 240,
      renderCell: ({ row }) => (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', height: '100%' }}>
          <span>{row.name}</span>
          {row.hot && <Chip size="small" color="warning" label="Hot" title={`More matches in the last ${months} months than in the ${months} before`} />}
        </Stack>
      ),
    },
    { field: 'recent', headerName: `Last ${months} months`, type: 'number', width: 130 },
    { field: 'before', headerName: `${months} months before`, type: 'number', width: 150 },
    { field: 'matches', headerName: 'All matches', type: 'number', width: 110 },
    { field: 'asBuyer', headerName: 'As buyer', type: 'number', width: 100 },
    { field: 'asWinner', headerName: 'As winner', type: 'number', width: 100 },
    { field: 'lastMatch', headerName: 'Latest', width: 110, valueFormatter: (value: string) => day(value) },
  ]

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ justifyContent: 'space-between', alignItems: { md: 'flex-end' } }}>
        <Box>
          <Typography variant="h5" component="h1">Prospects</Typography>
          <Typography variant="body2" color="text.secondary">
            Private companies that took part in matching tenders, as buyer or winner. Hot: at least two matches in the latest window, and more than in the window before.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <TextField select size="small" label="Search set" value={searchSets.data ? set : ''} onChange={event => navigate('prospects', { set: event.target.value, months }, true)} sx={{ minWidth: 220 }}>
            {(searchSets.data ?? []).map(entry => <MenuItem key={entry.key} value={entry.key}>{entry.name}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Window" value={months} onChange={event => navigate('prospects', { set, months: event.target.value }, true)}>
            {[3, 6, 12].map(value => <MenuItem key={value} value={value}>{value} months</MenuItem>)}
          </TextField>
        </Stack>
      </Stack>
      {prospects.isError && <Alert severity="error">{prospects.error.message}</Alert>}
      <DataGrid
        rows={(prospects.data ?? []) as Row[]}
        columns={columns}
        loading={prospects.isFetching}
        autoHeight
        pageSizeOptions={[25, 50, 100]}
        initialState={{ pagination: { paginationModel: { pageSize: 25 } } }}
        disableRowSelectionOnClick
        onRowClick={({ row }) => navigate(`companies/${row.id}`)}
        localeText={{ noRowsLabel: 'No private company has a matching tender yet.' }}
        sx={{ '& .MuiDataGrid-row': { cursor: 'pointer' } }}
      />
    </Stack>
  )
}
