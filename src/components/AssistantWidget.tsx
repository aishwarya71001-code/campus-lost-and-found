import React, { useState } from 'react';
import { Bot, MessageSquare, X } from 'lucide-react';
import { AssistantPanel } from './AssistantPanel.tsx';
import type { AppRoute } from './Layout.tsx';

export function AssistantWidget({
  onNavigate,
  onSelectItem,
}: {
  onNavigate: (route: AppRoute) => void;
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="fixed bottom-5 right-5 z-30">
      {open ? (
        <div className="flex h-[510px] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl shadow-[#0F172A]/20">
          <div className="flex items-center justify-between bg-[#0F172A] px-4 py-3 text-white shrink-0">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-[#38BDF8]" />
              <span className="text-sm font-semibold">CampusFind Assistant</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onNavigate('assistant');
                }}
                className="rounded px-2 py-1 text-[11px] font-medium text-[#38BDF8] transition-colors hover:bg-[#1E293B] hover:text-white"
              >
                Full View
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close CampusFind Assistant"
                className="rounded p-1 text-[#94A3B8] transition-colors hover:bg-[#1E293B] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1">
            <AssistantPanel
              compact
              onNavigate={(route) => {
                setOpen(false);
                onNavigate(route);
              }}
              onSelectItem={(type, id) => {
                setOpen(false);
                onSelectItem(type, id);
              }}
            />
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open CampusFind Assistant"
          className="inline-flex items-center gap-2 rounded-full bg-[#0F172A] px-4 py-3 text-xs font-semibold text-white shadow-lg shadow-[#0F172A]/25 transition-colors hover:bg-[#0284C7]"
        >
          <MessageSquare className="h-4 w-4 text-[#38BDF8]" />
          <span>Ask Assistant</span>
        </button>
      )}
    </div>
  );
}

export function AssistantPage({
  onNavigate,
  onSelectItem,
}: {
  onNavigate: (route: AppRoute) => void;
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
}) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-[#64748B]">
        Ask questions about real lost and found reports, smart matching, claim verification, or campus zones. Every item link comes directly from the live database.
      </p>
      <div className="h-[calc(100vh-12.5rem)] min-h-[500px] overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <AssistantPanel onNavigate={onNavigate} onSelectItem={onSelectItem} />
      </div>
    </div>
  );
}
