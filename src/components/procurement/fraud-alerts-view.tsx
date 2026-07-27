'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import {
  AlertTriangle,
  ShieldCheck,
  Loader2,
  CheckCircle2,
  Bell,
  X,
  Copy,
  Check,
  Mail,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAppStore } from '@/stores/app-store'
import { toast } from 'sonner'

interface FraudAlert {
  id: string
  alertType: string
  severity: string
  description: string
  status: string
  documentId: string
  vendorId: string | null
  vendorEmail?: string | null
  createdAt: string
}

const severityConfig: Record<string, { color: string; icon: typeof AlertTriangle; bgColor: string }> = {
  critical: { color: 'text-red-600', icon: AlertTriangle, bgColor: 'bg-red-50 border-red-200' },
  high: { color: 'text-orange-600', icon: AlertTriangle, bgColor: 'bg-orange-50 border-orange-200' },
  medium: { color: 'text-amber-600', icon: AlertTriangle, bgColor: 'bg-amber-50 border-amber-200' },
  low: { color: 'text-blue-600', icon: AlertTriangle, bgColor: 'bg-blue-50 border-blue-200' },
}

const typeLabels: Record<string, string> = {
  duplicate_invoice: 'Duplicate Invoice',
  price_anomaly: 'Price Anomaly',
  suspicious_round_amount: 'Suspicious Amount',
  missing_purchase_order: 'Missing PO',
  weekend_date: 'Weekend Date',
  new_vendor_high_amount: 'New Vendor Risk',
  amount_mismatch: 'Amount Mismatch',
  vendor_risk: 'Vendor Risk',
  contract_clause_missing: 'Missing Clause',
  incomplete_vendor_details: 'Incomplete Vendor Details',
  incomplete_document_details: 'Incomplete Document Details',
}

function buildMailto(alert: FraudAlert) {
  const email = alert.vendorEmail || ''
  const subject = encodeURIComponent(
    `MarginGuard Fraud Alert: ${typeLabels[alert.alertType] || alert.alertType} [${alert.severity.toUpperCase()}]`
  )
  const body = encodeURIComponent(
    `Dear Vendor,\n\nWe are writing regarding a fraud alert flagged during our procurement review.\n\nAlert Type: ${typeLabels[alert.alertType] || alert.alertType}\nSeverity: ${alert.severity.toUpperCase()}\nDate: ${new Date(alert.createdAt).toLocaleString()}\n\nDetails:\n${alert.description}\n\nPlease review the above concern and provide clarification or supporting documentation at your earliest convenience.\n\nPayment will be held pending resolution.\n\nRegards\nMarginGuard Procurement Team`
  )
  return `mailto:${email}?subject=${subject}&body=${body}`
}

function FraudCard({ alert }: { alert: FraudAlert }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const hasEmail = !!alert.vendorEmail

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(alert.description)
      setCopied(true)
      toast.success('Copied to clipboard')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Failed to copy')
    }
  }

  const borderColor =
    alert.severity === 'critical'
      ? 'border-l-red-500'
      : alert.severity === 'high'
        ? 'border-l-orange-500'
        : alert.severity === 'medium'
          ? 'border-l-amber-400'
          : 'border-l-blue-400'

  const config = severityConfig[alert.severity] || severityConfig.medium
  const Icon = config.icon

  return (
    <Card className={`border-l-4 ${borderColor} relative`}>
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${config.color}`} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-medium text-sm">
                {typeLabels[alert.alertType] || alert.alertType}
              </span>
              <Badge
                variant={
                  alert.severity === 'critical'
                    ? 'destructive'
                    : alert.severity === 'high'
                      ? 'secondary'
                      : 'outline'
                }
                className="text-[10px]"
              >
                {alert.severity}
              </Badge>
              <Badge variant="outline" className="text-[10px]">
                {alert.status}
              </Badge>
              {hasEmail && (
                <Badge variant="outline" className="text-[10px] text-primary border-primary/30">
                  <Mail className="w-2.5 h-2.5 mr-0.5" />
                  {alert.vendorEmail}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-1">{alert.description}</p>
            <p className="text-xs text-muted-foreground mt-2">
              {new Date(alert.createdAt).toLocaleString()}
            </p>

            {/* Notify dropdown */}
            {open && (
              <div className="mt-3 rounded-lg border bg-muted/40 p-3 relative">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Fraud Alert Details
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={handleCopy}
                      className="p-1 rounded-md hover:bg-muted transition-colors"
                      title="Copy"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-muted-foreground" />
                      )}
                    </button>
                    <button
                      onClick={() => setOpen(false)}
                      className="p-1 rounded-md hover:bg-muted transition-colors"
                      title="Close"
                    >
                      <X className="w-3.5 h-3.5 text-muted-foreground" />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-foreground leading-relaxed">
                  {alert.description}
                </p>
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="flex flex-col gap-1.5 shrink-0">
            {hasEmail ? (
              <a
                href={buildMailto(alert)}
                className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border border-primary/30 bg-primary/5 text-primary hover:bg-primary/10 transition-colors font-medium"
              >
                <Mail className="w-3.5 h-3.5" />
                Email
              </a>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => setOpen(!open)}
              >
                <Bell className="w-3.5 h-3.5" />
                Notify
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 text-xs text-muted-foreground"
              onClick={() => setOpen(!open)}
            >
              {open ? <X className="w-3 h-3" /> : <Bell className="w-3 h-3" />}
              {open ? 'Close' : 'Details'}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export function FraudAlertsView() {
  const { setFraudAlertCount } = useAppStore()
  const [alerts, setAlerts] = useState<FraudAlert[]>([])
  const [stats, setStats] = useState({ open: 0, investigating: 0, resolved: 0 })
  const [scanning, setScanning] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await fetch('/api/fraud')
      const data = await res.json()
      if (data.success) {
        setAlerts(data.alerts)
        setStats(data.stats)
        setFraudAlertCount(data.stats.open)
      }
    } catch {
      /* silent */
    }
  }, [setFraudAlertCount])

  const runScan = useCallback(async () => {
    setScanning(true)
    try {
      const res = await fetch('/api/fraud', { method: 'POST' })
      const data = await res.json()
      if (data.success) {
        toast.success(
          `Scan complete: ${data.totalAlerts} alerts found (${data.criticalCount} critical, ${data.highCount} high)`
        )
        await fetchAlerts()
      }
    } catch {
      toast.error('Fraud scan failed')
    } finally {
      setScanning(false)
      setInitialLoading(false)
    }
  }, [fetchAlerts])

  // Auto-scan on mount
  useEffect(() => {
    runScan()
  }, [runScan])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Fraud & Anomaly Alerts
          </h1>
          <p className="text-muted-foreground mt-1">
            Detected risks: duplicate invoices, price anomalies, suspicious vendors
          </p>
        </div>
        <Button
          onClick={runScan}
          disabled={scanning}
          className="gap-2"
        >
          {scanning ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ShieldCheck className="w-4 h-4" />
          )}
          {scanning ? 'Scanning...' : 'Re-scan'}
        </Button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-red-600">{stats.open}</p>
            <p className="text-xs text-muted-foreground">Open</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-amber-600">
              {stats.investigating}
            </p>
            <p className="text-xs text-muted-foreground">Investigating</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-emerald-600">
              {stats.resolved}
            </p>
            <p className="text-xs text-muted-foreground">Resolved</p>
          </CardContent>
        </Card>
      </div>

      {/* Detection rules */}
      <Card className="bg-muted/30">
        <CardContent className="p-4">
          <p className="text-xs font-medium mb-2">Detection Rules Active:</p>
          <div className="flex flex-wrap gap-2">
            {[
              'Duplicate Invoice Detection',
              'Price Anomaly (Z-Score)',
              'Round Amount Analysis',
              'Missing PO Check',
              'Weekend Date Flag',
              'New Vendor Risk',
              'Incomplete Vendor Details',
              'Incomplete Document Fields',
            ].map((rule) => (
              <Badge key={rule} variant="outline" className="text-[10px]">
                <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-500" />
                {rule}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Loading state */}
      {initialLoading && scanning && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary mb-3" />
            <p className="font-medium">Scanning for fraud...</p>
            <p className="text-sm text-muted-foreground mt-1">
              Analyzing all documents for fraud patterns and anomalies.
            </p>
          </CardContent>
        </Card>
      )}

      {/* No alerts found */}
      {!scanning && !initialLoading && alerts.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mb-3" />
            <p className="font-medium text-emerald-600">No Fraud Alerts Found</p>
            <p className="text-sm text-muted-foreground mt-1">
              All documents passed fraud detection checks.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Fraud alerts list */}
      {!initialLoading && alerts.length > 0 && (
        <div className="space-y-3">
          {alerts.map((alert) => (
            <FraudCard key={alert.id} alert={alert} />
          ))}
        </div>
      )}
    </div>
  )
}