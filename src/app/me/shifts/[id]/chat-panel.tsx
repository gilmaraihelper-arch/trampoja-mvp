'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { Send } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { sendMessageAction } from './chat-actions'

export interface ChatMessage {
  id: string
  senderId: string
  senderType: 'freelancer' | 'restaurant'
  body: string
  createdAt: string
}

export function ChatPanel({
  shiftId,
  meId,
  initialMessages,
}: {
  shiftId: string
  meId: string
  initialMessages: ChatMessage[]
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages)
  const [text, setText] = useState('')
  const [pending, startTransition] = useTransition()
  const listRef = useRef<HTMLDivElement>(null)

  // Poll for new messages every 5s
  useEffect(() => {
    let aborted = false
    async function tick() {
      try {
        const r = await fetch(`/api/shifts/${shiftId}/messages`, {
          cache: 'no-store',
        })
        if (!r.ok) return
        const data = (await r.json()) as { messages: ChatMessage[] }
        if (!aborted && data.messages) setMessages(data.messages)
      } catch {}
    }
    const interval = setInterval(tick, 5000)
    return () => {
      aborted = true
      clearInterval(interval)
    }
  }, [shiftId])

  // auto-scroll to bottom
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [messages.length])

  function send() {
    const body = text.trim()
    if (!body) return
    setText('')
    const fd = new FormData()
    fd.set('shiftId', shiftId)
    fd.set('body', body)
    startTransition(async () => {
      const res = await sendMessageAction(fd)
      if (res && res.ok) {
        // optimistic update
        setMessages((prev) => [
          ...prev,
          {
            id: `tmp_${Date.now()}`,
            senderId: meId,
            senderType: 'freelancer',
            body,
            createdAt: new Date().toISOString(),
          },
        ])
      }
    })
  }

  return (
    <div className="flex h-80 flex-col">
      <div
        ref={listRef}
        className="bg-muted/20 flex-1 space-y-2 overflow-y-auto rounded-md border p-3"
      >
        {messages.length === 0 ? (
          <p className="text-muted-foreground text-center text-sm">
            Nenhuma mensagem ainda. Mande a primeira para o restaurante.
          </p>
        ) : (
          messages.map((m) => {
            const mine = m.senderId === meId
            return (
              <div
                key={m.id}
                className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                    mine
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-background border'
                  }`}
                >
                  <p className="whitespace-pre-line">{m.body}</p>
                  <p
                    className={`mt-0.5 text-[10px] ${
                      mine
                        ? 'text-primary-foreground/70'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {new Date(m.createdAt).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
              </div>
            )
          })
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
        className="mt-2 flex gap-2"
      >
        <input
          className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-9 w-full rounded-md border px-3 py-1 text-sm shadow-sm focus-visible:ring-1 focus-visible:outline-none"
          placeholder="Escreve uma mensagem..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={pending}
          maxLength={1000}
        />
        <Button type="submit" size="icon" disabled={pending || !text.trim()}>
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  )
}
