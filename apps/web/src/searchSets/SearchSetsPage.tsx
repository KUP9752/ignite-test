import {
  Alert,
  Box,
  Button,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useState } from 'react'
import { type Issue, useLoadSearchSet, useSaveSearchSet, useSearchSets } from './queries'

const template = {
  name: '',
  description: '',
  signals: { terms: [{ match: '', weight: 1 }], cpv: [], minScore: 1 },
  judge: { instructions: '', questions: [{ id: '', question: '' }], match: { allOf: [] } },
}

const pretty = (value: unknown) => JSON.stringify(value, null, 2)

type Draft = { isNew: boolean; key: string; text: string }

const newDraft = (): Draft => ({ isNew: true, key: '', text: pretty(template) })

const readJson = (text: string): { ok: true; value: unknown } | { ok: false; issue: Issue } => {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (error) {
    return { ok: false, issue: { path: '', message: `Not valid JSON: ${(error as Error).message}` } }
  }
}

export function SearchSetsPage() {
  const searchSets = useSearchSets()
  const loadSearchSet = useLoadSearchSet()
  const save = useSaveSearchSet()

  const [draft, setDraft] = useState<Draft>(newDraft)
  const [issues, setIssues] = useState<Issue[]>([])
  const [savedKey, setSavedKey] = useState<string>()

  const reset = (next: Draft) => {
    setDraft(next)
    setIssues([])
    setSavedKey(undefined)
    save.reset()
  }

  const open = async (key: string) => {
    try {
      const searchSet = await loadSearchSet(key)
      reset({ isNew: false, key: searchSet.key, text: pretty(searchSet.definition) })
    } catch (error) {
      setIssues([{ path: '', message: (error as Error).message }])
    }
  }

  const format = () => {
    const json = readJson(draft.text)
    if (json.ok) setDraft({ ...draft, text: pretty(json.value) })
    setIssues(json.ok ? [] : [json.issue])
  }

  const submit = async () => {
    setSavedKey(undefined)
    const json = readJson(draft.text)
    if (!json.ok) return setIssues([json.issue])

    const result = await save.mutateAsync({ isNew: draft.isNew, key: draft.key.trim(), definition: json.value })
    if (!result.ok) return setIssues(result.issues)

    setDraft({ isNew: false, key: result.key, text: pretty(result.definition) })
    setIssues([])
    setSavedKey(result.key)
  }

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '280px 1fr' }, gap: 3, alignItems: 'start' }}>
      <Paper variant="outlined">
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2, pt: 1.5 }}>
          <Typography variant="subtitle1" component="h2">
            Search sets
          </Typography>
          <Button size="small" onClick={() => reset(newDraft())}>
            New
          </Button>
        </Stack>
        {searchSets.isError && <Alert severity="error" sx={{ m: 2 }}>{searchSets.error.message}</Alert>}
        <List dense>
          {searchSets.data?.map(searchSet => (
            <ListItemButton
              key={searchSet.key}
              selected={!draft.isNew && draft.key === searchSet.key}
              onClick={() => open(searchSet.key)}
            >
              <ListItemText primary={searchSet.name} secondary={searchSet.key} />
            </ListItemButton>
          ))}
        </List>
      </Paper>

      <Stack spacing={2}>
        <Box>
          <Typography variant="h5" component="h1">
            {draft.isNew ? 'New search set' : draft.key}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Write the definition as JSON. Saving checks it and lists every problem at once.
          </Typography>
        </Box>

        <TextField
          label="Key"
          value={draft.key}
          onChange={event => setDraft({ ...draft, key: event.target.value })}
          disabled={!draft.isNew}
          helperText="Lower-case letters and digits joined by hyphens, such as ki-und-daten. It cannot change later."
          size="small"
        />

        <TextField
          label="Definition"
          value={draft.text}
          onChange={event => setDraft({ ...draft, text: event.target.value })}
          multiline
          minRows={20}
          maxRows={40}
          slotProps={{
            htmlInput: { spellCheck: false },
            input: { sx: { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 13 } },
          }}
        />

        {issues.length > 0 && (
          <Alert severity="error">
            <Box component="ul" sx={{ m: 0, pl: 2 }}>
              {issues.map((issue, index) => (
                <li key={index}>
                  {issue.path && <code>{issue.path}</code>} {issue.message}
                </li>
              ))}
            </Box>
          </Alert>
        )}
        {save.isError && <Alert severity="error">{save.error.message}</Alert>}
        {savedKey && <Alert severity="success">Saved {savedKey}.</Alert>}

        <Stack direction="row" spacing={1}>
          <Button variant="contained" onClick={submit} loading={save.isPending}>
            {draft.isNew ? 'Create' : 'Save'}
          </Button>
          <Button onClick={format}>Format JSON</Button>
        </Stack>
      </Stack>
    </Box>
  )
}
