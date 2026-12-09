import { Alert, Box, Chip, CircularProgress, Link, Paper, Stack, Typography } from '@mui/material'
import { DataGrid, type GridColDef } from '@mui/x-data-grid'
import { OutcomeChip, type Outcome } from '../OutcomeChip'
import { day, kindLabel, noticeTypeLabel, sourceLabel } from '../format'
import { href, navigate } from '../router'
import { useSearchSets } from '../searchSets/queries'
import { ActivityChart } from './ActivityChart'
import { useCompany } from './queries'

type Row = {
  rawNoticeId: string
  tenderId: string
  source: string
  publishedOn: string
  noticeType: string | null
  title: string | null
  roles: ('buyer' | 'winner')[]
  results: Record<string, { outcome: Outcome; score: number }>
}

/** One organisation: who it is, how its notices and matches develop month by month, and every notice it is named in. */
export function CompanyPage({ id }: { id: string }) {
  const company = useCompany(id)
  const searchSets = useSearchSets()
  if (company.isPending) return <CircularProgress />
  if (company.isError) return <Alert severity="error">{company.error.message}</Alert>

  const { name, kind, spellings, places, size, website, notices, activity } = company.data
  // a notice's own UUID for a party means nothing outside it
  const identifiers = company.data.identifiers.filter(identifier => !identifier.startsWith('uuid:'))
  const sets = searchSets.data ?? []
  const columns: GridColDef<Row>[] = [
    { field: 'publishedOn', headerName: 'Published', width: 105, valueFormatter: (value: string) => day(value) },
    {
      field: 'roles',
      headerName: 'Role',
      width: 130,
      renderCell: ({ row }) => row.roles.map(role => <Chip key={role} size="small" label={role === 'buyer' ? 'Buyer' : 'Winner'} sx={{ mr: 0.5 }} />),
    },
    { field: 'title', headerName: 'Notice', flex: 2, minWidth: 260 },
    { field: 'noticeType', headerName: 'Type', width: 140, valueFormatter: (value: string | null) => noticeTypeLabel(value) },
    { field: 'source', headerName: 'Source', width: 110, valueFormatter: (value: string) => sourceLabel(value) },
    ...sets.map((set): GridColDef<Row> => ({
      field: `set-${set.key}`,
      headerName: set.name,
      width: 150,
      valueGetter: (_, row) => row.results[set.key]?.outcome,
      renderCell: ({ row }) => {
        const result = row.results[set.key]
        return result ? <OutcomeChip outcome={result.outcome} /> : <Typography variant="caption" color="text.secondary">not evaluated</Typography>
      },
    })),
  ]

  return (
    <Stack spacing={3}>
      <Box>
        <Link href={href('companies')} variant="body2">← Companies</Link>
        <Typography variant="h5" component="h1" sx={{ mt: 1 }}>{name}</Typography>
        <Typography variant="body2" color="text.secondary">
          {kindLabel(kind)}
          {size && ` · ${size}`}
          {places.length > 0 && ` · ${places.slice(0, 3).join(', ')}${places.length > 3 ? ` and ${places.length - 3} more` : ''}`}
          {website && <> · <Link href={website.startsWith('http') ? website : `https://${website}`} target="_blank" rel="noreferrer">{website}</Link></>}
        </Typography>
        {(identifiers.length > 0 || spellings.length > 1) && (
          <Typography variant="caption" color="text.secondary">
            {identifiers.length > 0 && `Known by ${identifiers.join(', ')}. `}
            {spellings.length > 1 && `Named ${spellings.join(' / ')}.`}
          </Typography>
        )}
      </Box>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <ActivityChart months={activity} searchSets={sets} />
      </Paper>

      <Stack spacing={1}>
        <Typography variant="h6" component="h2">Notices ({notices.length})</Typography>
        <DataGrid
          rows={notices as Row[]}
          getRowId={row => row.rawNoticeId}
          columns={columns}
          autoHeight
          pageSizeOptions={[25, 50, 100]}
          initialState={{ pagination: { paginationModel: { pageSize: 25 } } }}
          disableRowSelectionOnClick
          onRowClick={({ row }) => navigate(`tenders/${row.tenderId}`)}
          sx={{ '& .MuiDataGrid-row': { cursor: 'pointer' } }}
        />
      </Stack>
    </Stack>
  )
}
