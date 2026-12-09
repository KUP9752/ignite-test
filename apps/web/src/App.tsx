import { AppBar, Box, Container, Toolbar, Typography } from '@mui/material'
import { SearchSetsPage } from './searchSets/SearchSetsPage'

export default function App() {
  return (
    <>
      <AppBar position="static" elevation={0}>
        <Toolbar>
          <Typography variant="h6" component="div">
            Ignite
          </Typography>
        </Toolbar>
      </AppBar>
      <Container maxWidth="lg">
        <Box sx={{ py: 3 }}>
          <SearchSetsPage />
        </Box>
      </Container>
    </>
  )
}
