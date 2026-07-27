'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { Send, Bot, User, Loader2, FileText, RotateCcw, MessageSquare } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

interface Message {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  sources: string[]
  aiPowered?: boolean
  createdAt: string
}

const suggestedQuestions = [
  { text: 'Give me a summary of all uploaded documents' },
  { text: 'What is the total spend across all documents?' },
  { text: 'Which vendor has the lowest total billing?' },
  { text: 'Are there any risky or suspicious documents?' },
  { text: 'List all invoices with their amounts and vendors' },
  { text: 'Compare pricing across different vendors' },
]

export function ChatView() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionId] = useState(() => crypto.randomUUID())
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch(`/api/chat?sessionId=${sessionId}`)
      const data = await res.json()
      if (data.success && data.messages.length > 0) {
        setMessages(data.messages)
      }
    } catch { /* silent */ }
  }, [sessionId])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  // Auto-scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, loading])

  const sendMessage = async (text: string) => {
    if (!text.trim() || loading) return

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      sources: [],
      createdAt: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, userMessage])
    setInput('')
    setLoading(true)

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, sessionId }),
      })
      const data = await res.json()

      if (data.success) {
        const assistantMessage: Message = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: data.answer,
          sources: data.sources || [],
          aiPowered: data.aiPowered || false,
          createdAt: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, assistantMessage])
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'system',
            content: 'An error occurred. Please try again.',
            sources: [],
            createdAt: new Date().toISOString(),
          },
        ])
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'system',
          content: 'Connection failed. Please check the server.',
          sources: [],
          createdAt: new Date().toISOString(),
        },
      ])
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    sendMessage(input)
  }

  const handleSuggested = (q: string) => {
    setInput(q)
    sendMessage(q)
  }

  const clearChat = () => {
    setMessages([])
  }

  return (
    <div className="flex flex-col h-[calc(100vh-5rem)]">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10 border border-primary/20">
            <MessageSquare className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Procurement Assistant</h1>
            <p className="text-muted-foreground text-sm mt-0.5">
              Query your procurement data, documents, vendors, and risk reports
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <Button variant="ghost" size="sm" onClick={clearChat} className="gap-1.5 text-muted-foreground hover:text-foreground">
            <RotateCcw className="w-3.5 h-3.5" /> Clear Chat
          </Button>
        )}
      </div>

      {/* Chat Area */}
      <Card className="flex-1 flex flex-col overflow-hidden min-h-0">
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 min-h-0">
          <div className="max-w-3xl mx-auto space-y-5">
            {/* Welcome Message (when empty) */}
            {messages.length === 0 && !loading && (
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20 shrink-0">
                  <Bot className="w-5 h-5 text-primary" />
                </div>
                <div className="bg-muted/50 rounded-2xl rounded-tl-sm px-4 py-3 border border-border/50">
                  <p className="text-sm leading-relaxed">
                    Welcome to <strong>MarginGuard</strong>. You can search your uploaded documents,
                    analyze vendor data, review invoices, identify risks, and ask any procurement-related question.
                  </p>
                </div>
              </div>
            )}

            {/* Suggested Questions (when empty) */}
            {messages.length === 0 && !loading && (
              <div className="space-y-2 pl-12">
                <p className="text-xs text-muted-foreground mb-2">
                  Suggested queries:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {suggestedQuestions.map((q, i) => (
                    <button
                      key={i}
                      onClick={() => handleSuggested(q.text)}
                      className="text-left text-sm px-3.5 py-2.5 rounded-xl border border-border/50 hover:bg-muted/50 hover:border-primary/30 transition-all duration-200 group"
                    >
                      <span className="text-muted-foreground group-hover:text-foreground transition-colors">{q.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Messages */}
            {messages.map((msg) => (
              <div key={msg.id} className={`flex items-start gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                <div className={`p-2 rounded-xl shrink-0 ${
                  msg.role === 'user'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-primary/10 text-primary border border-primary/15'
                }`}>
                  {msg.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                </div>
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                  msg.role === 'user'
                    ? 'bg-primary text-primary-foreground rounded-tr-sm'
                    : msg.role === 'system'
                    ? 'bg-destructive/10 text-destructive border border-destructive/20 rounded-tl-sm'
                    : 'bg-muted/50 border border-border/50 rounded-tl-sm'
                }`}>
                  {/* Markdown rendered content */}
                  <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1 prose-headings:my-2 prose-ul:my-1 prose-ol:my-1 prose-li:my-0.5 prose-table:text-xs prose-blockquote:border-l-primary/50 prose-blockquote:not-italic prose-code:text-xs prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:before:content-none prose-code:after:content-none prose-strong:text-foreground prose-pre:bg-muted prose-pre:border prose-pre:border-border/50">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {msg.content}
                    </ReactMarkdown>
                  </div>

                  {/* Sources */}
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-3 pt-2 border-t border-border/30">
                      <p className="text-[10px] text-muted-foreground mb-1.5 flex items-center gap-1">
                        <FileText className="w-3 h-3" /> Sources
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {msg.sources.map((s, i) => (
                          <Badge key={i} variant="outline" className="text-[10px] font-mono">
                            {s}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {/* Typing Indicator */}
            {loading && (
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/15 shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="bg-muted/50 rounded-2xl rounded-tl-sm px-4 py-3 border border-border/50">
                  <div className="flex items-center gap-2.5">
                    <div className="flex gap-1">
                      <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                    <span className="text-sm text-muted-foreground">Processing</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Input Area */}
        <div className="border-t p-3 bg-background/50 backdrop-blur-sm">
          <form onSubmit={handleSubmit} className="flex items-center gap-2 max-w-3xl mx-auto">
            <Input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search vendors, invoices, contracts, risks..."
              className="flex-1 rounded-xl"
              disabled={loading}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleSubmit(e)
                }
              }}
            />
            <Button type="submit" size="icon" disabled={!input.trim() || loading} className="rounded-xl">
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </div>
      </Card>
    </div>
  )
}