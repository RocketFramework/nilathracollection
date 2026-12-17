'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import WhatsAppMessageBody from '@/components/whatsapp/WhatsAppMessageBody';
import Link from 'next/link';
import {
  MessageCircle,
  Send,
  RefreshCw,
  ArrowLeft,
  Sparkles,
  Clock,
  CheckCheck,
  Search,
  ExternalLink,
  Loader2,
  AlertCircle,
  Bot,
} from 'lucide-react';
import { WhatsAppConversationDTO } from '@/dtos/whatsapp-chat.dto';
import {
  listWhatsAppConversationsAction,
  sendWhatsAppLiveMessageAction,
} from '@/actions/whatsapp-chat.actions';

interface Props {
  initialConversations: WhatsAppConversationDTO[];
  initialError: string | null;
}

function formatChatTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function WhatsAppLiveChatClient({
  initialConversations,
  initialError,
}: Props) {
  const [conversations, setConversations] = useState<WhatsAppConversationDTO[]>(initialConversations);
  const [selectedPhone, setSelectedPhone] = useState<string>(
    initialConversations[0]?.phoneDigits || ''
  );
  // On mobile, start on conversation list unless user taps a chat
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [search, setSearch] = useState('');
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(initialError);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const refreshConversations = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await listWhatsAppConversationsAction();
      if (res.success) {
        setConversations(res.conversations);
        setSelectedPhone((prev) => {
          if (prev && res.conversations.some((c) => c.phoneDigits === prev)) return prev;
          return res.conversations[0]?.phoneDigits || '';
        });
      } else if (!silent) {
        setErrorBanner(res.error || 'Could not refresh WhatsApp chats.');
      }
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  // Poll every 15 seconds so incoming WhatsApp messages pop in live on phone or desktop
  useEffect(() => {
    const timer = setInterval(() => {
      refreshConversations(true);
    }, 15000);
    return () => clearInterval(timer);
  }, [refreshConversations]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.contactName.toLowerCase().includes(q) ||
        c.displayPhone.toLowerCase().includes(q) ||
        (c.matchedTourLabel || '').toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q)
    );
  }, [conversations, search]);

  const activeChat = useMemo(
    () => conversations.find((c) => c.phoneDigits === selectedPhone) || null,
    [conversations, selectedPhone]
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChat?.phoneDigits, activeChat?.messages.length]);

  const handleSelectChat = (phoneDigits: string) => {
    setSelectedPhone(phoneDigits);
    setMobileShowChat(true);
    setErrorBanner(null);
  };

  const handleSend = async (overrideText?: string, resolveDraftId?: string | null) => {
    if (!activeChat) return;
    const text = (overrideText !== undefined ? overrideText : messageText).trim();
    if (!text) return;

    setSending(true);
    setErrorBanner(null);
    try {
      const res = await sendWhatsAppLiveMessageAction({
        toPhone: activeChat.phoneDigits,
        bodyText: text,
        contactName: activeChat.contactName,
        resolveDraftId: resolveDraftId ?? activeChat.latestPendingDraft?.id ?? null,
      });

      if (!res.success) {
        setErrorBanner(res.error || 'Failed to send WhatsApp message.');
        return;
      }

      if (overrideText === undefined) {
        setMessageText('');
      }
      await refreshConversations(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="h-[calc(100vh-7.5rem)] min-h-[540px] flex flex-col bg-white rounded-2xl border border-[#E5E7EB] shadow-sm overflow-hidden">
      {/* Top Bar */}
      <div className="bg-[#0F2421] text-white px-4 py-3 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-green-500/20 border border-green-400/40 flex items-center justify-center shrink-0">
            <MessageCircle size={17} className="text-green-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-wide truncate">
              Nilathra WhatsApp Live Chat
            </h1>
            <p className="text-[11px] text-white/70 font-mono truncate">
              +94 77 727 8282 · Synced with Rohan AI SPOC
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/admin/ai-workforce"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-[#E8C868] transition-colors"
          >
            <Bot size={13} /> Rohan AI Queue
          </Link>
          <button
            type="button"
            onClick={() => refreshConversations(false)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors"
            title="Refresh chats"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {errorBanner && (
        <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-800 text-xs flex items-center gap-2 shrink-0">
          <AlertCircle size={14} className="shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Split Pane: Contact List + Live Chat */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar: Conversations List */}
        <div
          className={`w-full md:w-80 lg:w-96 border-r border-neutral-200 flex flex-col bg-white shrink-0 ${
            mobileShowChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-3 border-b border-neutral-100">
            <div className="relative">
              <Search size={14} className="text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search guest, phone, or tour..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-100 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100">
            {filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500 space-y-2">
                <MessageCircle size={28} className="mx-auto text-neutral-300" />
                <p className="font-semibold text-neutral-700">No WhatsApp chats yet</p>
                <p>When a guest messages +94 77 727 8282, their conversation will appear here live.</p>
              </div>
            ) : (
              filteredConversations.map((c) => {
                const isSelected = c.phoneDigits === activeChat?.phoneDigits;
                return (
                  <button
                    key={c.phoneDigits}
                    type="button"
                    onClick={() => handleSelectChat(c.phoneDigits)}
                    className={`w-full text-left px-4 py-3.5 transition-colors flex items-start gap-3 ${
                      isSelected ? 'bg-emerald-50/80' : 'hover:bg-neutral-50'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full bg-[#0F2421] text-[#E8C868] flex items-center justify-center font-bold text-xs shrink-0">
                      {c.contactName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-neutral-900 truncate">
                          {c.contactName}
                        </span>
                        <span className="text-[10px] text-neutral-400 shrink-0">
                          {formatChatTime(c.lastMessageAt)}
                        </span>
                      </div>
                      <div className="text-[10px] text-neutral-500 font-mono truncate">
                        {c.displayPhone}
                        {c.matchedTourLabel ? ` · ${c.matchedTourLabel}` : ''}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <p className="text-xs text-neutral-600 truncate">
                          {c.lastMessageText || '(No messages)'}
                        </p>
                        {c.pendingCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-green-600 text-white text-[10px] font-bold shrink-0">
                            {c.pendingCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Active WhatsApp Thread */}
        <div
          className={`flex-1 flex flex-col min-w-0 bg-[#EFEAE2] ${
            mobileShowChat ? 'flex' : 'hidden md:flex'
          }`}
        >
          {!activeChat ? (
            <div className="flex-1 flex flex-col items-center justify-center text-neutral-500 p-8 text-center space-y-2">
              <MessageCircle size={36} className="text-neutral-400" />
              <p className="text-sm font-semibold text-neutral-700">
                Select a conversation to reply live as +94 77 727 8282
              </p>
            </div>
          ) : (
            <>
              {/* Active Contact Header */}
              <div className="bg-white border-b border-neutral-200 px-4 py-2.5 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="md:hidden p-1.5 -ml-1 rounded-lg hover:bg-neutral-100 text-neutral-700"
                    aria-label="Back to chats"
                  >
                    <ArrowLeft size={18} />
                  </button>
                  <div className="w-9 h-9 rounded-full bg-[#0F2421] text-[#E8C868] flex items-center justify-center font-bold text-xs shrink-0">
                    {activeChat.contactName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-neutral-900 truncate">
                      {activeChat.contactName}
                    </div>
                    <div className="text-[11px] text-neutral-500 font-mono truncate">
                      {activeChat.displayPhone}
                      {activeChat.matchedTourLabel ? ` · ${activeChat.matchedTourLabel}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                      activeChat.windowOpen24h
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    <Clock size={10} />
                    {activeChat.windowOpen24h ? '24h Reply Window Open' : '24h Window Closed'}
                  </span>
                  {activeChat.matchedTourId && (
                    <Link
                      href={`/admin-new?tourId=${activeChat.matchedTourId}&track=basic&step=ai-builder`}
                      target="_blank"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-bold hover:bg-emerald-100"
                    >
                      Tour <ExternalLink size={11} />
                    </Link>
                  )}
                </div>
              </div>

              {/* Chat Bubbles */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5">
                {activeChat.messages.map((m) => {
                  const isOut = m.direction === 'outbound';
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 shadow-xs space-y-1 ${
                          isOut
                            ? 'bg-[#D9FDD3] text-neutral-900 rounded-tr-sm'
                            : 'bg-white text-neutral-900 rounded-tl-sm'
                        }`}
                      >
                        <div className="text-[10px] font-bold text-neutral-500">
                          {isOut ? m.senderLabel : activeChat.contactName}
                        </div>
                        <WhatsAppMessageBody
                          text={m.text}
                          fallbackText=""
                          textClassName="text-xs sm:text-[13px] whitespace-pre-wrap leading-relaxed"
                        />
                        <div className="flex items-center justify-end gap-1 text-[10px] text-neutral-500">
                          <span>{formatChatTime(m.timestamp)}</span>
                          {isOut && <CheckCheck size={12} className="text-sky-600" />}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              {/* Rohan AI Co-Pilot Draft Suggestion Bar (if pending) */}
              {activeChat.latestPendingDraft && activeChat.latestPendingDraft.text && (
                <div className="bg-amber-50 border-t border-amber-200 px-4 py-2.5 space-y-1.5 shrink-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-900">
                      <Sparkles size={12} className="text-amber-600" />
                      Rohan&apos;s Suggested Reply
                      {activeChat.latestPendingDraft.detectedIntent
                        ? ` · ${activeChat.latestPendingDraft.detectedIntent}`
                        : ''}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setMessageText(activeChat.latestPendingDraft!.text)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 text-[11px] font-bold hover:bg-amber-100"
                      >
                        Edit in Box
                      </button>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() =>
                          handleSend(
                            activeChat.latestPendingDraft!.text,
                            activeChat.latestPendingDraft!.id
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-green-600 hover:bg-green-700 text-white text-[11px] font-bold disabled:opacity-50"
                      >
                        {sending ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />}
                        Send Rohan&apos;s Reply
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-amber-950/90 line-clamp-2">
                    {activeChat.latestPendingDraft.text}
                  </p>
                </div>
              )}

              {/* Bottom Composer */}
              <div className="bg-[#F0F2F5] border-t border-neutral-200 p-3 flex items-end gap-2 shrink-0">
                <textarea
                  rows={1}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder={
                    activeChat.windowOpen24h
                      ? `Reply to ${activeChat.contactName} as +94 77 727 8282...`
                      : '24h window closed — customer must message first (or reply via email)'
                  }
                  className="flex-1 px-3.5 py-2.5 rounded-2xl bg-white border border-neutral-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-600/30 resize-none max-h-32"
                />
                <button
                  type="button"
                  disabled={sending || !messageText.trim()}
                  onClick={() => handleSend()}
                  className="w-10 h-10 rounded-full bg-green-600 hover:bg-green-700 text-white flex items-center justify-center shrink-0 shadow-sm disabled:opacity-40 transition-colors"
                  aria-label="Send WhatsApp message"
                >
                  {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
