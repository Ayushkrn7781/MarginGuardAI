import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { searchDocuments, getDocumentSummary, getIndexStats } from '@/lib/rag'
import { isGeminiAvailable } from '@/lib/gemini'

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || ''
const GEMINI_MODEL = 'gemini-2.0-flash'
const GEMINI_BASE = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`

// ===== GEMINI-POWERED CHAT =====

async function generateGeminiResponse(
  message: string,
  recentMessages: Array<{ role: string; content: string }>,
  searchResults: Awaited<ReturnType<typeof searchDocuments>>,
  documentSummaries: string[],
  allDocuments: Array<{ id: string; filename: string; fileType: string; amount: number | null; currency: string; riskScore: number | null; status: string; documentDate: string | null; extractedData: string | null }>,
): Promise<{ answer: string; sources: string[] }> {
  const sources: string[] = []
  for (const r of searchResults) {
    if (r.chunk.filename && !sources.includes(r.chunk.filename)) {
      sources.push(r.chunk.filename)
    }
  }

  // Build RAG context from search results
  let ragContext = ''
  if (searchResults.length > 0) {
    ragContext = '\n\nRELEVANT DOCUMENT EXCERPTS:\n' + searchResults.slice(0, 5).map((r, i) =>
      `[${i + 1}] ${r.chunk.filename} (${r.chunk.fileType}):\n${r.chunk.text.substring(0, 600)}`
    ).join('\n---\n')
  }

  // Build structured document inventory
  const docInventory = allDocuments.map((d, i) => {
    let data: any = {}
    try { data = d.extractedData ? JSON.parse(d.extractedData) : {} } catch {}
    return `${i + 1}. [${d.fileType.toUpperCase()}] "${d.filename}" | Vendor: ${data.vendorName || 'Unknown'} | Amount: ${d.currency} ${(d.amount || 0).toLocaleString()} | Date: ${d.documentDate || 'N/A'} | Status: ${d.status} | Risk: ${d.riskScore ?? 'N/A'}/100`
  }).join('\n')

  // Build document summaries for detail
  const summaryBlock = documentSummaries.length > 0
    ? '\n\nDETAILED DOCUMENT SUMMARIES:\n' + documentSummaries.join('\n---\n')
    : ''

  // Build conversation history for Gemini (last 10 messages, map roles)
  const geminiHistory = recentMessages.slice(-10).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user' as const,
    parts: [{ text: m.content }],
  }))

  const systemPrompt = `You are **MarginGuard Assistant** — an expert assistant for construction procurement. You have deep knowledge of procurement workflows, document types (invoices, purchase orders, goods receipt notes, contracts, quotations), fraud detection, three-way matching, and vendor management.

## YOUR CAPABILITIES
- Search and analyze uploaded procurement documents
- Compare vendor pricing and performance
- Identify risks, anomalies, and fraud indicators
- Explain three-way matching results and discrepancies
- Summarize contracts and invoices
- Calculate totals, averages, and trends from document data
- Provide procurement best practices and recommendations

## BEHAVIOR RULES
- **Be specific**: Reference exact amounts, dates, vendor names, line items, and document numbers from the data
- **Be concise but thorough**: Give complete answers but don't pad with unnecessary text
- **Use markdown**: Bold for emphasis, bullet points for lists, backticks for document numbers/IDs, tables for comparisons
- **Do NOT hallucinate**: If information is not in the provided documents, say so clearly. Never make up vendor names, amounts, or document details
- **Be professional but conversational**: Write like a knowledgeable colleague, not a robot
- **For math**: Show your calculations when comparing amounts or computing totals
- **For general procurement questions** (not tied to specific documents): Answer from your expertise but clearly note it's general advice, not from the uploaded data

## AVAILABLE DATA
${docInventory || 'No documents uploaded yet.'}
${summaryBlock}
${ragContext}

---

USER QUESTION: ${message}

Answer the user's question based on the document data above. If the question is outside the document scope but is a general procurement question, answer from your knowledge but note it clearly.`

  const response = await fetch(`${GEMINI_BASE}?key=${GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        ...geminiHistory,
        { role: 'user', parts: [{ text: systemPrompt }] },
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 4096,
      },
    }),
  })

  if (!response.ok) {
    const err = await response.text()
    console.error('[Chat] Gemini API error:', response.status, err)
    throw new Error(`Gemini API error ${response.status}`)
  }

  const data = await response.json()
  const answer = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'I couldn\'t generate a response. Please try again.'
  return { answer, sources }
}

// ===== OFFLINE PATTERN MATCHING (fallback) =====

interface ChatContext {
  query: string
  searchResults: Awaited<ReturnType<typeof searchDocuments>>
  documentSummaries: string[]
  indexStats: ReturnType<typeof getIndexStats>
}

function generateOfflineResponse(ctx: ChatContext): { answer: string; sources: string[] } {
  const { query, searchResults, documentSummaries, indexStats } = ctx
  const q = query.toLowerCase()
  const sources: string[] = []

  for (const r of searchResults) {
    if (r.chunk.filename && !sources.includes(r.chunk.filename)) {
      sources.push(r.chunk.filename)
    }
  }

  if (q.includes('help') || q.includes('what can you') || q.includes('capabilit')) {
    return {
      answer: `I'm the **MarginGuard Procurement Assistant**. Here's what I can help with:\n\n• **Document Search** — Ask about any content in your uploaded documents\n• **Vendor Analysis** — Compare vendor pricing, find best vendors\n• **Invoice Status** — Show invoices, amounts, and details\n• **Risk Assessment** — Direct you to fraud detection results\n• **Contract Review** — Summarize contract details\n• **Price Comparison** — Compare material prices across vendors\n• **3-Way Matching** — Explain matching results and discrepancies\n\nTry asking: *"Which vendor has the lowest total billing?"* or *"Summarize all invoices"*`,
      sources: [],
    }
  }

  if (q.includes('how many') && (q.includes('document') || q.includes('invoice') || q.includes('file'))) {
    const docCount = documentSummaries.length
    return {
      answer: `You currently have **${docCount} documents** uploaded and indexed (${indexStats.chunkCount} searchable chunks).\n\n${docCount === 0 ? 'Upload some procurement documents to get started!' : 'These include invoices, purchase orders, GRNs, contracts, and quotations.'}`,
      sources,
    }
  }

  if (q.includes('vendor') && (q.includes('best') || q.includes('cheapest') || q.includes('lowest') || q.includes('price'))) {
    if (documentSummaries.length === 0) return { answer: 'No documents uploaded yet. Upload vendor invoices to compare pricing.', sources: [] }
    const vendorAmounts: Record<string, { total: number; count: number; currency: string }> = {}
    for (const summary of documentSummaries) {
      const lines = summary.split('\n')
      const vendorLine = lines.find((l) => l.startsWith('Vendor:'))
      const amountLine = lines.find((l) => l.startsWith('Amount:'))
      if (vendorLine && amountLine) {
        const vendor = vendorLine.replace('Vendor: ', '').trim()
        const match = amountLine.match(/Amount:\s*(\w+)\s*([\d,]+)/)
        if (match) {
          const amount = parseFloat(match[2].replace(/,/g, ''))
          if (!vendorAmounts[vendor]) vendorAmounts[vendor] = { total: 0, count: 0, currency: match[1] }
          vendorAmounts[vendor].total += amount
          vendorAmounts[vendor].count++
          vendorAmounts[vendor].currency = match[1]
        }
      }
    }
    const vendors = Object.entries(vendorAmounts).sort((a, b) => a[1].total - b[1].total)
    if (vendors.length === 0) return { answer: 'I couldn\'t find vendor pricing data in your documents.', sources }
    const lines = ['Here\'s a comparison of vendor totals:\n']
    for (const [vendor, data] of vendors) {
      lines.push(`• **${vendor}** — ${data.currency} ${data.total.toLocaleString()} across ${data.count} document(s)`)
    }
    lines.push(`\nBased on total billing, **${vendors[0][0]}** has the lowest total.`)
    return { answer: lines.join('\n'), sources }
  }

  if (q.includes('pending') || q.includes('unpaid') || q.includes('not paid')) {
    const pending = documentSummaries.filter((s) => s.includes('Type: invoice'))
    if (pending.length === 0) return { answer: 'No invoices found in your documents.', sources: [] }
    const lines = [`You have **${pending.length} invoice(s)** on file:\n`]
    for (const summary of pending) {
      const sLines = summary.split('\n')
      const filename = sLines[0]?.replace('Document: ', '') || ''
      const vendor = sLines.find((l) => l.startsWith('Vendor:'))?.replace('Vendor: ', '') || 'Unknown'
      const amount = sLines.find((l) => l.startsWith('Amount:')) || 'Amount: N/A'
      lines.push(`• ${filename} — ${amount.replace('Amount: ', '')} from **${vendor}**`)
    }
    return { answer: lines.join('\n'), sources }
  }

  if (q.includes('total spend') || q.includes('spending') || q.includes('how much') || (q.includes('total') && q.includes('amount'))) {
    let grandTotal = 0
    let currency = 'USD'
    for (const summary of documentSummaries) {
      const amountLine = summary.split('\n').find((l) => l.startsWith('Amount:'))
      if (amountLine) {
        const match = amountLine.match(/Amount:\s*(\w+)\s*([\d,]+)/)
        if (match) {
          grandTotal += parseFloat(match[2].replace(/,/g, ''))
          currency = match[1]
        }
      }
    }
    return {
      answer: `**Total documented spend: ${currency} ${grandTotal.toLocaleString()}** across ${documentSummaries.length} document(s).`,
      sources,
    }
  }

  if (searchResults.length > 0) {
    const lines = [`Based on your documents, here's what I found:\n`]
    for (const r of searchResults.slice(0, 3)) {
      lines.push(`**From ${r.chunk.filename}:**`)
      lines.push(`> ${r.chunk.text.substring(0, 250)}...`)
      lines.push('')
    }
    return { answer: lines.join('\n'), sources }
  }

  if (documentSummaries.length === 0) {
    return {
      answer: 'I don\'t have any documents to search yet. Upload some procurement documents (invoices, POs, contracts) in the **Documents** tab, and I\'ll be able to answer questions about them.',
      sources: [],
    }
  }

  return {
    answer: `I couldn't find specific information about "${query}" in your documents.\n\nTry asking about vendors, invoices, contracts, or type **"help"** to see what I can do.`,
    sources: [],
  }
}

// ===== API ROUTES =====

export async function POST(request: NextRequest) {
  try {
    const { message, sessionId } = await request.json()

    if (!message || !sessionId) {
      return NextResponse.json({ error: 'Message and sessionId required' }, { status: 400 })
    }

    // Save user message
    await db.chatMessage.create({
      data: { sessionId, role: 'user', content: message },
    })

    // Get recent conversation context (last 10 messages)
    const recentMessages = await db.chatMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'asc' },
      take: 10,
    })

    // Search documents using RAG
    const searchResults = await searchDocuments(message, 5)

    // Get document summaries
    const documents = await db.document.findMany({
      where: { extractedData: { not: null } },
      select: { id: true },
    })
    const documentSummaries: string[] = []
    for (const doc of documents) {
      const summary = await getDocumentSummary(doc.id)
      if (summary) documentSummaries.push(summary)
    }

    // Get full document inventory for Gemini context
    const allDocuments = await db.document.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        filename: true,
        fileType: true,
        amount: true,
        currency: true,
        riskScore: true,
        status: true,
        documentDate: true,
        extractedData: true,
      },
    })

    let answer: string
    let sources: string[] = []
    let aiPowered = false

    // Try Gemini first, fallback to offline pattern matching
    if (isGeminiAvailable()) {
      try {
        console.log('[Chat] Using Gemini AI for response')
        const result = await generateGeminiResponse(message, recentMessages, searchResults, documentSummaries, allDocuments)
        answer = result.answer
        sources = result.sources
        aiPowered = true
      } catch (error) {
        console.error('[Chat] Gemini failed, using offline fallback:', error)
        const indexStats = getIndexStats()
        const result = generateOfflineResponse({ query: message, searchResults, documentSummaries, indexStats })
        answer = result.answer
        sources = result.sources
      }
    } else {
      console.log('[Chat] Gemini not available, using offline mode')
      const indexStats = getIndexStats()
      const result = generateOfflineResponse({ query: message, searchResults, documentSummaries, indexStats })
      answer = result.answer
      sources = result.sources
    }

    // Save assistant message
    await db.chatMessage.create({
      data: {
        sessionId,
        role: 'assistant',
        content: answer,
        sources: JSON.stringify(sources),
      },
    })

    return NextResponse.json({
      success: true,
      answer,
      sources,
      aiPowered,
    })
  } catch (error) {
    console.error('Chat error:', error)
    return NextResponse.json({ error: 'Chat failed.' }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const sessionId = searchParams.get('sessionId')

    if (!sessionId) {
      return NextResponse.json({ error: 'sessionId required' }, { status: 400 })
    }

    const messages = await db.chatMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'asc' },
    })

    return NextResponse.json({
      success: true,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        sources: m.sources ? JSON.parse(m.sources) : [],
        createdAt: m.createdAt,
      })),
    })
  } catch (error) {
    console.error('Fetch chat history error:', error)
    return NextResponse.json({ error: 'Failed to fetch chat history.' }, { status: 500 })
  }
}