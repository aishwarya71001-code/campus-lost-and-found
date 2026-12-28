import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Bot, Loader2, Send, Trash2, User as UserIcon } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { ChatMessageRecord } from '../shared/constants.ts';
import type { AppRoute } from './Layout.tsx';

const STARTER_PROMPTS = [
  'Did anyone find black earbuds or a bottle?',
  'How do I claim an item and get a handover code?',
  'Which campus areas currently have active reports?',
  'How does AI Smart Matching work?',
];

export function AssistantPanel({
  onNavigate,
  onSelectItem,
  compact = false,
}: {
  onNavigate: (route: AppRoute) => void;
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
  compact?: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState<'gemini' | 'similarity_fallback' | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ messages: ChatMessageRecord[] }>('/api/assistant/history', {
      requireAuthToken: true,
    })
      .then((res) => {
        if (active) setMessages(res.messages);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load chat history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  async function sendMessage(text: string) {
    const clean = text.trim();
    if (!clean || sending) return;
    setError(null);
    setSending(true);
    setInput('');
    try {
      const res = await apiRequest<{
        userMessage: ChatMessageRecord;
        assistantMessage: ChatMessageRecord;
        method: 'gemini' | 'similarity_fallback';
      }>('/api/assistant/chat', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({ message: clean }),
      });
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setMethod(res.method);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach CampusFind Assistant.');
      setInput(clean);
    } finally {
      setSending(false);
    }
  }

  async function clearHistory() {
    if (sending) return;
    try {
      await apiRequest('/api/assistant/history', {
        method: 'DELETE',
        requireAuthToken: true,
      });
      setMessages([]);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clear chat history.');
    }
  }

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#0F172A]">CampusFind Assistant</span>
            <span className="text-[11px] text-[#64748B]">
              · {method === 'similarity_fallback' ? 'Local guide mode' : 'DB-grounded Gemini AI'}
            </span>
          </div>
          {!compact && (
            <p className="text-[11.5px] text-[#64748B]">
              Retrieves strictly from live CampusFind records — never invents reports.
            </p>
          )}
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={clearHistory}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {loading ? (
          <div className="flex h-40 items-center justify-center">
            <div className="flex items-center gap-2 text-xs text-[#64748B]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0284C7]" />
              <span>Loading conversation...</span>
            </div>
          </div>
        ) : messages.length === 0 ? (
          <div className="space-y-4 py-3">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F172A] text-[#38BDF8]">
                <Bot className="h-4 w-4" />
              </div>
              <div className="space-y-1 text-sm text-[#334155]">
                <p className="font-semibold text-[#0F172A]">Hello! I&apos;m CampusFind Assistant.</p>
                <p className="text-xs leading-relaxed text-[#64748B]">
                  Ask me about real lost or found items in the database, how AI matching works, or how to verify a claim handover code.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                Try asking
              </p>
              <div className={`grid gap-1.5 ${compact ? 'grid-cols-1' : 'sm:grid-cols-2'}`}>
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-left text-xs font-medium text-[#334155] transition-colors hover:border-[#0284C7] hover:bg-[#F0F9FF] hover:text-[#0369A1]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {m.role === 'assistant' && (
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0F172A] text-[#38BDF8]">
                  <Bot className="h-3.5 w-3.5" />
                </div>
              )}

              <div
                className={`max-w-[85%] space-y-2 rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#0F172A] text-white'
                    : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#1E293B]'
                }`}
              >
                <p className="whitespace-pre-wrap text-[13px]">{m.content}</p>

                {m.referencedItems && m.referencedItems.length > 0 && (
                  <div className="space-y-1 border-t border-[#E2E8F0] pt-2">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Matching database reports
                    </p>
                    <div className="space-y-1">
                      {m.referencedItems.map((ref) => (
                        <button
                          key={`${ref.itemType}-${ref.id}`}
                          type="button"
                          onClick={() => onSelectItem(ref.itemType, ref.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-left text-xs transition-colors hover:border-[#0284C7]"
                        >
                          <div className="min-w-0 truncate">
                            <span
                              className={`mr-1.5 text-[10px] font-bold uppercase ${
                                ref.itemType === 'lost' ? 'text-[#B91C1C]' : 'text-[#15803D]'
                              }`}
                            >
                              {ref.itemType}
                            </span>
                            <span className="font-semibold text-[#0F172A]">
                              {ref.title}
                            </span>
                            <span className="ml-1.5 text-[11px] text-[#64748B]">
                              · {ref.location}
                            </span>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {m.suggestedLinks && m.suggestedLinks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {m.suggestedLinks.map((lnk) => (
                      <button
                        key={`${lnk.route}-${lnk.label}`}
                        type="button"
                        onClick={() => onNavigate(lnk.route as AppRoute)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#BAE6FD] bg-white px-2 py-1 text-[11px] font-semibold text-[#0369A1] transition-colors hover:bg-[#F0F9FF]"
                      >
                        <span>{lnk.label}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {m.role === 'user' && (
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E0F2FE] text-[#0284C7]">
                  <UserIcon className="h-3.5 w-3.5" />
                </div>
              )}
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0F172A] text-[#38BDF8]">
              <Bot className="h-3.5 w-3.5" />
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-xs text-[#64748B] flex items-center gap-2">
              <Loader2 className="h-3 w-3 animate-spin text-[#0284C7]" />
              <span>Checking live CampusFind records...</span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div className="mx-4 mb-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="flex items-center gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] p-3 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about reports, matching, claims, or campus zones..."
          className="h-9 flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs text-[#0F172A] outline-none placeholder:text-[#94A3B8] focus:border-[#0284C7]"
          disabled={sending}
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
}
