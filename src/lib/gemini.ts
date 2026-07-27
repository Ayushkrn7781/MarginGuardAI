/**
 * Google Gemini API Integration for ProcureAI
 * Handles: Vision OCR, Smart Extraction, AI Summaries, Fraud Analysis, Recommendations
 * Falls back to offline methods when API key is not set
 */

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || ''
const GEMINI_MODEL = 'gemini-2.0-flash'
const GEMINI_BASE = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`

export function isGeminiAvailable(): boolean {
  return !!GEMINI_API_KEY
}

/**
 * Call Gemini API with text and optional image
 */
async function callGemini(prompt: string, imageBase64?: string, imageMimeType?: string): Promise<string> {
  if (!GEMINI_API_KEY) throw new Error('Gemini API key not set')

  const parts: any[] = [{ text: prompt }]
  if (imageBase64 && imageMimeType) {
    parts.push({
      inlineData: { mimeType: imageMimeType, data: imageBase64 }
    })
  }

  const response = await fetch(`${GEMINI_BASE}?key=${GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 4096,
      }
    }),
  })

  if (!response.ok) {
    const err = await response.text()
    throw new Error(`Gemini API error ${response.status}: ${err}`)
  }

  const data = await response.json()
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
  return text || ''
}

/**
 * Extract text from image using Gemini Vision (replaces Tesseract)
 */
export async function geminiImageOCR(buffer: ArrayBuffer, mimeType: string): Promise<string> {
  const base64 = Buffer.from(buffer).toString('base64')
  return callGemini(
    `You are an expert OCR system for construction procurement documents. 
Extract ALL text from this document image exactly as written. 
Preserve the structure: headers, line items, tables, amounts, dates, vendor names, etc.
Do NOT summarize or paraphrase - output the raw text exactly as it appears.
If the image contains an invoice, purchase order, or contract, extract all fields.`,
    base64,
    mimeType
  )
}

/**
 * Extract structured data from document text using Gemini
 */
export async function geminiExtractData(text: string, fileType: string): Promise<any> {
  const prompt = `You are an expert construction procurement data extractor. Analyze this ${fileType} document text and extract structured data.

Return ONLY valid JSON (no markdown, no code blocks) with these fields:
{
  "vendorName": "company name",
  "vendorAddress": "full address if found",
  "documentNumber": "invoice/po/contract number",
  "documentDate": "YYYY-MM-DD format",
  "dueDate": "YYYY-MM-DD format if found",
  "subtotal": 0.00,
  "tax": 0.00,
  "discount": 0.00,
  "total": 0.00,
  "currency": "USD/INR/GBP etc",
  "lineItems": [
    {"description": "item name", "quantity": 0, "unit": "pcs/kg/units", "unitPrice": 0.00, "total": 0.00}
  ],
  "paymentTerms": "Net 30/Net 60 etc if found",
  "bankDetails": "bank info if found",
  "contactEmail": "email if found",
  "contactPhone": "phone if found"
}

If a field is not found, use null. For amounts, use numbers only (no currency symbols).
Convert all dates to YYYY-MM-DD format.

Document text:
${text.substring(0, 8000)}`

  const response = await callGemini(prompt)
  try {
    // Try to parse JSON from response (handle markdown code blocks)
    let jsonStr = response.trim()
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/)
    if (jsonMatch) jsonStr = jsonMatch[0]
    return JSON.parse(jsonStr)
  } catch {
    console.error('Failed to parse Gemini extraction response as JSON')
    return null
  }
}

/**
 * Generate AI summary using Gemini
 */
export async function geminiSummary(data: any, fileType: string, validation: any, risk: any): Promise<string> {
  const prompt = `You are a procurement analyst AI. Write a concise, professional 3-4 sentence summary of this ${fileType} document.

Document data: ${JSON.stringify(data)}
Validation score: ${validation?.score || 'N/A'}/${validation?.passed ? 'PASSED' : 'FAILED'}
Risk level: ${risk?.level || 'N/A'} (score: ${risk?.score || 'N/A'})

Include: vendor name, total amount, key items, validation status, and any concerns.
Write in a professional business tone. Be specific with numbers.`

  return callGemini(prompt)
}

/**
 * Generate smart recommendation using Gemini
 */
export async function geminiRecommendation(data: any, fileType: string, validation: any, risk: any, matchResult: any, fraudAlerts: any[]): Promise<{action: string, reason: string, nextSteps: string[]}> {
  const prompt = `You are a senior procurement officer reviewing a ${fileType}. Provide an action recommendation.

Document: ${JSON.stringify(data)}
Validation: score ${validation?.score || 0}/100, ${validation?.passed ? 'PASSED' : 'FAILED'}
Issues: ${JSON.stringify(validation?.issues || [])}
Risk: ${risk?.level || 'Unknown'} (${risk?.score || 0}/100)
Factors: ${JSON.stringify(risk?.factors || [])}
Match: ${matchResult ? `${matchResult.matchPercentage}% match` : 'No match available'}
Fraud alerts: ${JSON.stringify(fraudAlerts?.map((a: any) => a.description) || [])}

Return ONLY valid JSON:
{
  "action": "Approve" or "Review" or "Reject" or "Escalate",
  "reason": "1-2 sentence explanation",
  "nextSteps": ["step 1", "step 2", "step 3"]
}

No markdown, no code blocks, just raw JSON.`

  const response = await callGemini(prompt)
  try {
    let jsonStr = response.trim()
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/)
    if (jsonMatch) jsonStr = jsonMatch[0]
    return JSON.parse(jsonStr)
  } catch {
    return {
      action: risk?.score > 50 ? 'Review' : 'Approve',
      reason: 'AI analysis unavailable, using rule-based assessment.',
      nextSteps: ['Review document manually', 'Verify amounts against purchase order'],
    }
  }
}

/**
 * AI-powered fraud analysis using Gemini
 */
export async function geminiFraudAnalysis(data: any, fileType: string, allVendorDocs: any[]): Promise<string[]> {
  const recentDocs = allVendorDocs.slice(0, 5).map((d: any) => ({
    filename: d.filename,
    type: d.fileType,
    amount: d.amount,
    date: d.documentDate,
  }))

  const prompt = `You are a forensic procurement fraud analyst. Analyze this ${fileType} for fraud indicators.

Current document: ${JSON.stringify(data)}
Other documents from same vendor: ${JSON.stringify(recentDocs)}

Check for:
- Round-number amounts (suspicious for real transactions)
- Amounts just below approval thresholds
- Duplicate charges or invoices
- Unusual vendor name variations
- Mathematical inconsistencies
- Pricing anomalies vs other documents from same vendor
- Missing or suspicious dates
- Unusual payment terms

Return ONLY a JSON array of strings, each describing a specific concern found.
If no concerns, return ["No fraud indicators detected"].
No markdown, no code blocks.`

  const response = await callGemini(prompt)
  try {
    let jsonStr = response.trim()
    const arrMatch = jsonStr.match(/\[[\s\S]*\]/)
    if (arrMatch) jsonStr = arrMatch[0]
    return JSON.parse(jsonStr)
  } catch {
    return ['AI fraud analysis unavailable']
  }
}

/**
 * Document Q&A - ask questions about a specific document
 */
export async function geminiDocumentQA(question: string, documentText: string, documentData: any): Promise<string> {
  const prompt = `You are a procurement assistant. Answer this question about a document.

Question: ${question}

Document text (first 6000 chars): ${documentText.substring(0, 6000)}
Extracted data: ${JSON.stringify(documentData)}

Give a concise, specific answer. Reference specific amounts, dates, or line items when relevant.`

  return callGemini(prompt)
}