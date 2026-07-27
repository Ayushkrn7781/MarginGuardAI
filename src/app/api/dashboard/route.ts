import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

interface InvoiceRow {
  id: string
  filename: string
  vendorName: string
  documentNumber: string | null
  documentDate: string | null
  totalAmount: number
  currency: string
  riskScore: number | null
  status: string
}

interface DisputeRow extends InvoiceRow {
  fraudAlerts: Array<{ alertType: string; severity: string; description: string }>
  matchDiscrepancy: number | null
  leakedAmount: number
  leakReason: string
}

export async function GET() {
  try {
    // ===== BASE DATA =====
    const allDocs = await db.document.findMany({
      orderBy: { createdAt: 'desc' },
    })

    const fraudAlerts = await db.fraudAlert.findMany()
    const matches = await db.threeWayMatch.findMany()

    // Parse all documents
    interface ParsedDoc {
      id: string; filename: string; fileType: string; amount: number; currency: string
      riskScore: number | null; status: string; documentDate: string | null
      vendorName: string; documentNumber: string | null; extractedData: any
    }
    const parsed: ParsedDoc[] = allDocs.map((d) => {
      let data: any = {}
      try { data = d.extractedData ? JSON.parse(d.extractedData) : {} } catch {}
      return {
        id: d.id, filename: d.filename, fileType: d.fileType,
        amount: d.amount || 0, currency: d.currency, riskScore: d.riskScore,
        status: d.status, documentDate: d.documentDate,
        vendorName: data.vendorName || 'Unknown', documentNumber: data.documentNumber || null,
        extractedData: data,
      }
    })

    // ===== KPI CARDS =====
    const invoices = parsed.filter((d) => d.fileType === 'invoice')
    const totalInvoices = invoices.length
    const totalInvoiceAmount = invoices.reduce((s, d) => s + d.amount, 0)
    const currency = invoices[0]?.currency || 'USD'

    // Vendors
    const vendorSet = new Set(invoices.map((d) => d.vendorName))
    const totalVendors = vendorSet.size

    // Fraud leak calculation
    const openAlerts = fraudAlerts.filter((a) => a.status === 'open')
    const totalFraudAlerts = openAlerts.length

    // Calculate leaked money: sum of amounts from invoices that have fraud alerts
    const fraudDocIds = new Set(openAlerts.map((a) => a.documentId))
    const fraudInvoiceAmount = invoices
      .filter((d) => fraudDocIds.has(d.id))
      .reduce((s, d) => s + d.amount, 0)

    // Also add estimated leak from 3-way match discrepancies
    let matchLeakAmount = 0
    for (const match of matches) {
      if (match.discrepancies) {
        try {
          const disc = JSON.parse(match.discrepancies)
          for (const d of disc) {
            // Extract numeric difference from description if available
            const numMatch = d.description?.match(/difference:\s*([\d,.]+)/i)
            if (numMatch) {
              matchLeakAmount += parseFloat(numMatch[1].replace(/,/g, ''))
            }
          }
        } catch {}
      }
    }

    const totalLeakedMoney = fraudInvoiceAmount + matchLeakAmount

    // ===== TAB 1: INVOICE TOTAL =====
    const invoiceTotalRows: InvoiceRow[] = invoices.map((d) => ({
      id: d.id,
      filename: d.filename,
      vendorName: d.vendorName,
      documentNumber: d.documentNumber,
      documentDate: d.documentDate,
      totalAmount: d.amount,
      currency: d.currency,
      riskScore: d.riskScore,
      status: d.status,
    }))

    // ===== TAB 2: APPROVED AMOUNT =====
    const approvedInvoices = invoices.filter((d) => {
      const risk = d.riskScore ?? 0
      return d.status === 'processed' && risk < 30
    })
    const totalApprovedAmount = approvedInvoices.reduce((s, d) => s + d.amount, 0)
    const approvedRows: InvoiceRow[] = approvedInvoices.map((d) => ({
      id: d.id, filename: d.filename, vendorName: d.vendorName,
      documentNumber: d.documentNumber, documentDate: d.documentDate,
      totalAmount: d.amount, currency: d.currency,
      riskScore: d.riskScore, status: d.status,
    }))

    // ===== TAB 3: DISPUTE / LEAKED AMOUNT =====
    const disputeRows: DisputeRow[] = invoices
      .filter((d) => {
        const risk = d.riskScore ?? 0
        return d.status === 'flagged' || risk >= 30 || fraudDocIds.has(d.id)
      })
      .map((d) => {
        // Get fraud alerts for this invoice
        const docAlerts = openAlerts
          .filter((a) => a.documentId === d.id)
          .map((a) => ({ alertType: a.alertType, severity: a.severity, description: a.description }))

        // Get match discrepancy for this document
        const docMatch = matches.find((m) => m.documentId === d.id)
        let matchDiscrepancy: number | null = null
        let leakReason = ''

        if (docMatch?.discrepancies) {
          try {
            const disc = JSON.parse(docMatch.discrepancies)
            for (const dd of disc) {
              const numMatch = dd.description?.match(/difference:\s*([\d,.]+)/i)
              if (numMatch) matchDiscrepancy = (matchDiscrepancy || 0) + parseFloat(numMatch[1].replace(/,/g, ''))
            }
          } catch {}
        }

        // Calculate leaked amount for this invoice
        let leakedAmount = 0
        const reasons: string[] = []

        if (docAlerts.length > 0) {
          leakedAmount = d.amount // If fraud flagged, full amount at risk
          reasons.push(...docAlerts.map((a) => a.alertType.replace(/_/g, ' ')))
        }
        if (matchDiscrepancy && matchDiscrepancy > 0) {
          leakedAmount = matchDiscrepancy
          reasons.push('PO-Invoice mismatch')
        }
        if ((d.riskScore ?? 0) >= 60 && docAlerts.length === 0 && !matchDiscrepancy) {
          leakedAmount = d.amount * 0.1 // Estimate 10% leak for high-risk
          reasons.push('High risk score')
        }

        leakReason = reasons.length > 0 ? reasons.join(', ') : 'Flagged document'

        return {
          id: d.id, filename: d.filename, vendorName: d.vendorName,
          documentNumber: d.documentNumber, documentDate: d.documentDate,
          totalAmount: d.amount, currency: d.currency,
          riskScore: d.riskScore, status: d.status,
          fraudAlerts: docAlerts, matchDiscrepancy, leakedAmount, leakReason,
        }
      })

    const totalDisputedAmount = disputeRows.reduce((s, d) => s + d.leakedAmount, 0)

    // ===== ACTIVITY =====
    const recentDocs = allDocs.slice(0, 5)
    const recentAlerts = fraudAlerts.slice(-3).reverse()
    const activity: Array<{ action: string; time: string; type: string }> = []

    for (const doc of recentDocs) {
      const mins = Math.max(1, Math.floor((Date.now() - doc.createdAt.getTime()) / 60000))
      const timeStr = mins < 60 ? `${mins}m ago` : `${Math.floor(mins / 60)}h ago`
      const label = doc.fileType === 'invoice' ? 'Invoice' : doc.fileType === 'po' ? 'PO' : doc.fileType === 'grn' ? 'GRN' : doc.fileType === 'contract' ? 'Contract' : 'Document'
      activity.push({ action: `${label} "${doc.filename}" uploaded`, time: timeStr, type: 'upload' })
    }
    for (const alert of recentAlerts) {
      const mins = Math.max(1, Math.floor((Date.now() - alert.createdAt.getTime()) / 60000))
      const timeStr = mins < 60 ? `${mins}m ago` : `${Math.floor(mins / 60)}h ago`
      activity.push({ action: `Fraud: ${alert.alertType.replace(/_/g, ' ')}`, time: timeStr, type: 'fraud' })
    }
    activity.sort((a, b) => {
      const order: Record<string, number> = { fraud: 0, upload: 1 }
      return (order[a.type] ?? 2) - (order[b.type] ?? 2)
    })

    return NextResponse.json({
      success: true,
      kpis: {
        totalInvoices,
        totalInvoiceAmount,
        currency,
        totalVendors,
        totalFraudAlerts,
        totalLeakedMoney,
        totalApprovedAmount,
        totalDisputedAmount,
      },
      tabs: {
        invoiceTotal: invoiceTotalRows,
        approved: approvedRows,
        disputed: disputeRows,
      },
      activity,
    })
  } catch (error) {
    console.error('Dashboard API error:', error)
    return NextResponse.json({ error: 'Failed' }, { status: 500 })
  }
}