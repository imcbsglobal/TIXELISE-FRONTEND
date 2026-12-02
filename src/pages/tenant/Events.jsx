import { LayoutGrid, List, Pencil, Plus, Trash2 } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '@/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { StatusBadge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { EmptyRow, LoadingRow, PageHead, Pager, RefreshButton, SearchInput } from '@/components/ui/page'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EventTaxFields } from '@/components/EventTaxFields'
import { ProgramDurationField } from '@/components/ProgramDurationField'
import VenueInput from '@/components/VenueInput'
import { fetchAll, uniqueCodeFromName } from '@/lib/setup'
import { eventTaxSummary, validateEventTax } from '@/lib/tax'
import { formatProgramWindow, toApiTime, toTimeInput, validateProgramWindow } from '@/lib/time'
import { collectVenues } from '@/lib/venues'

const PAGE_SIZE = 20
const STATUSES = ['draft', 'active', 'completed', 'cancelled']

const EMPTY_FORM = {
  code: '',
  codeTouched: false,
  name: '',
  event_type: 'regular',
  description: '',
  venue: '',
  address: '',
  start_at: '',
  end_at: '',
  sales_start_at: '',
  sales_end_at: '',
  program_start_time: '',
  program_end_time: '',
  tax_mode: 'event',
  tax_rate: '',
  hsn_code: '',
  prices_include_tax: false,
}

const EVENT_TYPES = [
  { value: 'regular', label: 'Regular event' },
  { value: 'periodical', label: 'Periodical event' },
]

function eventTaxOptions(india, other) {
  const records = [
    ...(Array.isArray(india?.results) ? india.results : []).map((row) => ({
      ...row,
      scheme: 'india',
      schemeLabel: 'India GST',
      rate: row.gst,
    })),
    ...(Array.isArray(other?.results) ? other.results : []).map((row) => ({
      ...row,
      scheme: 'other',
      schemeLabel: 'Other tax',
      rate: row.tax,
    })),
  ]

  return records
    .filter(
      (row) =>
        String(row.status || '').toUpperCase() === 'ACTIVE' &&
        Number.isFinite(Number(row.rate)) &&
        Number(row.rate) >= 0 &&
        Number(row.rate) <= 100,
    )
    .map((row) => ({
      ...row,
      value: `${row.scheme}:${row.id}`,
      rate: String(Number(row.rate)),
    }))
}

function defaultEventTaxRecord(records) {
  const indiaRecord = records.find((row) => row.scheme === 'india')
  return indiaRecord || records[0] || null
}

function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function toIso(value) {
  return value ? `${value}:00` : ''
}

export default function Events() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ count: 0, results: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [searchParams] = useSearchParams()
  const viewParam = searchParams.get('view')
  const [viewMode, setViewMode] = useState(viewParam === 'grid' ? 'grid' : 'list')
  const [reloadToken, setReloadToken] = useState(0)
  const [venueOptions, setVenueOptions] = useState([])

  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [createProgramError, setCreateProgramError] = useState('')
  const [createTaxErrors, setCreateTaxErrors] = useState({})
  const [companyTax, setCompanyTax] = useState(null)
  const [eventTaxRecords, setEventTaxRecords] = useState([])
  const [eventTaxRecordsLoading, setEventTaxRecordsLoading] = useState(true)
  const [eventTaxRecordsError, setEventTaxRecordsError] = useState('')

  const [detail, setDetail] = useState(null)
  const [detailForm, setDetailForm] = useState(EMPTY_FORM)
  const [detailError, setDetailError] = useState('')
  const [detailProgramError, setDetailProgramError] = useState('')
  const [detailTaxErrors, setDetailTaxErrors] = useState({})
  const [savingDetail, setSavingDetail] = useState(false)

  useEffect(() => {
    document.title = 'Tixelise | Events'
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      api.get('/admin/tax-settings/').catch(() => null),
      api.get('/admin/tax-master/india/'),
      api.get('/admin/tax-master/other/'),
    ])
      .then(([company, india, other]) => {
        if (cancelled) return
        setCompanyTax(company)
        setEventTaxRecords(eventTaxOptions(india, other))
        setEventTaxRecordsError('')
      })
      .catch((err) => {
        if (cancelled) return
        setEventTaxRecords([])
        setEventTaxRecordsError(`Could not load tax master records: ${err.message}`)
      })
      .finally(() => !cancelled && setEventTaxRecordsLoading(false))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (
      eventTaxRecordsLoading ||
      !createOpen ||
      form.tax_mode !== 'event' ||
      form.tax_rate
    ) {
      return
    }
    const taxRecord = defaultEventTaxRecord(eventTaxRecords)
    if (taxRecord) setForm((current) => ({ ...current, tax_rate: taxRecord.rate }))
  }, [eventTaxRecordsLoading, eventTaxRecords, createOpen, form.tax_mode, form.tax_rate])

  // The sidebar's main Events link opens in grid view; the Entries > Event link
  // keeps the list default. Re-sync whenever that query changes.
  useEffect(() => {
    setViewMode(viewParam === 'grid' ? 'grid' : 'list')
  }, [viewParam])

  useEffect(() => {
    let cancelled = false
    fetchAll('/admin/events/')
      .then((list) => {
        if (!cancelled) setVenueOptions(collectVenues(list))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [reloadToken])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    const qs = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) })
    if (statusFilter !== 'all') qs.set('status', statusFilter)
    api
      .get(`/admin/events/?${qs}`)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [page, statusFilter, reloadToken])

  const totalPages = Math.max(1, Math.ceil(data.count / PAGE_SIZE))
  const rows = data.results.filter((e) =>
    `${e.code} ${e.name} ${e.venue || ''}`.toLowerCase().includes(search.trim().toLowerCase()),
  )

  function reload() {
    setReloadToken((token) => token + 1)
  }

  function handleFormName(value) {
    const existingCodes = data.results.map((ev) => ev.code)
    setForm((current) => {
      const derived = uniqueCodeFromName(value, existingCodes)
      return {
        ...current,
        name: value,
        ...(current.codeTouched || !derived ? {} : { code: derived }),
      }
    })
  }

  function handleFormCode(value) {
    setForm((current) => ({
      ...current,
      code: value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
      codeTouched: true,
    }))
  }

  function openCreateEvent() {
    const taxRecord = defaultEventTaxRecord(eventTaxRecords)
    setForm({
      ...EMPTY_FORM,
      ...(taxRecord ? { tax_rate: taxRecord.rate } : {}),
    })
    setCreateProgramError('')
    setCreateTaxErrors({})
    setCreateOpen(true)
  }

  async function transition(ev, target) {
    if (!window.confirm(`Mark event ${ev.code} as ${target}?`)) return
    setBusyId(ev.id)
    setActionError('')
    setNotice('')
    try {
      await api.post(`/admin/events/${ev.id}/${target}/`)
      reload()
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleting(true)
    setActionError('')
    setNotice('')
    try {
      await api.delete(`/admin/events/${pendingDelete.id}/`)
      setNotice(`${pendingDelete.code} was permanently deleted from the database.`)
      setPendingDelete(null)
      if (rows.length === 1 && page > 1) {
        setPage((current) => current - 1)
      } else {
        reload()
      }
    } catch (err) {
      setActionError(err.message)
    } finally {
      setDeleting(false)
    }
  }

  async function handleCreate(event) {
    event.preventDefault()
    setCreateError('')
    const programError = validateProgramWindow(form.program_start_time, form.program_end_time)
    setCreateProgramError(programError)
    const taxErrors = validateEventTax(form)
    setCreateTaxErrors(taxErrors)
    if (programError || Object.keys(taxErrors).length) return
    setCreating(true)
    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        event_type: form.event_type,
        // New events go live straight away, so no separate Activate step.
        status: 'active',
        description: form.description.trim(),
        venue: form.venue.trim(),
        address: form.address.trim(),
        program_start_time: toApiTime(form.program_start_time),
        program_end_time: toApiTime(form.program_end_time),
        tax_mode: form.tax_mode,
        tax_rate: form.tax_rate === '' ? null : form.tax_rate,
        hsn_code: form.hsn_code.trim(),
        prices_include_tax: form.prices_include_tax,
      }
      if (form.event_type === 'periodical') {
        payload.start_at = toIso(form.start_at)
        payload.end_at = toIso(form.end_at)
        if (form.sales_start_at) payload.sales_start_at = toIso(form.sales_start_at)
        if (form.sales_end_at) payload.sales_end_at = toIso(form.sales_end_at)
      }
      await api.post('/admin/events/', payload)
      setForm(EMPTY_FORM)
      setCreateProgramError('')
      setCreateTaxErrors({})
      setCreateOpen(false)
      setPage(1)
      reload()
    } catch (err) {
      setCreateError(err.message)
    } finally {
      setCreating(false)
    }
  }

  function openDetail(ev) {
    setActionError('')
    setDetailError('')
    setDetailProgramError('')
    setDetailTaxErrors({})
    setDetail(ev)
    setDetailForm({
      code: ev.code,
      name: ev.name,
      event_type: ev.event_type || 'periodical',
      description: ev.description || '',
      venue: ev.venue || '',
      address: ev.address || '',
      start_at: toLocalInput(ev.start_at),
      end_at: toLocalInput(ev.end_at),
      sales_start_at: toLocalInput(ev.sales_start_at),
      sales_end_at: toLocalInput(ev.sales_end_at),
      program_start_time: toTimeInput(ev.program_start_time),
      program_end_time: toTimeInput(ev.program_end_time),
      tax_mode: ev.tax_mode || 'inherit',
      tax_rate:
        ev.tax_rate === null || ev.tax_rate === undefined || ev.tax_rate === ''
          ? ''
          : String(Number(ev.tax_rate)),
      hsn_code: ev.hsn_code || '',
      prices_include_tax: Boolean(ev.prices_include_tax),
    })
  }

  async function handleSaveDetail(event) {
    event.preventDefault()
    setDetailError('')
    const programError = validateProgramWindow(
      detailForm.program_start_time,
      detailForm.program_end_time,
    )
    setDetailProgramError(programError)
    const taxErrors = validateEventTax(detailForm)
    setDetailTaxErrors(taxErrors)
    if (programError || Object.keys(taxErrors).length) return
    setSavingDetail(true)
    try {
      const payload = {
        code: detailForm.code.trim().toUpperCase(),
        name: detailForm.name.trim(),
        event_type: detailForm.event_type,
        description: detailForm.description.trim(),
        venue: detailForm.venue.trim(),
        address: detailForm.address.trim(),
        program_start_time: toApiTime(detailForm.program_start_time),
        program_end_time: toApiTime(detailForm.program_end_time),
        tax_mode: detailForm.tax_mode,
        tax_rate: detailForm.tax_rate === '' ? null : detailForm.tax_rate,
        hsn_code: detailForm.hsn_code.trim(),
        prices_include_tax: detailForm.prices_include_tax,
      }
      if (detailForm.event_type === 'periodical') {
        payload.start_at = toIso(detailForm.start_at)
        payload.end_at = toIso(detailForm.end_at)
        payload.sales_start_at = detailForm.sales_start_at ? toIso(detailForm.sales_start_at) : null
        payload.sales_end_at = detailForm.sales_end_at ? toIso(detailForm.sales_end_at) : null
      }
      await api.patch(`/admin/events/${detail.id}/`, payload)
      reload()
      setDetail(null)
    } catch (err) {
      setDetailError(err.message)
    } finally {
      setSavingDetail(false)
    }
  }

  function actionButtons(ev) {
    const busy = busyId === ev.id
    return (
      <div className="flex flex-wrap items-center gap-2">
        {ev.status === 'draft' && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => transition(ev, 'active')}>
            Activate
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => openDetail(ev)}>
          <Pencil className="h-3.5 w-3.5" /> Edit
        </Button>
        <Button
          variant="destructive"
          size="sm"
          disabled={busy || deleting}
          onClick={() => {
            setActionError('')
            setPendingDelete(ev)
          }}
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </Button>
      </div>
    )
  }

  return (
    <>
      <PageHead
        eyebrow="EVENT MANAGEMENT"
        title="Events"
        subtitle="Create events, set their schedule and move them through their lifecycle."
      >
        <RefreshButton loading={loading} onClick={reload} />
        {viewParam !== 'grid' ? (
          <Button
            onClick={openCreateEvent}
          >
            <Plus className="h-4 w-4" /> New event
          </Button>
        ) : null}
      </PageHead>

      {actionError && <Alert variant="error" className="mb-5">{actionError}</Alert>}
      {error && !actionError && <Alert variant="error" className="mb-5">{error}</Alert>}
      {notice && <Alert variant="success" className="mb-5">{notice}</Alert>}

      <Card>
        <CardContent className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <SearchInput value={search} onChange={setSearch} placeholder="Search by code, name or venue…" />
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-md border border-border bg-background p-1" aria-label="Event view">
                <Button
                  type="button"
                  variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={viewMode === 'list'}
                  title="List view"
                  onClick={() => setViewMode('list')}
                >
                  <List className="h-4 w-4" /> List
                </Button>
                <Button
                  type="button"
                  variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={viewMode === 'grid'}
                  title="Grid view"
                  onClick={() => setViewMode('grid')}
                >
                  <LayoutGrid className="h-4 w-4" /> Grid
                </Button>
              </div>
              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  setStatusFilter(v)
                  setPage(1)
                }}
              >
                <SelectTrigger className="w-[150px]">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {viewMode === 'list' ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Venue</TableHead>
                  <TableHead>Program</TableHead>
                  <TableHead>Tax</TableHead>
                  <TableHead>Starts</TableHead>
                  <TableHead>Ends</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <LoadingRow colSpan={9} />
                ) : rows.length === 0 ? (
                  <EmptyRow colSpan={9} message="No events found." />
                ) : (
                  rows.map((ev) => (
                    <TableRow key={ev.id}>
                      <TableCell className="font-mono text-[13.5px]">{ev.code}</TableCell>
                      <TableCell className="font-medium">{ev.name}</TableCell>
                      <TableCell className="text-muted-foreground">{ev.venue || '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatProgramWindow(ev.program_start_time, ev.program_end_time)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {eventTaxSummary(ev)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{new Date(ev.start_at).toLocaleString()}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {ev.end_at ? new Date(ev.end_at).toLocaleString() : 'No end'}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={ev.status} />
                      </TableCell>
                      <TableCell>{actionButtons(ev)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          ) : loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading events…</p>
          ) : rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No events found.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((ev) => (
                <article key={ev.id} className="flex min-w-0 flex-col rounded-lg border border-border bg-background p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-muted-foreground">{ev.code}</p>
                      <h3 className="mt-1 truncate font-display text-base font-extrabold">{ev.name}</h3>
                    </div>
                    <StatusBadge status={ev.status} />
                  </div>
                  <dl className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="shrink-0 text-muted-foreground">Venue</dt>
                      <dd className="truncate text-right font-medium">{ev.venue || '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="shrink-0 text-muted-foreground">Program</dt>
                      <dd className="text-right font-medium">
                        {formatProgramWindow(ev.program_start_time, ev.program_end_time)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="shrink-0 text-muted-foreground">Tax</dt>
                      <dd className="truncate text-right font-medium">{eventTaxSummary(ev)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="shrink-0 text-muted-foreground">Starts</dt>
                      <dd className="text-right font-medium">{new Date(ev.start_at).toLocaleString()}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="shrink-0 text-muted-foreground">Ends</dt>
                      <dd className="text-right font-medium">
                        {ev.end_at ? new Date(ev.end_at).toLocaleString() : 'No end'}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-4 border-t border-border pt-3">{actionButtons(ev)}</div>
                </article>
              ))}
            </div>
          )}

          <Pager page={page} totalPages={totalPages} onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} />
        </CardContent>
      </Card>

      <Dialog
        open={createOpen}
        onOpenChange={(v) => {
          if (!v) {
            setCreateOpen(false)
            setCreateError('')
            setCreateProgramError('')
            setCreateTaxErrors({})
          }
        }}
      >
        <DialogContent className="creation-dialog-content event-create-dialog">
          <DialogHeader>
            <DialogTitle>New event</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
            {createError && (
              <div className="xl:col-span-2">
                <Alert variant="error">{createError}</Alert>
              </div>
            )}

            <div className="min-w-0 space-y-4 xl:pr-2">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Event name">
                  <Input
                    value={form.name}
                    onChange={(e) => handleFormName(e.target.value)}
                    placeholder="Music Fest 2026"
                    required
                  />
                </Field>
                <Field label="Event code" hint="Generated from the name — edit if you prefer another.">
                  <Input
                    value={form.code}
                    onChange={(e) => handleFormCode(e.target.value)}
                    placeholder="MUSICFEST2026"
                    required
                  />
                </Field>
              </div>

              <Field label="Description" hint="Optional">
                <Textarea
                  rows="2"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Short description of the event…"
                />
              </Field>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Venue" hint="Optional — existing event sections appear as suggestions.">
                  <VenueInput
                    value={form.venue}
                    onChange={(value) => setForm({ ...form, venue: value })}
                    venues={venueOptions}
                    placeholder="Central Auditorium"
                  />
                </Field>
                <Field label="Address" hint="Optional">
                  <Input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="123 Main Street"
                  />
                </Field>
              </div>

              <p className="border-t border-border pt-3 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                Schedule
              </p>

              <Field label="Event type">
                <Select value={form.event_type} onValueChange={(v) => setForm({ ...form, event_type: v })}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EVENT_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              {form.event_type === 'periodical' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Starts at">
                    <Input type="datetime-local" value={form.start_at} onChange={(e) => setForm({ ...form, start_at: e.target.value })} required />
                  </Field>
                  <Field label="Ends at">
                    <Input type="datetime-local" value={form.end_at} onChange={(e) => setForm({ ...form, end_at: e.target.value })} required />
                  </Field>
                  <Field label="Sales open">
                    <Input type="datetime-local" value={form.sales_start_at} onChange={(e) => setForm({ ...form, sales_start_at: e.target.value })} />
                  </Field>
                  <Field label="Sales close">
                    <Input type="datetime-local" value={form.sales_end_at} onChange={(e) => setForm({ ...form, sales_end_at: e.target.value })} />
                  </Field>
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-4 xl:border-l xl:border-border xl:pl-5">
              <ProgramDurationField
                start={form.program_start_time}
                end={form.program_end_time}
                error={createProgramError}
                showDescription={false}
                collapsible
                onChange={(start, end) => {
                  setForm((current) => ({
                    ...current,
                    program_start_time: start,
                    program_end_time: end,
                  }))
                  setCreateProgramError('')
                }}
              />

              <EventTaxFields
                taxMode={form.tax_mode}
                taxRate={form.tax_rate}
                hsnCode={form.hsn_code}
                pricesIncludeTax={form.prices_include_tax}
                companySetting={companyTax}
                allowCompanyTax={false}
                showDescription={false}
                taxRecords={eventTaxRecords}
                taxRecordsLoading={eventTaxRecordsLoading}
                taxRecordsError={eventTaxRecordsError}
                errors={createTaxErrors}
                onChange={(patch) => {
                  setForm({ ...form, ...patch })
                  setCreateTaxErrors((current) => {
                    if ('tax_mode' in patch) return {}
                    const next = { ...current }
                    if ('tax_rate' in patch) delete next.tax_rate
                    if ('hsn_code' in patch) delete next.hsn_code
                    return next
                  })
                }}
              />
            </div>

            <DialogFooter className="xl:col-span-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? 'Creating…' : 'Create event'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!detail}
        onOpenChange={(v) => {
          if (!v) {
            setDetail(null)
            setDetailTaxErrors({})
            setDetailProgramError('')
          }
        }}
      >
        <DialogContent className="creation-dialog-content event-create-dialog">
          <DialogHeader>
            <DialogTitle className="text-lg">Event {detail?.code}</DialogTitle>
          </DialogHeader>
          {detail && (
            <form onSubmit={handleSaveDetail} className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
              {detailError && (
                <div className="xl:col-span-2">
                  <Alert variant="error">{detailError}</Alert>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3.5 text-sm text-muted-foreground xl:col-span-2">
                <StatusBadge status={detail.status} />
                <span>ID {detail.id}</span>
                <span>Created {new Date(detail.created_at).toLocaleString()}</span>
              </div>

              <div className="min-w-0 space-y-4 xl:pr-2">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Event name">
                    <Input
                      value={detailForm.name}
                      onChange={(e) => setDetailForm({ ...detailForm, name: e.target.value })}
                      placeholder="Music Fest 2026"
                      required
                    />
                  </Field>
                  <Field label="Event code">
                    <Input
                      value={detailForm.code}
                      onChange={(e) => setDetailForm({ ...detailForm, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                      placeholder="MUSICFEST2026"
                      required
                    />
                  </Field>
                </div>

                <Field label="Description">
                  <Textarea
                    rows="2"
                    value={detailForm.description}
                    onChange={(e) => setDetailForm({ ...detailForm, description: e.target.value })}
                    placeholder="Short description of the event…"
                  />
                </Field>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Venue">
                    <VenueInput
                      value={detailForm.venue}
                      onChange={(value) => setDetailForm({ ...detailForm, venue: value })}
                      venues={venueOptions}
                      placeholder="Central Auditorium"
                    />
                  </Field>
                  <Field label="Address">
                    <Input
                      value={detailForm.address}
                      onChange={(e) => setDetailForm({ ...detailForm, address: e.target.value })}
                      placeholder="123 Main Street"
                    />
                  </Field>
                </div>

                <p className="border-t border-border pt-3 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                  Schedule
                </p>

                <Field label="Event type">
                  <Select
                    value={detailForm.event_type}
                    onValueChange={(v) => setDetailForm({ ...detailForm, event_type: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EVENT_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                {detailForm.event_type !== 'regular' && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Starts at">
                      <Input type="datetime-local" value={detailForm.start_at} onChange={(e) => setDetailForm({ ...detailForm, start_at: e.target.value })} required />
                    </Field>
                    <Field label="Ends at">
                      <Input type="datetime-local" value={detailForm.end_at} onChange={(e) => setDetailForm({ ...detailForm, end_at: e.target.value })} required />
                    </Field>
                    <Field label="Sales open">
                      <Input type="datetime-local" value={detailForm.sales_start_at} onChange={(e) => setDetailForm({ ...detailForm, sales_start_at: e.target.value })} />
                    </Field>
                    <Field label="Sales close">
                      <Input type="datetime-local" value={detailForm.sales_end_at} onChange={(e) => setDetailForm({ ...detailForm, sales_end_at: e.target.value })} />
                    </Field>
                  </div>
                )}
              </div>

              <div className="min-w-0 space-y-4 xl:border-l xl:border-border xl:pl-5">
                <ProgramDurationField
                  start={detailForm.program_start_time}
                  end={detailForm.program_end_time}
                  error={detailProgramError}
                  showDescription={false}
                  onChange={(start, end) => {
                    setDetailForm((current) => ({
                      ...current,
                      program_start_time: start,
                      program_end_time: end,
                    }))
                    setDetailProgramError('')
                  }}
                />

                <EventTaxFields
                  taxMode={detailForm.tax_mode}
                  taxRate={detailForm.tax_rate}
                  hsnCode={detailForm.hsn_code}
                  pricesIncludeTax={detailForm.prices_include_tax}
                  companySetting={companyTax}
                  showDescription={false}
                  taxRecords={eventTaxRecords}
                  taxRecordsLoading={eventTaxRecordsLoading}
                  taxRecordsError={eventTaxRecordsError}
                  errors={detailTaxErrors}
                  onChange={(patch) => {
                    setDetailForm({ ...detailForm, ...patch })
                    setDetailTaxErrors((current) => {
                      if ('tax_mode' in patch) return {}
                      const next = { ...current }
                      if ('tax_rate' in patch) delete next.tax_rate
                      if ('hsn_code' in patch) delete next.hsn_code
                      return next
                    })
                  }}
                />
              </div>

              <DialogFooter className="xl:col-span-2">
                <Button type="button" variant="outline" onClick={() => setDetail(null)}>
                  Close
                </Button>
                <Button type="submit" disabled={savingDetail}>
                  {savingDetail ? 'Saving…' : 'Save changes'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!pendingDelete}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setPendingDelete(null)
            setActionError('')
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Permanently delete {pendingDelete?.code}?</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {actionError && <Alert variant="error">{actionError}</Alert>}
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{pendingDelete?.name}</span> and its unused
              prices and staff assignments will be permanently removed from the database. This cannot be restored.
            </p>
            <p className="text-sm text-muted-foreground">
              Events with sales or issued tickets cannot be deleted, to retain their history.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingDelete(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={confirmDelete} disabled={deleting}>
              <Trash2 className="h-4 w-4" /> {deleting ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
