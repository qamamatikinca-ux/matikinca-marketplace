"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import LoadLinkIcon from "@/components/LoadLinkIcon";

type Message = { id: number; mine: boolean; body: string; created_at: string };
type Conversation = {
  id: string | null;
  business: string;
  name: string;
  blocked: boolean;
  can_send: boolean;
  messages: Message[];
};
type Props = { provider?: string; thread?: string; onBack: () => void };
export default function ServiceConversation({ provider, thread, onBack }: Props) {
  const { darkMode } = useLoadLinkTheme();
  const [verifiedProvider,setVerifiedProvider]=useState<string>("");
  const [chat, setChat] = useState<Conversation | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState<Message[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const request = useRef<{ key: string; body: string } | null>(null);
  const lastId = useRef(0);
  const threadId = useRef(thread);
  const scroller = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const seq = useRef(0);
  const oldest = useRef<number | null>(null);

  useEffect(()=>{let active=true;setVerifiedProvider("");if(chat?.id)void supabase.rpc("loadlink_service_thread_profile",{p_thread:chat.id}).then(({data})=>{if(active&&typeof data==="string")setVerifiedProvider(data)});return()=>{active=false}},[chat?.id]);
  const load = useCallback(
    async (action: "read" | "send" | "block" | "older" = "read", value?: boolean) => {
      if (lock.current) return;
      const write = action !== "read";
      const run = ++seq.current;
      if (write) {
        lock.current = true;
        setBusy(true);
      }
      try {
        const { data, error: problem } = await supabase
          .rpc("loadlink_service_conversation", {
            p_thread: threadId.current || null,
            p_provider: threadId.current ? null : provider,
            p_body: action === "send" ? request.current?.body : null,
            p_request: action === "send" ? request.current?.key : null,
            p_before: action === "older" ? oldest.current : null,
            p_block: action === "block" ? value : null,
          })
          .abortSignal(AbortSignal.timeout(15000));
        if (seq.current !== run) return;
        if (problem || !data)
          throw Error(
            problem?.code === "P0001" || problem?.code === "42501"
              ? problem.message
              : "Couldn’t load the conversation. Please try again.",
          );
        const next = data as Conversation;
        if (action === "older") {
          setOlder((prev) => [...next.messages, ...prev]);
          setHasOlder(next.messages.length === 50);
          oldest.current = next.messages[0]?.id || oldest.current;
          return;
        }
        if (next.id && !threadId.current) {
          threadId.current = next.id;
          window.history.replaceState({}, "", "/messages?serviceThread=" + next.id);
        }
        if (action === "send") {
          setDraft("");
          request.current = null;
        }
        const latest = next.messages.at(-1)?.id || 0;
        if (!oldest.current || (latest !== lastId.current && next.messages.length === 50)) {
          setOlder([]);
          setHasOlder(next.messages.length === 50);
          oldest.current = next.messages[0]?.id || null;
        }
        setChat(next);
        setError("");
        if (latest !== lastId.current) {
          lastId.current = latest;
          window.dispatchEvent(new Event("loadlink-service-inbox"));
          window.dispatchEvent(new Event("loadlink-chat-unread-updated"));
          requestAnimationFrame(() => {
            const box = scroller.current;
            if (box) box.scrollTop = box.scrollHeight;
          });
        }
      } catch (err) {
        if (seq.current === run)
          setError(err instanceof Error ? err.message : "Couldn’t load messages. Please try again.");
      } finally {
        if (write) {
          lock.current = false;
          setBusy(false);
        }
      }
    },
    [provider],
  );
  useEffect(() => {
    const guard = seq;
    const initial = window.setTimeout(() => void load(), 0);
    const refresh = () => {
      if (!document.hidden && threadId.current) void load();
    };
    const timer = setInterval(refresh, 9000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      guard.current++;
      clearTimeout(initial);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);
  function send(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || lock.current || !chat?.can_send) return;
    if (request.current?.body !== draft.trim())
      request.current = { key: crypto.randomUUID(), body: draft.trim() };
    void load("send");
  }
  return (
    <div
      className={
        "flex min-h-0 flex-1 flex-col " + (darkMode ? "bg-[#101010] text-white" : "bg-white text-black")
      }
    >
      <div className="flex items-center gap-3 border-b border-current/10 p-3">
        <button
          type="button"
          aria-label="Back to inbox"
          onClick={onBack}
          className="flex size-11 shrink-0 items-center justify-center rounded-full border border-current/15"
        >
          <LoadLinkIcon name="chevronLeft" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-bold">{chat?.name || "Service enquiry"}</h2>
          <p className="truncate text-xs opacity-70">
            {verifiedProvider?<Link href={"/services?provider="+verifiedProvider} className="font-semibold text-[#b58a2e] underline">✓ Verified service provider</Link>:chat?.name === chat?.business ? "Service enquiry" : chat?.business}
          </p>
        </div>
        {chat?.id ? (
          <button
            type="button"
            disabled={busy}
            className="min-h-11 px-2 text-xs font-semibold underline"
            onClick={() => void load("block", !chat.blocked)}
          >
            {chat.blocked ? "Unblock" : "Block"}
          </button>
        ) : null}
      </div>
      {error ? (
        <div role="alert" className="m-3 rounded-lg border border-red-500/40 p-3 text-sm">
          {error}{" "}
          <button className="font-bold underline" onClick={() => void load()}>
            Retry
          </button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" ref={scroller}>
        {hasOlder ? (
          <button
            disabled={busy}
            className="block min-h-11 text-sm underline"
            onClick={() => void load("older")}
          >
            Earlier messages
          </button>
        ) : null}
        {!chat && !error ? <p>Loading conversation…</p> : null}
        {chat && !chat.messages.length && chat.can_send ? (
          <div className="mx-auto max-w-sm py-5 text-center text-sm">
            <strong>What do you need?</strong>
            <p className="mt-2 leading-6 opacity-75">
              Ask about rates, availability or your route. The business will see your profile name when you
              send a message.
            </p>
          </div>
        ) : null}
        {[...older, ...(chat?.messages || [])].map((m) => (
          <div
            key={m.id}
            className={
              "w-fit max-w-[85%] rounded-2xl px-4 py-3 text-sm " +
              (m.mine ? "ml-auto bg-[#f6b800] text-black" : "border border-current/15")
            }
          >
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
            <time dateTime={m.created_at} className="mt-1 block text-[10px] opacity-70">
              {new Date(m.created_at).toLocaleString("en-ZA", { dateStyle: "short", timeStyle: "short" })}
            </time>
          </div>
        ))}
      </div>
      {chat?.can_send ? (
        <form onSubmit={send} className="flex gap-2 border-t border-current/15 p-3">
          <input
            aria-label="Message"
            disabled={busy}
            placeholder="Write a message"
            maxLength={2000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-current/20 bg-transparent px-3 text-base"
          />
          <button
            disabled={busy || !draft.trim()}
            className="flex min-h-12 items-center gap-2 rounded-xl bg-[#f6b800] px-4 text-sm font-bold text-black disabled:opacity-50"
          >
            <LoadLinkIcon name="send" size={16} />
            Send
          </button>
        </form>
      ) : chat ? (
        <p className="p-4 text-sm">
          {chat.blocked ? "You blocked this conversation." : "This conversation is closed to new messages."}{" "}
          <Link className="underline" href="/services">
            Browse services
          </Link>
        </p>
      ) : null}
    </div>
  );
}

