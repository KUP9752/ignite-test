import { AppBar, Box, Container, Tab, Tabs, Toolbar, Typography } from '@mui/material'
import { CompaniesPage } from './companies/CompaniesPage'
import { CompanyPage } from './companies/CompanyPage'
import { ProspectsPage } from './companies/ProspectsPage'
import { ResultsPage } from './results/ResultsPage'
import { href, useRoute } from './router'
import { SearchSetsPage } from './searchSets/SearchSetsPage'
import { TenderPage } from './tenders/TenderPage'

const sections = [
  { path: 'results', label: 'Results' },
  { path: 'companies', label: 'Companies' },
  { path: 'prospects', label: 'Prospects' },
  { path: 'search-sets', label: 'Search sets' },
]

function Page({ path }: { path: string[] }) {
  const [section, id] = path
  if (section === 'tenders' && id) return <TenderPage id={id} />
  if (section === 'companies' && id) return <CompanyPage id={id} />
  if (section === 'companies') return <CompaniesPage />
  if (section === 'prospects') return <ProspectsPage />
  if (section === 'search-sets') return <SearchSetsPage />
  return <ResultsPage />
}

export default function App() {
  const { path } = useRoute()
  // a tender belongs under results; a company under companies
  const section = path[0] === 'tenders' ? 'results' : sections.some(entry => entry.path === path[0]) ? path[0] : 'results'

  return (
    <>
      <AppBar position="static" elevation={0}>
        <Toolbar sx={{ gap: 4 }}>
          <Typography variant="h6" component="div">
            Ignite
          </Typography>
          <Tabs value={section} textColor="inherit" indicatorColor="secondary">
            {sections.map(entry => (
              <Tab key={entry.path} value={entry.path} label={entry.label} component="a" href={href(entry.path)} />
            ))}
          </Tabs>
        </Toolbar>
      </AppBar>
      <Container maxWidth="xl">
        <Box sx={{ py: 3 }}>
          <Page path={path} />
        </Box>
      </Container>
    </>
  )
}
