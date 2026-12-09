import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Divider,
  Link,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { useState } from 'react'
import { OutcomeChip, type Outcome } from '../OutcomeChip'
import { day, money, noticeTypeLabel, sourceLabel } from '../format'
import { useTender } from '../results/queries'
import { href } from '../router'

type Tender = NonNullable<ReturnType<typeof useTender>['data']>
type Notice = Tender['notices'][number]
type Evaluation = Tender['evaluations'][number]
type Evidence = Evaluation['evidence'][number]

const fieldLabels: Record<string, string> = {
  title: 'notice title',
  description: 'notice description',
  lotTitles: 'lot title',
  lotDescriptions: 'lot description',
  cpv: 'notice CPV code',
}

function EvidenceSource({ evidence, notices }: { evidence: Evidence; notices: Notice[] }) {
  if (evidence.documentPath) return <>Document <code>{evidence.documentPath}</code></>
  const notice = notices.find(entry => entry.rawNoticeId === evidence.rawNoticeId)
  return <>{fieldLabels[evidence.noticeField ?? ''] ?? 'notice'}{notice && `, ${sourceLabel(notice.source)} ${notice.externalId}`}</>
}

function Passage({ evidence, notices }: { evidence: Evidence; notices: Notice[] }) {
  const [open, setOpen] = useState(false)
  const long = evidence.passage.length > 400
  return (
    <Box sx={{ borderLeft: 3, borderColor: 'divider', pl: 1.5, py: 0.25 }}>
      <Typography
        variant="body2"
        onClick={() => long && setOpen(!open)}
        title={long && !open ? 'Show all' : undefined}
        sx={{
          whiteSpace: 'pre-line',
          cursor: long ? 'pointer' : undefined,
          ...(long && !open && { display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }),
        }}
      >
        {evidence.passage}
      </Typography>
      <Typography variant="caption" color="text.secondary"><EvidenceSource evidence={evidence} notices={notices} /></Typography>
    </Box>
  )
}

const ruleLabels = { allOf: 'needed', anyOf: 'one of these needed', noneOf: 'rules out' }

function EvaluationCard({ evaluation, notices }: { evaluation: Evaluation; notices: Notice[] }) {
  const signals = evaluation.evidence.filter(entry => entry.kind !== 'answer')
  const judged = evaluation.questions.some(question => question.answer)

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1, flexWrap: 'wrap' }}>
        <Typography variant="h6" component="h3">{evaluation.name}</Typography>
        <OutcomeChip outcome={evaluation.outcome as Outcome} />
        <Typography variant="body2" color="text.secondary">
          Signal score {evaluation.score} of {evaluation.minScore} needed
          {evaluation.model && ` · judged by ${evaluation.model} on ${evaluation.passagesRead} of ${evaluation.passagesTotal} passages`}
        </Typography>
      </Stack>
      {evaluation.judgeError && <Alert severity="warning" sx={{ mb: 1 }}>{evaluation.judgeError}</Alert>}

      {judged && (
        <Stack spacing={1.5} sx={{ mb: 2 }}>
          {evaluation.questions.map(question => {
            const cited = evaluation.evidence.filter(entry => entry.kind === 'answer' && entry.label === question.id)
            return (
              <Box key={question.id}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
                  <Chip
                    size="small"
                    label={question.answer?.answer ? 'Yes' : 'No'}
                    color={question.answer?.answer ? (question.rule === 'noneOf' ? 'warning' : 'success') : 'default'}
                    variant={question.answer?.answer ? 'filled' : 'outlined'}
                    sx={{ minWidth: 44 }}
                  />
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                      {question.question}
                      {question.rule && <Typography component="span" variant="caption" color="text.secondary"> ({ruleLabels[question.rule]})</Typography>}
                    </Typography>
                    {question.answer && <Typography variant="body2" color="text.secondary">{question.answer.reason}</Typography>}
                  </Box>
                </Stack>
                {cited.length > 0 && (
                  <Stack spacing={1} sx={{ mt: 1, ml: 7 }}>
                    {cited.map((entry, index) => <Passage key={index} evidence={entry} notices={notices} />)}
                  </Stack>
                )}
              </Box>
            )
          })}
        </Stack>
      )}

      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Signals found</Typography>
      {signals.length === 0 ? (
        <Typography variant="body2" color="text.secondary">None of the set's terms or CPV codes.</Typography>
      ) : (
        <Table size="small">
          <TableBody>
            {signals.map((entry, index) => (
              <TableRow key={index}>
                <TableCell sx={{ width: 170, verticalAlign: 'top' }}>
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>{entry.kind === 'cpv' ? `CPV ${entry.label}` : entry.label}</Typography>
                  <Typography variant="caption" color={entry.weight !== null && entry.weight < 0 ? 'error' : 'text.secondary'}>
                    weight {entry.weight !== null && entry.weight > 0 ? '+' : ''}{entry.weight}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="body2">{entry.passage}</Typography>
                  <Typography variant="caption" color="text.secondary"><EvidenceSource evidence={entry} notices={notices} /></Typography>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Paper>
  )
}

const tedUrl = (externalId: string) => `https://ted.europa.eu/en/notice/-/detail/${externalId}`

function Parties({ notice, role }: { notice: Notice; role: 'buyer' | 'winner' }) {
  const parties = notice.parties.filter(party => party.role === role)
  if (parties.length === 0) return null
  return (
    <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
      <Typography variant="caption" color="text.secondary" sx={{ width: 50 }}>{role === 'buyer' ? 'Buyer' : 'Winner'}</Typography>
      {parties.map(party => (
        <Chip key={party.organisationId} size="small" clickable component="a" href={href(`companies/${party.organisationId}`)} label={party.name} variant={party.kind === 'private' ? 'filled' : 'outlined'} />
      ))}
    </Stack>
  )
}

/** One tender: what each search set made of it and why, its notices from every source, and its documents. */
export function TenderPage({ id }: { id: string }) {
  const tender = useTender(id)
  if (tender.isPending) return <CircularProgress />
  if (tender.isError) return <Alert severity="error">{tender.error.message}</Alert>

  const { notices, evaluations, documents, pages } = tender.data
  const latest = notices[0]!
  const value = notices.map(notice => notice.notice.awardedValue ?? notice.notice.estimatedValue).find(Boolean)

  return (
    <Stack spacing={3}>
      <Box>
        <Link href={href('results')} variant="body2">← Results</Link>
        <Typography variant="h5" component="h1" sx={{ mt: 1 }}>{latest.notice.title ?? 'Untitled tender'}</Typography>
        <Typography variant="body2" color="text.secondary">
          {notices.length} {notices.length === 1 ? 'notice' : 'notices'}, latest {day(latest.publishedOn)}
          {latest.notice.contractNature && ` · ${latest.notice.contractNature}`}
          {latest.notice.regions.length > 0 && ` · ${latest.notice.regions.join(', ')}`}
          {latest.notice.cpv.length > 0 && ` · CPV ${latest.notice.cpv.slice(0, 4).join(', ')}`}
          {value && ` · ${money(value.amount, value.currency)}`}
        </Typography>
      </Box>

      <Stack spacing={2}>
        <Typography variant="h6" component="h2">Search sets</Typography>
        {evaluations.length === 0 && <Alert severity="info">Not evaluated yet: the worker evaluates new tenders within minutes.</Alert>}
        {evaluations.map(evaluation => <EvaluationCard key={evaluation.searchSetKey} evaluation={evaluation} notices={notices} />)}
      </Stack>

      <Stack spacing={1}>
        <Typography variant="h6" component="h2">Notices</Typography>
        {notices.map(notice => (
          <Paper key={notice.rawNoticeId} variant="outlined" sx={{ p: 1.5 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
              <Typography variant="body2" sx={{ fontWeight: 500 }}>{day(notice.publishedOn)}</Typography>
              <Typography variant="body2">{noticeTypeLabel(notice.notice.noticeType)}</Typography>
              <Typography variant="body2" color="text.secondary">
                {sourceLabel(notice.source)}{' '}
                {notice.source === 'ted' ? <Link href={tedUrl(notice.externalId)} target="_blank" rel="noreferrer">{notice.externalId}</Link> : notice.externalId}
              </Typography>
            </Stack>
            {notice.notice.description && (
              <Typography
                variant="body2"
                color="text.secondary"
                title={notice.notice.description}
                sx={{ my: 0.5, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
              >
                {notice.notice.description}
              </Typography>
            )}
            <Stack spacing={0.5} sx={{ mt: 0.5 }}>
              <Parties notice={notice} role="buyer" />
              <Parties notice={notice} role="winner" />
            </Stack>
          </Paper>
        ))}
      </Stack>

      <Stack spacing={1}>
        <Typography variant="h6" component="h2">Documents</Typography>
        {pages.length === 0 && <Typography variant="body2" color="text.secondary">No notice links to a documents page.</Typography>}
        {pages.map(page => (
          <Typography key={page.url} variant="body2">
            <Link href={page.url} target="_blank" rel="noreferrer">{page.url}</Link>{' '}
            <Typography component="span" variant="caption" color="text.secondary">({page.platform}, {page.status})</Typography>
          </Typography>
        ))}
        {documents.length > 0 && (
          <>
            <Divider />
            <Table size="small">
              <TableHead>
                <TableRow><TableCell>File</TableCell><TableCell align="right">Text</TableCell></TableRow>
              </TableHead>
              <TableBody>
                {documents.map(document => (
                  <TableRow key={document.documentFileId}>
                    <TableCell><code>{document.path}</code></TableCell>
                    <TableCell align="right">
                      {document.extractStatus === 'done' ? `${(document.characters ?? 0).toLocaleString('de-DE')} characters` : document.extractStatus ?? 'not stored'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </Stack>
    </Stack>
  )
}
