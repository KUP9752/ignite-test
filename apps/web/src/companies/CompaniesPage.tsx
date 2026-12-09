import { Alert, FormControlLabel, Stack, Switch, TextField, Typography } from '@mui/material'
import { DataGrid, type GridColDef } from '@mui/x-data-grid'
import { useEffect, useState } from 'react'
import { kindLabel } from '../format'
import { navigate, useRoute } from '../router'
import { useCompanySearch } from './queries'

type Row = { id: string; name: string; kind: string; city: string | null; asBuyer: number; asWinner: number; matches: number }

const columns: GridColDef<Row>[] = [
  { field: 'name', headerName: 'Name', flex: 2, minWidth: 240 },
  { field: 'kind', headerName: 'Kind', width: 160, valueFormatter: (value: string) => kindLabel(value) },
  { field: 'city', headerName: 'City', width: 140 },
  { field: 'asBuyer', headerName: 'Notices as buyer', type: 'number', width: 140 },
  { field: 'asWinner', headerName: 'Notices as winner', type: 'number', width: 140 },
  { field: 'matches', headerName: 'Matched tenders', type: 'number', width: 140 },
]

/** Finds organisations by name, as buyers and winners name them in notices. */
export function CompaniesPage() {
  const { params } = useRoute()
  const [text, setText] = useState(params.get('q') ?? '')
  const privateOnly = params.get('all') !== '1'
  const q = params.get('q') ?? ''
  const search = useCompanySearch(q, privateOnly)

  useEffect(() => {
    const timer = setTimeout(() => {
      if (text !== q) navigate('companies', { q: text, all: privateOnly ? undefined : '1' }, true)
    }, 300)
    return () => clearTimeout(timer)
  }, [text, q, privateOnly])

  return (
    <Stack spacing={2}>
      <Typography variant="h5" component="h1">Companies</Typography>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <TextField autoFocus label="Company name" placeholder="Siemens, Fraunhofer, …" value={text} onChange={event => setText(event.target.value)} sx={{ flexGrow: 1, maxWidth: 520 }} />
        <FormControlLabel
          control={<Switch checked={privateOnly} onChange={event => navigate('companies', { q, all: event.target.checked ? undefined : '1' }, true)} />}
          label="Private companies only"
        />
      </Stack>
      {search.isError && <Alert severity="error">{search.error.message}</Alert>}
      {q.length >= 2 && (
        <DataGrid
          rows={(search.data ?? []) as Row[]}
          columns={columns}
          loading={search.isFetching}
          hideFooter
          autoHeight
          disableRowSelectionOnClick
          onRowClick={({ row }) => navigate(`companies/${row.id}`)}
          localeText={{ noRowsLabel: privateOnly ? 'No private company has that name. Switch off "Private companies only" to look among all organisations.' : 'No organisation has that name.' }}
          sx={{ '& .MuiDataGrid-row': { cursor: 'pointer' } }}
        />
      )}
    </Stack>
  )
}
