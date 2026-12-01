import { Eye } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { api } from '@/api'
import { Alert } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DateField, EmptyRow, LoadingRow, PageHead, Pager, RefreshButton, SearchInput } from '@/components/ui/page'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const PAGE_SIZE = 20
const SOURCES = ['pos', 'manual']

function money(value) {
  const amount = Number(value || 0)
  return Number.isFinite(amount) ? amount.toFixed(2) : '0.00'
}

export default function Batches() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ count: 0, results: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [range, setRange] = useState({ from: '', to: '' })
  const [reloadToken, setReloadToken] = useState(0)

  const [detail, setDetail] = useState(null)
  const [detailError, setDetailError] = useState('')
  const [loadingDetail, setLoadingDetail] = useState(false)

  useEffect(() => {
    document.title = 'Tixelise | Batches'
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    const qs = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) })
    if (sourceFilter !== 'all') qs.set('source', sourceFilter)
    if (range.from) qs.set('date_from', range.from)
    if (range.to) qs.set('date_to', range.to)
    if (search.trim()) qs.set('reference', search.trim())
    api
      .get(`/admin/batches/?${qs}`)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [page, sourceFilter, range.from, range.to, search, reloadToken])

  const totalPages = Math.max(1, Math.ceil(data.count / PAGE_SIZE))
  const detailTickets = (detail?.sales || []).flatMap((sale) =>
    (sale.tickets || []).map((ticket) => ({ ...ticket, sale_reference: sale.sale_reference })),
  )

  function reload() {
    setReloadToken((token) => token + 1)
  }

  function setRangeField(key, value) {
    setRange((current) => ({ ...current, [key]: value }))
    setPage(1)
  }

  async function openDetail(batch) {
    setDetailError('')
    setLoadingDetail(true)
    try {
      const full = await api.get(`/admin/batches/${batch.id}/`)
      setDetail(full)
    } catch (err) {
      setDetailError(err.message)
    } finally {
      setLoadingDetail(false)
    }
  }

  return (
    <>
      <PageHead eyebrow="REPORTS" title="Batches" subtitle="Read-only history of batch sales and tickets inside each batch.">
        <DateField label="From" value={range.from} onChange={(value) => setRangeField('from', value)} />
        <DateField label="To" value={range.to} onChange={(value) => setRangeField('to', value)} />
        {range.from || range.to ? (
          <Button variant="ghost" size="sm" onClick={() => { setRange({ from: '', to: '' }); setPage(1) }}>
            Clear
          </Button>
        ) : null}
        <RefreshButton loading={loading} onClick={reload} />
      </PageHead>

      {error ? <Alert variant="error" className="mb-5">{error}</Alert> : null}
      {detailError ? <Alert variant="error" className="mb-5">{detailError}</Alert> : null}

      <Card>
        <CardContent className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1) }} placeholder="Search by batch reference…" />
            <Select value={sourceFilter} onValueChange={(value) => { setSourceFilter(value); setPage(1) }}>
              <SelectTrigger className="w-[150px]"><SelectValue placeholder="All sources" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sources</SelectItem>
                {SOURCES.map((source) => <SelectItem key={source} value={source}>{source}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Batch</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Sales</TableHead>
                <TableHead>Tickets</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <LoadingRow colSpan={8} />
              ) : data.results.length === 0 ? (
                <EmptyRow colSpan={8} message="No batches found." />
              ) : (
                data.results.map((batch) => (
                  <TableRow key={batch.id}>
                    <TableCell className="font-mono text-[13.5px]">{batch.reference}</TableCell>
                    <TableCell>{batch.source}</TableCell>
                    <TableCell>{batch.actor_username || '—'}</TableCell>
                    <TableCell>{batch.sales_count}</TableCell>
                    <TableCell>{batch.ticket_count}</TableCell>
                    <TableCell className="font-semibold">{money(batch.total_payable)}</TableCell>
                    <TableCell className="text-muted-foreground">{new Date(batch.created_at).toLocaleString()}</TableCell>
                    <TableCell>
                      <Button variant="ghost" size="sm" onClick={() => openDetail(batch)} disabled={loadingDetail}>
                        <Eye className="h-3.5 w-3.5" /> Details
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          <Pager page={page} totalPages={totalPages} onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} />
        </CardContent>
      </Card>

      <Dialog open={!!detail} onOpenChange={(value) => !value && setDetail(null)}>
        <DialogContent className="w-[min(100%-2rem,980px)]">
          <DialogHeader>
            <DialogTitle>Batch {detail?.reference}</DialogTitle>
          </DialogHeader>
          {detail ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-3.5 text-sm text-muted-foreground">
                <StatusBadge status={detail.status} />
                <span>Source: {detail.source}</span>
                <span>By {detail.actor_username || '—'}</span>
                <span>{new Date(detail.created_at).toLocaleString()}</span>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-[14px] border border-border bg-muted/20 p-3"><p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Sales</p><p className="mt-1 text-lg font-bold">{detail.sales_count}</p></div>
                <div className="rounded-[14px] border border-border bg-muted/20 p-3"><p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Tickets</p><p className="mt-1 text-lg font-bold">{detail.ticket_count}</p></div>
                <div className="rounded-[14px] border border-border bg-muted/20 p-3"><p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Gross</p><p className="mt-1 text-lg font-bold">{money(detail.gross_total)}</p></div>
                <div className="rounded-[14px] border border-border bg-muted/20 p-3"><p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Total payable</p><p className="mt-1 text-lg font-bold">{money(detail.total_payable)}</p></div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Sales</p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Sale ref</TableHead>
                      <TableHead>Event</TableHead>
                      <TableHead>Staff</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(detail.sales || []).map((sale) => (
                      <TableRow key={sale.id}>
                        <TableCell className="font-mono text-[13.5px]">{sale.sale_reference}</TableCell>
                        <TableCell><span className="font-mono text-[13.5px]">{sale.event_code}</span> {sale.event_name}</TableCell>
                        <TableCell><span className="font-mono text-[13.5px]">{sale.staff_code}</span> {sale.staff_name}</TableCell>
                        <TableCell><StatusBadge status={sale.status} /></TableCell>
                        <TableCell className="font-semibold">{sale.currency} {sale.total_payable}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Tickets ({detailTickets.length})</p>
                {detailTickets.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No tickets in this batch.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Ticket code</TableHead>
                        <TableHead>Sale</TableHead>
                        <TableHead>Event</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Seq</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detailTickets.map((ticket) => (
                        <TableRow key={ticket.id}>
                          <TableCell className="font-mono text-[12.5px]">{ticket.ticket_code}</TableCell>
                          <TableCell className="font-mono text-[12.5px]">{ticket.sale_reference}</TableCell>
                          <TableCell className="font-mono text-[13.5px]">{ticket.event_code}</TableCell>
                          <TableCell>{ticket.category_name}</TableCell>
                          <TableCell>{ticket.sequence_number}</TableCell>
                          <TableCell><StatusBadge status={ticket.status} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setDetail(null)}>Close</Button>
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
