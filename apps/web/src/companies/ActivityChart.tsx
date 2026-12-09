import { Box, Stack, Typography, useTheme } from '@mui/material'
import { BarChart } from '@mui/x-charts/BarChart'

type Month = { month: string; asBuyer: number; asWinner: number; matches: Record<string, number> }

// the reference categorical palette, light and dark steps; roles take slots 1-2 and search sets the rest,
// so a colour names one thing on the whole page
const palette = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
}

const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00`).toLocaleDateString('de-DE', { month: 'short', year: '2-digit' })

/**
 * A company's activity per month, as two charts on one time axis: its notices by role, and the
 * tenders among them each search set matched. Two charts rather than one, as they count different things.
 */
export function ActivityChart({ months, searchSets }: { months: Month[]; searchSets: { key: string; name: string }[] }) {
  const theme = useTheme()
  const colors = palette[theme.palette.mode]
  const xAxis = [{ scaleType: 'band' as const, data: months.map(entry => entry.month), valueFormatter: monthLabel }]
  const yAxis = [{ tickMinStep: 1, width: 36 }]
  // the sets get slots 3 to 8; more than six would need folding into Other
  const sets = searchSets.slice(0, 6)
  const anyMatch = months.some(entry => Object.values(entry.matches).some(count => count > 0))

  return (
    <Stack spacing={1}>
      <Box>
        <Typography variant="subtitle2">Notices per month</Typography>
        <BarChart
          height={200}
          xAxis={xAxis}
          yAxis={yAxis}
          borderRadius={4}
          series={[
            { data: months.map(entry => entry.asBuyer), label: 'As buyer', stack: 'role', color: colors[0] },
            { data: months.map(entry => entry.asWinner), label: 'As winner', stack: 'role', color: colors[1] },
          ]}
          margin={{ left: 0, right: 8 }}
        />
      </Box>
      <Box>
        <Typography variant="subtitle2">Matched tenders per month</Typography>
        {anyMatch ? (
          <BarChart
            height={180}
            xAxis={xAxis}
            yAxis={yAxis}
            borderRadius={4}
            series={sets.map((set, index) => ({
              data: months.map(entry => entry.matches[set.key] ?? 0),
              label: set.name,
              color: colors[index + 2],
            }))}
            margin={{ left: 0, right: 8 }}
          />
        ) : (
          <Typography variant="body2" color="text.secondary">No tender of this company has matched a search set yet.</Typography>
        )}
      </Box>
    </Stack>
  )
}
