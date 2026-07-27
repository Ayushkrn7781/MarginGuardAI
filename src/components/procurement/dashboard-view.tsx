'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  FileText,
  AlertTriangle,
  DollarSign,
  ShieldCheck,
  TrendingDown,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Search,
  Database,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAppStore } from '@/stores/app-store'
import { toast } from 'sonner'

interface KPIs {
  totalInvoices: number
  totalInvoiceAmount: number
  currency: string
  totalVendors: number
  totalFraudAlerts: number
  totalLeakedMoney: number
  totalApprovedAmount: number
  totalDisputedAmount: number
}

interface InvoiceRow {
  id: string; filename: string; vendorName: string; documentNumber: string | null
  documentDate: string | null; totalAmount: number; currency: string
  riskScore: number | null; status: string
}

interface DisputeRow extends InvoiceRow {
  fraudAlerts: Array<{ alertType: string; severity: string; description: string }>
  matchDiscrepancy: number | null
  leakedAmount: number
  leakReason: string
}

interface DashboardData {
  kpis: KPIs
  tabs: {
    invoiceTotal: InvoiceRow[]
    approved: InvoiceRow[]
    disputed: DisputeRow[]
  }
  activity: Array<{ action: string; time: string; type: string }>
}

function fmt(n: number, currency: string) {
  if (n >= 1000000) return `${currency} ${(n / 1000000).toFixed(2)}M`
  if (n >= 1000) return `${currency} ${(n / 1000).toFixed(1)}K`
  return `${currency} ${n.toLocaleString()}`
}

function RiskBadge({ score }: { score: number | null }) {
  if (score === null) return <Badge variant="outline" className="text-[10px]">N/A</Badge>
  if (score >= 60) return <Badge className="bg-red-100 text-red-700 text-[10px] border-0">{score}/100</Badge>
  if (score >= 30) return <Badge className="bg-amber-100 text-amber-700 text-[10px] border-0">{score}/100</Badge>
  return <Badge className="bg-emerald-100 text-emerald-700 text-[10px] border-0">{score}/100</Badge>
}

export function DashboardView() {
  const { setActiveTab, setDocumentCount, setFraudAlertCount } = useAppStore()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [initialized, setInitialized] = useState(false)
  const [search, setSearch] = useState('')

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard')
      const d = await res.json()
      if (d.success) {
        setData(d)
        setDocumentCount(d.kpis.totalInvoices)
        setFraudAlertCount(d.kpis.totalFraudAlerts)
      }
    } catch { /* silent */ }
    setLoading(false)
  }, [setDocumentCount, setFraudAlertCount])

  const loadSampleData = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/seed', { method: 'POST' })
      const d = await res.json()
      if (d.success) {
        toast.success(`Loaded ${d.documents} sample documents!`)
        fetchDashboard()
      }
    } catch {
      toast.error('Failed to load sample data')
    }
    setLoading(false)
  }

  if (!initialized) {
    setInitialized(true)
    fetchDashboard()
  }

  const hasData = data && data.kpis.totalInvoices > 0
  const kpi = data?.kpis
  const cur = kpi?.currency || 'USD'

  const filterRows = (rows: InvoiceRow[]) => {
    if (!search.trim()) return rows
    const q = search.toLowerCase()
    return rows.filter((r) =>
      r.filename.toLowerCase().includes(q) ||
      r.vendorName.toLowerCase().includes(q) ||
      (r.documentNumber || '').toLowerCase().includes(q)
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground mt-1">Construction procurement overview and invoice analysis</p>
      </div>

      {!hasData && !loading && (
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="flex flex-col items-center justify-center py-10">
            <Database className="w-10 h-10 text-primary mb-3" />
            <p className="font-medium">No Invoices Yet</p>
            <p className="text-sm text-muted-foreground mt-1 text-center max-w-md">
              Upload procurement documents to get started with invoice tracking and analysis.
            </p>
            <Button className="mt-4" onClick={loadSampleData}>
              Load Sample Data
            </Button>
          </CardContent>
        </Card>
      )}

      {loading && !hasData ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <p>Loading dashboard...</p>
        </div>
      ) : hasData && kpi ? (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <p className="text-sm text-muted-foreground">Total Invoices</p>
                    <p className="text-2xl font-bold">{kpi.totalInvoices}</p>
                    <p className="text-xs text-muted-foreground">{kpi.totalVendors} vendors</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-blue-50">
                    <FileText className="w-5 h-5 text-blue-600" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <p className="text-sm text-muted-foreground">Invoice Total</p>
                    <p className="text-2xl font-bold">{fmt(kpi.totalInvoiceAmount, cur)}</p>
                    <p className="text-xs text-muted-foreground">across all invoices</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50">
                    <DollarSign className="w-5 h-5 text-emerald-600" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <p className="text-sm text-muted-foreground">Fraud Leak</p>
                    <p className="text-2xl font-bold text-red-600">{fmt(kpi.totalLeakedMoney, cur)}</p>
                    <p className="text-xs text-muted-foreground">{kpi.totalFraudAlerts} alert{kpi.totalFraudAlerts !== 1 ? 's' : ''} detected</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-red-50">
                    <TrendingDown className="w-5 h-5 text-red-600" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <p className="text-sm text-muted-foreground">Approved</p>
                    <p className="text-2xl font-bold text-emerald-600">{fmt(kpi.totalApprovedAmount, cur)}</p>
                    <p className="text-xs text-muted-foreground">low-risk invoices</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* 3-Tab Section */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold">Invoice Analysis</CardTitle>
                <div className="relative w-64">
                  <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search invoice, vendor, ID..."
                    className="pl-8 h-8 text-xs"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="invoice-total">
                <TabsList className="mb-4">
                  <TabsTrigger value="invoice-total" className="text-xs gap-1.5">
                    <FileText className="w-3.5 h-3.5" /> Invoice Total
                    <Badge variant="outline" className="text-[9px] ml-1">{data.tabs.invoiceTotal.length}</Badge>
                  </TabsTrigger>
                  <TabsTrigger value="approved" className="text-xs gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approved Amount
                    <Badge variant="outline" className="text-[9px] ml-1">{data.tabs.approved.length}</Badge>
                  </TabsTrigger>
                  <TabsTrigger value="disputed" className="text-xs gap-1.5">
                    <XCircle className="w-3.5 h-3.5" /> Dispute / Leaked
                    <Badge variant="outline" className="text-[9px] ml-1 text-red-600">{data.tabs.disputed.length}</Badge>
                  </TabsTrigger>
                </TabsList>

                {/* TAB 1: Invoice Total */}
                <TabsContent value="invoice-total">
                  <div className="rounded-lg border overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/50 border-b">
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Invoice</th>
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Vendor</th>
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Date</th>
                          <th className="text-right px-4 py-2.5 text-xs font-medium text-muted-foreground">Amount</th>
                          <th className="text-center px-4 py-2.5 text-xs font-medium text-muted-foreground">Risk</th>
                          <th className="text-center px-4 py-2.5 text-xs font-medium text-muted-foreground">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filterRows(data.tabs.invoiceTotal).length === 0 ? (
                          <tr><td colSpan={6} className="text-center py-6 text-muted-foreground text-xs">No invoices found</td></tr>
                        ) : (
                          filterRows(data.tabs.invoiceTotal).map((row) => (
                            <tr key={row.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                              <td className="px-4 py-2.5">
                                <div>
                                  <p className="text-xs font-medium truncate max-w-[180px]">{row.filename}</p>
                                  {row.documentNumber && <p className="text-[10px] text-muted-foreground font-mono">{row.documentNumber}</p>}
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-xs">{row.vendorName}</td>
                              <td className="px-4 py-2.5 text-xs text-muted-foreground">{row.documentDate || 'N/A'}</td>
                              <td className="px-4 py-2.5 text-xs text-right font-mono font-medium">{row.currency} {row.totalAmount.toLocaleString()}</td>
                              <td className="px-4 py-2.5 text-center"><RiskBadge score={row.riskScore} /></td>
                              <td className="px-4 py-2.5 text-center">
                                <Badge variant="outline" className={`text-[10px] ${row.status === 'processed' ? 'border-emerald-200 text-emerald-600' : 'border-amber-200 text-amber-600'}`}>
                                  {row.status}
                                </Badge>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex items-center justify-between mt-3 px-1">
                    <p className="text-xs text-muted-foreground">
                      {data.tabs.invoiceTotal.length} invoice{data.tabs.invoiceTotal.length !== 1 ? 's' : ''} • Total: <span className="font-mono font-medium text-foreground">{fmt(kpi.totalInvoiceAmount, cur)}</span>
                    </p>
                  </div>
                </TabsContent>

                {/* TAB 2: Approved Amount */}
                <TabsContent value="approved">
                  <div className="rounded-lg border overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/50 border-b">
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Invoice</th>
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Vendor</th>
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Date</th>
                          <th className="text-right px-4 py-2.5 text-xs font-medium text-muted-foreground">Approved Amount</th>
                          <th className="text-center px-4 py-2.5 text-xs font-medium text-muted-foreground">Risk</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filterRows(data.tabs.approved).length === 0 ? (
                          <tr><td colSpan={5} className="text-center py-6 text-muted-foreground text-xs">No approved invoices</td></tr>
                        ) : (
                          filterRows(data.tabs.approved).map((row) => (
                            <tr key={row.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                              <td className="px-4 py-2.5">
                                <p className="text-xs font-medium truncate max-w-[180px]">{row.filename}</p>
                                {row.documentNumber && <p className="text-[10px] text-muted-foreground font-mono">{row.documentNumber}</p>}
                              </td>
                              <td className="px-4 py-2.5 text-xs">{row.vendorName}</td>
                              <td className="px-4 py-2.5 text-xs text-muted-foreground">{row.documentDate || 'N/A'}</td>
                              <td className="px-4 py-2.5 text-xs text-right font-mono font-medium text-emerald-600">{row.currency} {row.totalAmount.toLocaleString()}</td>
                              <td className="px-4 py-2.5 text-center"><RiskBadge score={row.riskScore} /></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex items-center justify-between mt-3 px-1">
                    <p className="text-xs text-muted-foreground">
                      {data.tabs.approved.length} approved • Total: <span className="font-mono font-medium text-emerald-600">{fmt(kpi.totalApprovedAmount, cur)}</span>
                    </p>
                    <div className="flex items-center gap-1 text-xs text-emerald-600">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span className="font-mono">{kpi.totalInvoiceAmount > 0 ? ((kpi.totalApprovedAmount / kpi.totalInvoiceAmount) * 100).toFixed(1) : 0}% approval rate</span>
                    </div>
                  </div>
                </TabsContent>

                {/* TAB 3: Dispute / Leaked Amount */}
                <TabsContent value="disputed">
                  <div className="rounded-lg border overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/50 border-b">
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Invoice</th>
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Vendor</th>
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Invoice Amount</th>
                          <th className="text-right px-4 py-2.5 text-xs font-medium text-muted-foreground">Leaked Amount</th>
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Reason</th>
                          <th className="text-center px-4 py-2.5 text-xs font-medium text-muted-foreground">Alerts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filterRows(data.tabs.disputed as InvoiceRow[]).length === 0 ? (
                          <tr><td colSpan={6} className="text-center py-6 text-muted-foreground text-xs">No disputed invoices</td></tr>
                        ) : (
                          filterRows(data.tabs.disputed as InvoiceRow[]).map((row) => {
                            const dr = row as DisputeRow
                            return (
                              <tr key={row.id} className="border-b last:border-0 hover:bg-red-50/30 transition-colors">
                                <td className="px-4 py-2.5">
                                  <p className="text-xs font-medium truncate max-w-[160px]">{row.filename}</p>
                                  {row.documentNumber && <p className="text-[10px] text-muted-foreground font-mono">{row.documentNumber}</p>}
                                </td>
                                <td className="px-4 py-2.5 text-xs">{row.vendorName}</td>
                                <td className="px-4 py-2.5 text-xs font-mono">{row.currency} {row.totalAmount.toLocaleString()}</td>
                                <td className="px-4 py-2.5 text-xs text-right font-mono font-bold text-red-600">{row.currency} {dr.leakedAmount.toLocaleString()}</td>
                                <td className="px-4 py-2.5">
                                  <p className="text-[10px] text-red-600 max-w-[160px] truncate" title={dr.leakReason}>{dr.leakReason}</p>
                                  {dr.matchDiscrepancy !== null && (
                                    <p className="text-[10px] text-muted-foreground">Match diff: {row.currency} {dr.matchDiscrepancy.toLocaleString()}</p>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-center">
                                  {dr.fraudAlerts.length > 0 ? (
                                    <Badge className="bg-red-100 text-red-700 text-[10px] border-0">
                                      <AlertTriangle className="w-3 h-3 mr-0.5" /> {dr.fraudAlerts.length}
                                    </Badge>
                                  ) : (
                                    <Badge className="bg-amber-100 text-amber-700 text-[10px] border-0">Flagged</Badge>
                                  )}
                                </td>
                              </tr>
                            )
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex items-center justify-between mt-3 px-1">
                    <p className="text-xs text-muted-foreground">
                      {data.tabs.disputed.length} disputed • Total leak: <span className="font-mono font-bold text-red-600">{fmt(kpi.totalDisputedAmount, cur)}</span>
                    </p>
                    <div className="flex items-center gap-1 text-xs text-red-600">
                      <TrendingDown className="w-3.5 h-3.5" />
                      <span className="font-mono">{kpi.totalInvoiceAmount > 0 ? ((kpi.totalDisputedAmount / kpi.totalInvoiceAmount) * 100).toFixed(1) : 0}% leak rate</span>
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          {/* Activity + Quick Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold">Recent Activity</CardTitle>
              </CardHeader>
              <CardContent className="px-2">
                {data.activity.length > 0 ? (
                  <div className="space-y-1">
                    {data.activity.slice(0, 8).map((item, i) => (
                      <div key={i} className="flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-muted/50 transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-2 h-2 rounded-full shrink-0 ${
                            item.type === 'fraud' ? 'bg-red-500' : 'bg-gray-400'
                          }`} />
                          <span className="text-sm truncate">{item.action}</span>
                        </div>
                        <span className="text-xs text-muted-foreground shrink-0 ml-4">{item.time}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-4">No activity yet</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold">Quick Actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  { label: 'Upload Document', icon: FileText, tab: 'documents' as const, desc: 'Invoice, PO, GRN, Contract' },
                  { label: 'Fraud Alerts', icon: AlertTriangle, tab: 'fraud-alerts' as const, desc: `${kpi.totalFraudAlerts} open alert${kpi.totalFraudAlerts !== 1 ? 's' : ''}` },
                  { label: 'Document Search', icon: ArrowRight, tab: 'chat' as const, desc: 'Query your documents' },
                ].map((action) => {
                  const Icon = action.icon
                  return (
                    <button
                      key={action.label}
                      onClick={() => setActiveTab(action.tab)}
                      className="flex items-center gap-3 p-3 rounded-xl border hover:bg-muted/50 hover:border-primary/30 transition-all text-left group w-full"
                    >
                      <div className="p-2 rounded-lg bg-primary/10 text-primary group-hover:bg-primary/20 transition-colors">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-sm font-medium block">{action.label}</span>
                        <span className="text-xs text-muted-foreground">{action.desc}</span>
                      </div>
                    </button>
                  )
                })}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  )
}