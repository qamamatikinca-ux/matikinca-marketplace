"use client";
import IdentityRequirementPanel from "@/components/IdentityRequirementPanel";
import {getMyIdentityAccess,identityLevelReady,type IdentityAccess} from "@/lib/identityAccess";

import { conversationStarters, type PostContext } from "@/lib/conversationStarters";

import LoadLinkImage from "@/components/LoadLinkImage";

import LoadLinkIcon from "@/components/LoadLinkIcon";

import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChangeEvent,
  FormEvent,
  KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import HomeLogoLink from "@/components/HomeLogoLink";
import JobTimingToast from "@/components/JobTimingToast";
import SiteMenu from "@/components/SiteMenu";
import LoadLinkThemeToggle from "@/components/LoadLinkThemeToggle";
import LogisticsMessageTools, { type QuoteAutofillDefaults, type QuoteVehicleOption, type StructuredQuote } from "@/components/LogisticsMessageTools";
import JobConversationStatusDialog from "@/components/JobConversationStatusDialog";
import DriverMessagesInbox from "@/components/DriverMessagesInbox";
import ServiceConversation from "@/components/ServiceConversation";
import type { ServiceInboxRow } from "@/lib/serviceProviders";
import { useLoadLinkAccount } from "@/lib/loadLinkAccountStore";
import RecruitmentConversation from "@/components/RecruitmentConversation";
import {loadRecruitmentInbox,type RecruitmentInboxRow} from "@/lib/recruitmentInbox";
import LoadLinkApplicationCard from "@/components/LoadLinkApplicationCard";
import { readPendingApplication, clearPendingApplication, type LoadLinkApplication } from "@/lib/loadlinkApplication";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import { currentRelativePath, isAuthenticatedUser, loginHref } from "@/lib/auth";
import { getBuyerKey, getBuyerKeys, getOwnerKeys } from "@/lib/chatKeys";
import { readInboxSnapshot, writeInboxSnapshot, readMessageSnapshot, writeMessageSnapshot } from "@/lib/chatSessionSnapshots";
import { recordUserActivity, syncAccountState } from "@/lib/accountState";
import { errorMessage, getFreshAuthenticatedUser } from "@/lib/reliableSupabase";
import {
  DEFAULT_MESSAGE_PRIVACY,
  profileRowToMessagePrivacy,
  readMessagePrivacy,
  type MessagePrivacyPreferences,
  writeMessagePrivacy,
} from "@/lib/messagePrivacy";
import styles from "./messages.module.css";
import { useChatCalls } from "@/components/calls/useChatCalls";
import ChatCallCard from "@/components/calls/ChatCallCard";
import { mergeChatTimeline } from "@/lib/callHistory";

type Role = "buyer" | "owner";

type ConversationRow = {
  id: string;
  listing_id: string;
  listing_title: string;
  other_name: string;
  other_phone: string | null;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number | string | null;
  other_last_seen: string | null;
  other_typing: boolean | null;
  average_reply_minutes: number | null;
  last_message_has_attachment: boolean | null;
  other_photo: string | null;
  messages_used_today: number | string | null;
  daily_message_limit: number | string | null;
  is_pro: boolean | null;
  archived?: boolean | null;
  request_status?: "pending" | "accepted" | "declined" | null;
};

type Conversation = ConversationRow & {
  accessKey: string;
  role: Role;
  unreadCount: number;
};

type QuoteBranding = { name: string; logo: string | null };
type QuotePayload = StructuredQuote & {
  status?: "pending" | "accepted" | "declined";
  listing_title?: string;
  dealership_name?: string;
  dealership_logo?: string | null;
};

type ChatMessage = {
  id: string;
  sender_role: Role;
  body: string;
  created_at: string;
  attachment_id: string | null;
  file_name: string | null;
  file_type: string | null;
  file_size: number | null;
  edited_at?: string | null;
  deleted_at?: string | null;
  message_kind?: "text" | "quote" | "application" | "system" | null;
  structured_payload?: QuotePayload | Record<string, unknown> | null;
};

type AttachmentPayload = {
  file_name: string;
  file_type: string;
  file_size: number;
  file_base64: string;
};

type BlockState = {
  blocked_by_me: boolean;
  blocked_by_other: boolean;
};

type WaveformBar = {
  height: number;
};

const ACCEPTED_FILE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "audio/mpeg",
  "audio/mp4",
  "audio/webm",
  "audio/ogg",
  "audio/wav",
  "audio/x-m4a",
];

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const CHAT_ARCHIVE_STORAGE_KEY = "loadlink-archived-conversations-v1";

function readLocalArchivedIds() {
  if (typeof window === "undefined") return new Set<string>();
  try {
    const parsed = JSON.parse(window.localStorage.getItem(CHAT_ARCHIVE_STORAGE_KEY) || "[]");
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set<string>();
  }
}

function writeLocalArchivedIds(ids: Set<string>) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CHAT_ARCHIVE_STORAGE_KEY, JSON.stringify(Array.from(ids)));
}

function defaultWaveformBars(count = 42): WaveformBar[] {
  return Array.from({ length: count }, (_, index) => ({
    height: 20 + ((index * 17 + index * index * 7) % 72),
  }));
}

async function audioWaveform(blob: Blob, count = 42): Promise<WaveformBar[]> {
  const AudioContextClass = window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return defaultWaveformBars(count);

  const context = new AudioContextClass();
  try {
    const buffer = await context.decodeAudioData(await blob.arrayBuffer());
    const samples = buffer.getChannelData(0);
    const segment = Math.max(1, Math.floor(samples.length / count));
    const values = Array.from({ length: count }, (_, index) => {
      const start = index * segment;
      const end = Math.min(samples.length, start + segment);
      let peak = 0;
      for (let sample = start; sample < end; sample += Math.max(1, Math.floor(segment / 80))) {
        peak = Math.max(peak, Math.abs(samples[sample] || 0));
      }
      return peak;
    });
    const max = Math.max(...values, 0.01);
    return values.map((value) => ({ height: 18 + Math.round((value / max) * 78) }));
  } catch {
    return defaultWaveformBars(count);
  } finally {
    void context.close().catch(() => undefined);
  }
}

function timeLabel(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function toCount(value: number | string | null | undefined) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatClock(value: string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-ZA", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatConversationDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return formatClock(value);
  return new Intl.DateTimeFormat("en-ZA", {
    day: "2-digit",
    month: "short",
  }).format(date);
}

function activityText(conversation: Conversation, now = Date.now()) {
  if (conversation.other_typing) return "Typing…";
  if (!conversation.other_last_seen) return "Activity status unavailable";

  const timestamp = new Date(conversation.other_last_seen).getTime();
  if (!Number.isFinite(timestamp)) return "Activity status unavailable";
  const difference = Math.max(0, now - timestamp);
  if (difference < 120_000) return "Active in messages";
  if (difference < 3_600_000)
    return `Active in messages ${Math.max(1, Math.round(difference / 60_000))} min ago`;
  if (difference < 86_400_000)
    return `Active in messages ${Math.max(1, Math.round(difference / 3_600_000))} hr ago`;

  return `Last active ${new Intl.DateTimeFormat("en-ZA", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(conversation.other_last_seen))}`;
}

function isRecentlyActive(value: string | null, now = Date.now()) {
  if (!value) return false;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) && Math.max(0, now - timestamp) < 60_000;
}

function replyText(minutes: number | null) {
  if (!minutes || minutes < 1)
    return "Reply time will appear after a few responses";
  if (minutes <= 5) return "Usually replies within a few minutes";
  if (minutes < 60) return `Usually replies within about ${minutes} min`;
  if (minutes < 1440)
    return `Usually replies within about ${Math.max(1, Math.round(minutes / 60))} hr`;
  return `Usually replies within about ${Math.max(1, Math.round(minutes / 1440))} day${minutes >= 2880 ? "s" : ""}`;
}

function recordingTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function fileToBase64(file: File, onProgress?: (progress: number) => void) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The selected file could not be read."));
    reader.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 68));
    };
    reader.onload = () => {
      onProgress?.(72);
      const result = String(reader.result || "");
      resolve(result.includes(",") ? result.split(",")[1] : result);
    };
    reader.readAsDataURL(file);
  });
}

function base64ToBlob(base64: string, mimeType: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mimeType || "application/octet-stream" });
}

function normaliseAttachmentType(file: File) {
  const supplied = file.type.toLowerCase().split(";")[0].trim();
  if (supplied === "image/jpg") return "image/jpeg";
  if (ACCEPTED_FILE_TYPES.includes(supplied)) return supplied;
  const name = file.name.toLowerCase();
  if (/\.jpe?g$/.test(name)) return "image/jpeg";
  if (/\.png$/.test(name)) return "image/png";
  if (/\.webp$/.test(name)) return "image/webp";
  if (/\.pdf$/.test(name)) return "application/pdf";
  if (/\.doc$/.test(name)) return "application/msword";
  if (/\.docx$/.test(name)) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (/\.xls$/.test(name)) return "application/vnd.ms-excel";
  if (/\.xlsx$/.test(name)) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (/\.txt$/.test(name)) return "text/plain";
  if (/\.m4a$/.test(name)) return "audio/mp4";
  if (/\.mp3$/.test(name)) return "audio/mpeg";
  if (/\.ogg$/.test(name)) return "audio/ogg";
  if (/\.wav$/.test(name)) return "audio/wav";
  if (/\.webm$/.test(name)) return supplied.startsWith("audio/") ? supplied : "audio/webm";
  return supplied;
}

function cleanError(error: unknown, fallback: string) {
  const message = errorMessage(error, fallback);
  if (/ACCOUNT_ACCESS_RESTRICTED|account access is restricted|blocked|suspended/i.test(message)) {
    return "This account is blocked or suspended and cannot send messages.";
  }
  if (/CURRENT_NDA_ACCEPTANCE_REQUIRED|NO_ACTIVE_AGREEMENT|platform access/i.test(message)) {
    return "An outdated access restriction is still active. Run the supplied LoadLink Supabase repair SQL once.";
  }
  if (/row level security|permission denied|violates row-level security/i.test(message)) {
    return "Messaging permissions need the supplied LoadLink Supabase repair SQL.";
  }
  if (/function|schema cache|does not exist/i.test(message)) {
    return "Messaging needs the supplied LoadLink Supabase repair SQL, then a refresh.";
  }
  if (/daily message limit|50 free messages|message limit/i.test(message)) {
    return "You have used today’s 50 free messages. Upgrade to Pro to keep messaging today.";
  }
  if (/jwt|session|unauthorized|401/i.test(message)) {
    return "Your sign-in session expired. Sign in again and your conversation will remain available.";
  }
  if (/load failed|failed to fetch|fetch|network|timeout|connection|networkerror|offline/i.test(message))
    return "Connection interrupted. Check your signal and try again.";
  return message || fallback;
}

/** Read-only chat requests may be retried; never retry sending messages or uploads. */
function transientChatReadError(error: unknown) {
  const detail = errorMessage(error, "");
  return /load failed|failed to fetch|fetch|network|timeout|connection|networkerror|offline|abort/i.test(detail);
}

async function reliableChatRead<T extends { error?: { message?: string } | null }>(read: () => PromiseLike<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await read();
      if (!result.error || !transientChatReadError(result.error) || attempt === 1) return result;
      lastError = result.error;
    } catch (error) {
      if (!transientChatReadError(error) || attempt === 1) throw error;
      lastError = error;
    }
    await new Promise<void>((resolve) => window.setTimeout(resolve, 260 * (attempt + 1)));
  }
  throw lastError || new Error("Chat connection unavailable.");
}

type QuoteReuseListingRow = {
  id?: string | null;
  title?: string | null;
  city?: string | null;
  vehicle_group?: string | null;
  rate?: string | null;
  description?: string | null;
  listing_kind?: string | null;
  status?: string | null;
  moderation_status?: string | null;
};

function parseQuoteRate(value: string | null | undefined): Pick<StructuredQuote, "amount" | "unit"> {
  const compact = String(value || "").replace(/\s+/g, "");
  const amountMatch = compact.match(/(?:R|ZAR)?([0-9]+(?:\.[0-9]+)?)/i);
  const unit: StructuredQuote["unit"] = /\/?km|perkm/i.test(compact)
    ? "km"
    : /\/?ton|perton/i.test(compact)
      ? "ton"
      : /\/?day|perday/i.test(compact)
        ? "day"
        : "total";
  return { amount: amountMatch?.[1] || "", unit };
}

function listingVehicleNeed(description: string | null | undefined, fallback: string) {
  const match = String(description || "").match(/^Vehicle needed:\s*([^\n]+)/im);
  return String(match?.[1] || fallback || "").trim();
}

function postedVehicleSummary(description: string | null | undefined, fallback: string) {
  const value = String(description || "");
  const read = (label: string) => value.match(new RegExp(`^${label}:\\s*([^\\n]+)`, "im"))?.[1]?.trim() || "";
  const parts = [read("Year"), read("Make"), read("Model"), read("Vehicle subtype")].filter(Boolean);
  const payload = read("Payload");
  const main = parts.join(" ").replace(/\s+/g, " ").trim() || fallback;
  return payload ? `${main} · Payload ${payload}` : main;
}



function listingRouteSummary(description: string | null | undefined) {
  const value = String(description || "");
  const read = (labels: string[]) => {
    for (const label of labels) {
      const match = value.match(new RegExp(`^${label}:\\s*([^\\n]+)`, "im"));
      if (match?.[1]?.trim()) return match[1].trim();
    }
    return "";
  };
  const explicit = read(["Route"]);
  if (explicit) return explicit;
  const from = read(["Pickup location", "Collection", "From", "Origin"]);
  const to = read(["Delivery location", "Delivery", "To", "Destination"]);
  return from && to ? `${from} → ${to}` : "";
}

type SecondaryRoute = {profile:string;thread:string;application?:string;service?:string;provider?:string};

export default function MessagesPage(){
  const [driverRoute,setDriverRoute]=useState<SecondaryRoute|null>(null);
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const profile=params.get("driver")||"";
    const thread=params.get("driverThread")||"";
    const application=params.get("applicationThread")||"";
    const service=params.get("serviceThread")||"";
    const provider=params.get("provider")||"";
    setDriverRoute(service||provider?{profile:"",thread:"",service,provider}:application?{profile:"",thread:"",application}:profile||thread?{profile,thread}:null);
  },[]);
  function openDriverThread(id:string){setDriverRoute({profile:"",thread:id});window.history.replaceState({},"",`/messages?driverThread=${encodeURIComponent(id)}`)}
  function openRecruitmentThread(id:string){setDriverRoute({profile:"",thread:"",application:id});window.history.replaceState({},"",`/messages?applicationThread=${encodeURIComponent(id)}`)}
  function openServiceThread(id:string){setDriverRoute({profile:"",thread:"",service:id});window.history.replaceState({},"","/messages?serviceThread="+encodeURIComponent(id))}
  function closeDriverThread(){setDriverRoute(null);window.history.replaceState({},"","/messages")}
  return <ListingMessagesPage driverRoute={driverRoute} onOpenServiceThread={openServiceThread} onOpenDriverThread={openDriverThread} onOpenRecruitmentThread={openRecruitmentThread} onCloseDriverThread={closeDriverThread}/>;
}

type DriverInboxRow={id:string;driver_profile_id:string;driver_user_id:string;enquirer_user_id:string;driver_name:string;enquirer_name:string;updated_at:string;blocked:boolean};
function ListingMessagesPage({driverRoute,onOpenServiceThread,onOpenDriverThread,onOpenRecruitmentThread,onCloseDriverThread}:{driverRoute:SecondaryRoute|null;onOpenServiceThread:(id:string)=>void;onOpenDriverThread:(id:string)=>void;onOpenRecruitmentThread:(id:string)=>void;onCloseDriverThread:()=>void}) {
  // LOADLINK V2.5.4 SESSION WALLPAPER
  useEffect(() => {
    const count = 10;
    const lastKey = "loadlink-chat-wallpaper-last-v254";
    const last = Number(window.localStorage.getItem(lastKey));
    const random = window.crypto?.getRandomValues
      ? window.crypto.getRandomValues(new Uint32Array(1))[0]
      : Math.floor(Math.random() * 0xffffffff);

    let next = (random % count) + 1;
    if (Number.isInteger(last) && last >= 1 && last <= count && next === last) next = (next % count) + 1;

    const file = String(next).padStart(2, "0");
    document.documentElement.style.setProperty(
      "--loadlink-chat-wallpaper-v254",
      `url("/images/chat-wallpapers/chat-${file}.svg")`,
    );
    window.localStorage.setItem(lastKey, String(next));

    return () => {
      document.documentElement.style.removeProperty("--loadlink-chat-wallpaper-v254");
    };
  }, []);

  // Announce hydration before legacy global chat enhancements attach portals.
  useEffect(()=>{
    document.documentElement.dataset.loadlinkMessagesHydrated="true";
    window.dispatchEvent(new Event("loadlink-messages-hydrated"));
    return()=>{delete document.documentElement.dataset.loadlinkMessagesHydrated};
  },[]);

  const router = useRouter();
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [starterPost, setStarterPost] = useState<(PostContext & { id: string }) | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const serviceAccount=useLoadLinkAccount();
  const serviceUser=isAuthenticatedUser(serviceAccount.user)?serviceAccount.user.id:"";
  const [serviceInbox,setServiceInbox]=useState<{uid:string;rows:ServiceInboxRow[]}|null>(null);
  useEffect(()=>{
    if(!serviceUser)return;
    let current=0;
    const refresh=async()=>{
      if(document.hidden)return;
      const call=++current;
      const {data,error}=await supabase.rpc("loadlink_service_inbox");
      if(current===call&&!error&&Array.isArray(data))setServiceInbox({uid:serviceUser,rows:data});
    };
    void refresh();
    const timer=window.setInterval(refresh,30000);
    window.addEventListener("loadlink-service-inbox",refresh);
    return ()=>{current++;window.clearInterval(timer);window.removeEventListener("loadlink-service-inbox",refresh)};
  },[serviceUser]);
  const [driverThreads,setDriverThreads]=useState<DriverInboxRow[]>([]);
  const [recruitmentThreads,setRecruitmentThreads]=useState<RecruitmentInboxRow[]>([]);
  const [currentUserId,setCurrentUserId]=useState("");
  const [listingKinds,setListingKinds]=useState<Record<string,"job"|"contract">>({});
  const [messageAvatars,setMessageAvatars]=useState<Record<string,string>>({});
  const [selectedId, setSelectedId] = useState("");
  const [quotePermissions,setQuotePermissions]=useState<Record<string,boolean>>({});
  const [chatExitPrompt,setChatExitPrompt]=useState<{listingId:string;threadId:string;title:string;listingKind:"job"|"contract"}|null>(null);
  const [workCompleted,setWorkCompleted]=useState(false);
  const chatCalls = useChatCalls(selectedId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [pendingApplication,setPendingApplication]=useState<LoadLinkApplication|null>(null);
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState<"inbox" | "potential" | "archived">("inbox");
  const [chatSearch, setChatSearch] = useState("");
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState("");
  const [messageMenuId, setMessageMenuId] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [failedUpload, setFailedUpload] = useState<{ file: File; caption?: string } | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [inboxChecked, setInboxChecked] = useState(false);
  const [inboxFetchError, setInboxFetchError] = useState(false);
  const [threadChecked, setThreadChecked] = useState(false);
  const [threadError,setThreadError]=useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [applicationIdentityNeeded,setApplicationIdentityNeeded]=useState<IdentityAccess|null>(null);
  const [connectionRetry, setConnectionRetry] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [blockState, setBlockState] = useState<BlockState>({ blocked_by_me: false, blocked_by_other: false });
  const [blockBusy, setBlockBusy] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [composerActionsOpen, setComposerActionsOpen] = useState(false);
  const [logisticsWorkspaceOpen, setLogisticsWorkspaceOpen] = useState(false);
  const [potentialDealReviewOpen, setPotentialDealReviewOpen] = useState(false);
  const [quoteBranding, setQuoteBranding] = useState<QuoteBranding>({ name: "", logo: null });
  const [quoteDefaults, setQuoteDefaults] = useState<QuoteAutofillDefaults | null>(null);
  const [quoteVehicles, setQuoteVehicles] = useState<QuoteVehicleOption[]>([]);
  const [showStarterSuggestions, setShowStarterSuggestions] = useState(false);
  const [messagePrivacy, setMessagePrivacy] = useState<MessagePrivacyPreferences>(
    () => DEFAULT_MESSAGE_PRIVACY,
  );
  const [presenceNow, setPresenceNow] = useState(() => Date.now());
  useEffect(() => {
    const reconnect = () => setConnectionRetry((value) => value + 1);
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, []);


  // The mobile chat settings panel behaves like a separate screen.
  useEffect(() => {
    if (!showDetails) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setShowDetails(false);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [showDetails]);

  const messageViewportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const forceScrollRef = useRef(true);
  const messageSignatureRef = useRef("");
  const lastTypingPingRef = useRef(0);
  const typingActiveRef = useRef(false);
  const selectedIdRef = useRef("");
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const conversationLoadSequenceRef = useRef(0);
  const inboxReadInFlightRef = useRef(false);
  const conversationsRef = useRef<Conversation[]>([]);
  const activeInboxUserRef = useRef("");
  const messageLoadSequenceRef = useRef(0);
  const messageReadInFlightRef = useRef("");
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingCancelledRef = useRef(false);
  const recordingRequestRef = useRef(0);
  const recordingPendingRef = useRef(false);
  const initialMessageDraftRef = useRef("");
  const draftSeededForThreadRef = useRef("");

  useEffect(() => {
    const syncPrivacy = () => setMessagePrivacy(readMessagePrivacy());
    syncPrivacy();
    window.addEventListener("storage", syncPrivacy);
    window.addEventListener("loadlink-message-privacy-updated", syncPrivacy as EventListener);
    return () => {
      window.removeEventListener("storage", syncPrivacy);
      window.removeEventListener("loadlink-message-privacy-updated", syncPrivacy as EventListener);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setPresenceNow(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    const syncHeight = () => {
      const height = Math.max(320, Math.round(viewport?.height || window.innerHeight));
      document.documentElement.style.setProperty("--loadlink-message-vh", `${height}px`);
    };
    syncHeight();
    viewport?.addEventListener("resize", syncHeight);
    viewport?.addEventListener("scroll", syncHeight);
    window.addEventListener("resize", syncHeight);
    window.addEventListener("orientationchange", syncHeight);
    return () => {
      viewport?.removeEventListener("resize", syncHeight);
      viewport?.removeEventListener("scroll", syncHeight);
      window.removeEventListener("resize", syncHeight);
      window.removeEventListener("orientationchange", syncHeight);
      document.documentElement.style.removeProperty("--loadlink-message-vh");
    };
  }, []);

  const selectedConversation = useMemo(
    () =>
      conversations.find((conversation) => conversation.id === selectedId) ||
      null,
    [conversations, selectedId],
  );

  const isTransportConversation=Boolean(selectedConversation && starterPost?.id===selectedConversation.listing_id &&
    ["job","contract"].includes(String(starterPost.listing_kind||"").toLowerCase()));
  const formalQuotesAvailable=!isTransportConversation || (
    selectedConversation?.role==="buyer" && Boolean(quotePermissions[selectedConversation.listing_id])
  );
  useEffect(()=>{if(!starterPost?.id || !["job","contract"].includes(String(starterPost.listing_kind||"").toLowerCase()))return;
    let active=true;
    void supabase.from("job_offer_preferences").select("accepts_offers").eq("listing_id",starterPost.id).maybeSingle()
      .then(({data})=>{if(active)setQuotePermissions(old=>({...old,[starterPost.id]:Boolean(data?.accepts_offers)}))});
    return()=>{active=false};
  },[starterPost?.id,starterPost?.listing_kind]);

  function starterMessages(conversation: Conversation) {
    const post = starterPost?.id === conversation.listing_id ? starterPost : null;
    return conversationStarters(post, conversation.listing_title, conversation.role === "owner");
  }

  // LOADLINK V2.5.9 QUOTE SOURCE REUSE
  useEffect(() => {
    let cancelled = false;
    setQuoteDefaults(null);
    setStarterPost(null);
    setQuoteVehicles([]);
    if (!selectedConversation?.listing_id) return;

    (async () => {
      try {
        let listingData = null;
        const listingResult = await supabase
          .from("job_listings")
          .select("title,city,vehicle_group,rate,description,listing_kind,work_starts_at,work_ends_at")
          .eq("id", selectedConversation.listing_id)
          .maybeSingle();

        if (!listingResult.error && listingResult.data) listingData = listingResult.data;
        if (cancelled || !listingData) return;

        setStarterPost({ ...listingData, id: selectedConversation.listing_id });
        const parsedRate = parseQuoteRate(String(listingData.rate || ""));
        const vehicleNeed = listingVehicleNeed(String(listingData.description || ""), String(listingData.vehicle_group || ""));
        const currentRoute = listingRouteSummary(String(listingData.description || ""));
        setQuoteDefaults({
          sourceLabel: `Current post · ${String(listingData.title || "listing").trim()}`,
          ...(parsedRate.amount ? parsedRate : {}),
          ...(vehicleNeed ? { vehicle: vehicleNeed } : {}),
          ...(currentRoute ? { route: currentRoute } : {}),
          ...(listingData.city ? { availability: String(listingData.city) } : {}),
        });

        const { data: { user } } = await supabase.auth.getUser();
        if (!isAuthenticatedUser(user)) return;

        let postRows: Array<{
          id?: string | null;
          title?: string | null;
          city?: string | null;
          vehicle_group?: string | null;
          rate?: string | null;
          description?: string | null;
          listing_kind?: string | null;
          status?: string | null;
          moderation_status?: string | null;
        }> = [];
        const postsResult = await supabase
          .from("job_listings")
          .select("id,title,city,vehicle_group,rate,description,listing_kind,status,moderation_status")
          .eq("user_id", user.id)
          .neq("id", selectedConversation.listing_id)
          .order("created_at", { ascending: false })
          .limit(20);

        if (!postsResult.error) {
          postRows = postsResult.data || [];
        } else if (/listing_kind|moderation_status|schema cache|column/i.test(postsResult.error.message)) {
          const fallback = await supabase
            .from("job_listings")
            .select("id,title,city,vehicle_group,rate,description")
            .eq("user_id", user.id)
            .neq("id", selectedConversation.listing_id)
            .order("created_at", { ascending: false })
            .limit(20);
          if (!fallback.error) postRows = fallback.data || [];
        }

        if (cancelled) return;
        setQuoteVehicles(postRows
          .filter((row) => {
            const status = String(row.status || "active").toLowerCase();
            const moderation = String(row.moderation_status || "approved").toLowerCase();
            return !["deleted", "removed", "inactive", "closed", "filled"].includes(status) && moderation !== "rejected";
          })
          .map((row) => {
            const rate = parseQuoteRate(String(row.rate || ""));
            const title = String(row.title || row.vehicle_group || "My post").trim();
            const description = String(row.description || "");
            const kind = String(row.listing_kind || (/^Listing type:\s*(Job|Contract)/im.test(description) ? "job" : "vehicle")).toLowerCase();
            const vehicleValue = kind === "vehicle"
              ? postedVehicleSummary(description, title)
              : listingVehicleNeed(description, String(row.vehicle_group || ""));
            const routeValue = listingRouteSummary(description);
            const kindLabel = kind === "vehicle" ? "Vehicle" : kind === "contract" ? "Contract" : "Post";
            return {
              id: String(row.id),
              label: title,
              meta: [kindLabel, String(row.city || "").trim()].filter(Boolean).join(" · "),
              ...(vehicleValue ? { vehicle: vehicleValue } : {}),
              ...(routeValue ? { route: routeValue } : {}),
              ...(row.city ? { availability: String(row.city).trim() } : {}),
              ...(rate.amount ? rate : {}),
            };
          })
        );
      } catch {
        // Quote reuse is optional and must never block messaging.
      }
    })();

    return () => { cancelled = true; };
  }, [selectedConversation?.listing_id]);


  useEffect(() => {
    // Listing applications are document previews, not prefilled chat text.
    if (!selectedConversation) {
      setPendingApplication(null);
      return;
    }
    let active=true;setPendingApplication(null);
    void getFreshAuthenticatedUser().then(user=>{if(active&&user&&selectedConversation.role==="buyer")setPendingApplication(readPendingApplication(selectedConversation.listing_id,user.id));}).catch(()=>{});
    return()=>{active=false;};
  }, [selectedConversation?.id, selectedConversation?.listing_id, selectedConversation?.role]);

  useEffect(() => {
    if (!selectedId || draftSeededForThreadRef.current === selectedId) return;
    try {
      const saved = window.localStorage.getItem(`loadlink-message-draft:${selectedId}`) || "";
      const suggested = initialMessageDraftRef.current;
      setText(saved || suggested);
      draftSeededForThreadRef.current = selectedId;
      initialMessageDraftRef.current = "";
    } catch {
      setText("");
      draftSeededForThreadRef.current = selectedId;
    }
  }, [conversations, selectedId, showStarterSuggestions]);

  useEffect(() => {
    setComposerActionsOpen(false);
    setPotentialDealReviewOpen(false);
  }, [selectedId]);

  useEffect(() => {
    let cancelled = false;
    setQuoteBranding({ name: "", logo: null });
    if (!selectedConversation?.listing_id) return;

    (async () => {
      try {
        const listingResult = await supabase
          .from("job_listings")
          .select("dealership_id,poster_photo,posted_by")
          .eq("id", selectedConversation.listing_id)
          .maybeSingle();
        if (cancelled || listingResult.error || !listingResult.data) return;
        const listing = listingResult.data as { dealership_id?: string | null; poster_photo?: string | null; posted_by?: string | null };
        if (!listing.dealership_id) return;

        const dealerResult = await supabase
          .from("dealership_profiles")
          .select("name,profile_image_url")
          .eq("id", listing.dealership_id)
          .maybeSingle();
        if (cancelled) return;
        if (!dealerResult.error && dealerResult.data) {
          const dealer = dealerResult.data as { name?: string | null; profile_image_url?: string | null };
          setQuoteBranding({
            name: String(dealer.name || listing.posted_by || "Dealership").trim(),
            logo: String(dealer.profile_image_url || listing.poster_photo || "").trim() || null,
          });
        } else {
          setQuoteBranding({
            name: String(listing.posted_by || "Dealership").trim(),
            logo: String(listing.poster_photo || "").trim() || null,
          });
        }
      } catch {
        // Dealership branding is optional and must never block chat.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedConversation?.listing_id]);

  useEffect(() => {
    if (!selectedId) return;
    try {
      const key = `loadlink-message-draft:${selectedId}`;
      if (text.trim()) window.localStorage.setItem(key, text);
      else window.localStorage.removeItem(key);
    } catch {
      // Draft persistence must never block messaging.
    }
  }, [selectedId, text]);

  const messagesUsedToday = selectedConversation
    ? toCount(selectedConversation.messages_used_today)
    : 0;
  const dailyMessageLimit = selectedConversation
    ? Math.max(1, toCount(selectedConversation.daily_message_limit) || 50)
    : 50;
  const isPro = Boolean(selectedConversation?.is_pro);
  const dailyLimitReached = Boolean(
    selectedConversation && !isPro && messagesUsedToday >= dailyMessageLimit,
  );
  const conversationBlocked = blockState.blocked_by_me || blockState.blocked_by_other || workCompleted;
  const dueForClosure=(()=>{
    if(!starterPost||!selectedConversation||selectedConversation.role!=="owner"||!isTransportConversation)return false;
    const s=starterPost as PostContext&{work_starts_at?:string|null;work_ends_at?:string|null};
    const date=s.listing_kind==="contract"?(s.work_ends_at||s.work_starts_at):s.work_starts_at;
    if(!date)return false;
    const local=(value:Date)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Africa/Johannesburg",year:"numeric",month:"2-digit",day:"2-digit"}).format(value);
    const parsed=new Date(date);
    return Number.isFinite(parsed.getTime())&&local(parsed)<=local(new Date())&&!workCompleted;
  })();
  const potentialDealPending = Boolean(selectedConversation?.role === "owner" && selectedConversation.request_status === "pending");
  const potentialDealDeclined = Boolean(selectedConversation?.request_status === "declined");

  const visibleConversations = useMemo(() => {
    const search = query.trim().toLowerCase();
    return conversations.filter((conversation) => {
      const pendingDeal = conversation.role === "owner" && conversation.request_status === "pending";
      if (folder === "archived" && !conversation.archived) return false;
      if (folder === "potential" && (!pendingDeal || conversation.archived)) return false;
      if (folder === "inbox" && (conversation.archived || pendingDeal || (conversation.role === "owner" && conversation.request_status === "declined"))) return false;
      if (!search) return true;
      return `${conversation.other_name} ${conversation.listing_title} ${conversation.last_message || ""}`
        .toLowerCase()
        .includes(search);
    });
  }, [conversations, folder, query]);

  useEffect(()=>{
    let active=true;
    const refresh=async()=>{
      const {data:{user}}=await supabase.auth.getUser();
      if(!active||!user)return;
      setCurrentUserId(user.id);
      const {data}=await supabase.from("driver_message_threads").select("id,driver_profile_id,driver_user_id,enquirer_user_id,driver_name,enquirer_name,updated_at,blocked").order("updated_at",{ascending:false}).limit(100);
      if(active&&data)setDriverThreads(data as DriverInboxRow[]);
      try{const rows=await loadRecruitmentInbox(user.id);if(active)setRecruitmentThreads(rows)}catch{/* retain last successful inbox */}
    };
    void refresh();
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void refresh()},30000);
    return()=>{active=false;window.clearInterval(timer)};
  },[]);
  useEffect(()=>{
    let active=true;
    const ids=[...new Set(conversations.map(x=>x.listing_id))].filter(Boolean).slice(0,120);
    if(!ids.length)return;
    void supabase.from("job_listings").select("id,listing_kind").in("id",ids).then(({data})=>{
      if(!active||!data)return;
      const kinds:Record<string,"job"|"contract">={};
      for(const r of data){kinds[String(r.id)]=r.listing_kind==="contract"?"contract":"job"}
      setListingKinds(kinds);
    });
    return()=>{active=false};
  },[conversations]);
  useEffect(()=>{
    if(!currentUserId)return;
    let active=true;
    const refresh=async()=>{
      const {data,error}=await supabase.rpc("loadlink_my_message_avatars");
      if(error||!active)return;
      const resolved:Record<string,string>={};
      for(const row of data||[]){if(row.thread_id&&row.avatar_url)resolved[`${row.conversation_kind}:${row.thread_id}`]=row.avatar_url;}
      setMessageAvatars(resolved);
    };
    void refresh();
    const timer=window.setInterval(()=>{if(!document.hidden)void refresh()},60000);
    return()=>{active=false;window.clearInterval(timer)};
  },[currentUserId]);
  const unifiedInboxItems=useMemo(()=>{
    const listingItems=visibleConversations.map(conversation=>({kind:"listing" as const,conversation,time:Date.parse(conversation.last_message_at||"")||0}));
    const search=query.trim().toLowerCase();
    const driverItems=folder==="inbox"?driverThreads.filter(t=>
      !search||[t.driver_name,t.enquirer_name,"driver"].join(" ").toLowerCase().includes(search))
      .map(thread=>({kind:"driver" as const,thread,time:Date.parse(thread.updated_at||"")||0})):[];
    const recruitmentItems=folder==="inbox"?recruitmentThreads.filter(t=>!search||[t.name,t.title,t.status,"driver"].join(" ").toLowerCase().includes(search)).map(thread=>({kind:"recruitment" as const,thread,time:Date.parse(thread.updated_at)||0})):[];
    const enquiries=folder==="inbox"&&serviceInbox?.uid===serviceUser?serviceInbox.rows.filter(t=>
      !search||[t.name,t.business,"service"].join(" ").toLowerCase().includes(search))
      .map(thread=>({kind:"service" as const,thread,time:Date.parse(thread.updated_at)||0})):[];
    return [...listingItems,...driverItems,...recruitmentItems,...enquiries].sort((a,b)=>b.time-a.time);
  },[visibleConversations,driverThreads,recruitmentThreads,serviceInbox,serviceUser,folder,query]);
  useEffect(()=>{
    let active=true;
    setWorkCompleted(false);
    if(!selectedConversation?.listing_id)return;
    void supabase.from("job_closures").select("listing_id").eq("listing_id",selectedConversation.listing_id)
      .eq("outcome","completed").limit(1).then(({data})=>{if(active)setWorkCompleted(Boolean(data?.length))});
    return()=>{active=false};
  },[selectedConversation?.listing_id]);
  const archivedCount = useMemo(
    () => conversations.filter((conversation) => Boolean(conversation.archived)).length,
    [conversations],
  );
  const potentialDealCount = useMemo(
    () => conversations.filter((conversation) => conversation.role === "owner" && conversation.request_status === "pending" && !conversation.archived).length,
    [conversations],
  );
  const searchedMessages = useMemo(() => {
    const needle = chatSearch.trim().toLowerCase();
    return messages.filter((message) => {
      if (!needle) return true;
      const structured = message.structured_payload ? JSON.stringify(message.structured_payload) : "";
      return `${message.body || ""} ${message.file_name || ""} ${structured}`.toLowerCase().includes(needle);
    });
  }, [chatSearch, messages]);

  const chatTimeline = useMemo(() => {
    const needle = chatSearch.trim().toLowerCase();
    const calls = chatCalls.calls.filter(call => !needle || `${call.label} ${call.detail} voice call`.toLowerCase().includes(needle));
    return mergeChatTimeline(searchedMessages, calls);
  }, [searchedMessages, chatCalls.calls, chatSearch]);
  const requestChatCall = () => {
    if (!selectedConversation) return;
    window.dispatchEvent(new CustomEvent("loadlink-start-chat-call", { detail: {
      conversationId: selectedConversation.id, name: selectedConversation.other_name,
      avatarUrl: selectedConversation.other_photo || "",
      phone: selectedConversation.other_phone || "",
    } }));
  };

  const loadConversations = useCallback(async (preferredId?: string, withLegacyKeys = false) => {
    // Bounded retries can exceed the poll interval on a slow phone.
    // Never invalidate an unfinished successful inbox read with another poll.
    if (inboxReadInFlightRef.current) return;
    const userId = activeInboxUserRef.current;
    if (!userId) return;
    inboxReadInFlightRef.current = true;
    const sequence = ++conversationLoadSequenceRef.current;
    try {
    const buyerKey = getBuyerKey();
    const ownerKey = getOwnerKeys()[0] || buyerKey;
    const localArchive = readLocalArchivedIds();
    const merged = new Map<string, Conversation>(conversationsRef.current.map(item => [item.id, item]));
    const fresh = new Map<string, Conversation>();
    const apply = (rows: ConversationRow[], key: string, role: Role) => {
      if (sequence !== conversationLoadSequenceRef.current || userId !== activeInboxUserRef.current) return;
      for (const row of rows) {
        if (!row.id || !row.listing_id) continue;
        const unreadCount = toCount(row.unread_count);
        const archived = unreadCount > 0 ? false : Boolean(row.archived) || localArchive.has(row.id);
        if (unreadCount > 0) localArchive.delete(row.id);
        const item = { ...row, accessKey: key, role, unreadCount, archived };
        merged.set(row.id, item);
        fresh.set(row.id, item);
      }
      const displayed = [...merged.values()].sort((a, b) =>
        new Date(b.last_message_at || 0).getTime() - new Date(a.last_message_at || 0).getTime());
      conversationsRef.current = displayed;
      setConversations(displayed);
      writeInboxSnapshot(userId, displayed);
      const nextId = preferredId || selectedIdRef.current ||
        (window.innerWidth >= 768 ? displayed[0]?.id || "" : "");
      if (nextId && displayed.some(item => item.id === nextId)) {
        selectedIdRef.current = nextId;
        setSelectedId(nextId);
      }
      window.dispatchEvent(new Event("loadlink-chat-unread-updated"));
    };
    const read = async (key: string, role: Role) => {
      const result = await reliableChatRead(() => role === "buyer"
        ? supabase.rpc("get_buyer_guest_threads", { p_buyer_key: key }).abortSignal(AbortSignal.timeout(6500))
        : supabase.rpc("get_owner_guest_threads", { p_owner_key: key }).abortSignal(AbortSignal.timeout(6500)));
      if (result.error) throw result.error;
      apply((result.data || []) as ConversationRow[], key, role);
      return true;
    };
    // Every buyer/owner conversation linked to auth.uid() is returned by these
    // two primary RPCs. Do not ask for every historical device key on each poll.
    const primaryResults = await Promise.allSettled([read(buyerKey, "buyer"), read(ownerKey, "owner")]);
    if (sequence !== conversationLoadSequenceRef.current || userId !== activeInboxUserRef.current) return;
    const mainSuccess = primaryResults.every(result => result.status === "fulfilled");
    if (mainSuccess) {
      // Once both account-level reads succeed, stale snapshots can be replaced.
      // A legacy device-key backfill remains additive, not blocking.
      if (fresh.size || !withLegacyKeys) {
        const verified = [...fresh.values()].sort((a,b) =>
          new Date(b.last_message_at || 0).getTime() - new Date(a.last_message_at || 0).getTime());
        conversationsRef.current = verified;
        setConversations(verified);
        writeInboxSnapshot(userId, verified);
      }
      setInboxFetchError(false);
      if (!withLegacyKeys || fresh.size) setInboxChecked(true);
    } else {
      setInboxFetchError(true);
    }
    if (withLegacyKeys) {
      // Older local keys may carry chats not yet linked to the present account.
      // Resolve a bounded number in the background, without hiding the inbox.
      const older = getBuyerKeys().filter(key => key !== buyerKey).slice(0, 6);
      if (older.length) {
        void Promise.allSettled(older.map(key => read(key, "buyer"))).then(() => {
          if (sequence !== conversationLoadSequenceRef.current || userId !== activeInboxUserRef.current) return;
          if (mainSuccess) setInboxChecked(true);
        });
      } else if (mainSuccess) setInboxChecked(true);
    }
    writeLocalArchivedIds(localArchive);
    } finally {
      inboxReadInFlightRef.current = false;
    }
  }, []);

  const loadMessages = useCallback(
    async (conversation: Conversation, showLoader = false) => {
      // A slow response must finish or time out before the next poll starts.
      // Previously a new poll invalidated every earlier response, so messages
      // could remain blank until the browser was refreshed.
      if (messageReadInFlightRef.current === conversation.id) return;
      messageReadInFlightRef.current = conversation.id;
      const requestSequence = ++messageLoadSequenceRef.current;
      if (showLoader) {setMessagesLoading(true);setThreadError("");}
      try {
        const result = await Promise.race([reliableChatRead(() => supabase.rpc("get_listing_guest_messages", {
          p_thread_id: conversation.id,
          p_access_key: conversation.accessKey,
        }).abortSignal(AbortSignal.timeout(6500))),new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error("Message read timed out")),15000))]);
        if (result.error) throw result.error;
        setError((current) => /connection interrupted/i.test(current) ? "" : current);
        const rows = (result.data || []) as ChatMessage[];
        if (requestSequence !== messageLoadSequenceRef.current) return;
        if (showLoader) setShowStarterSuggestions(rows.length === 0);
        setThreadChecked(true);setThreadError("");
        if (activeInboxUserRef.current) writeMessageSnapshot(activeInboxUserRef.current, conversation.id, rows);
        const signature = rows.map((row) => `${row.id}:${row.created_at}:${row.body}:${row.attachment_id || ""}:${row.edited_at || ""}:${row.deleted_at || ""}:${row.message_kind || ""}:${JSON.stringify(row.structured_payload || {})}`).join("|");
        const changed = signature !== messageSignatureRef.current;
        if (changed) {
          const viewport = messageViewportRef.current;
          const nearBottom = !viewport || viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 140;
          forceScrollRef.current = showLoader || nearBottom;
          messageSignatureRef.current = signature;
          setMessages(rows);
        }

        if (showLoader || changed) {
          // Read receipts must not hold the message loader or polling lock open.
          void supabase.rpc("mark_listing_guest_read", {
            p_thread_id: conversation.id,
            p_access_key: conversation.accessKey,
          }).abortSignal(AbortSignal.timeout(5000)).then(
            () => window.dispatchEvent(new Event("loadlink-chat-unread-updated")),
            () => undefined,
          );
        }
      } catch (loadError) {
        if (requestSequence === messageLoadSequenceRef.current) {setThreadError("Could not load this conversation. Check your connection and try again.");setThreadChecked(true);}
      } finally {
        if (requestSequence === messageLoadSequenceRef.current && messageReadInFlightRef.current === conversation.id) messageReadInFlightRef.current = "";
        if (showLoader && requestSequence === messageLoadSequenceRef.current) {
          setMessagesLoading(false);
          setThreadChecked(true);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setError("Messaging is not connected on this deployment yet.");
      setLoading(false);
      setInboxFetchError(true);
      return;
    }

    let active = true;
    let refreshTimer: ReturnType<typeof setInterval> | null = null;

    async function initialise() {
      try {
        setError("");
        const sessionResult = await supabase.auth.getSession();
        const user = isAuthenticatedUser(sessionResult.data.session?.user)
          ? sessionResult.data.session!.user
          : await getFreshAuthenticatedUser(1);

        if (!isAuthenticatedUser(user)) {
          router.replace(loginHref(currentRelativePath()));
          return;
        }

        if (activeInboxUserRef.current !== user.id) {
          conversationsRef.current = [];
          setConversations([]);
          setInboxChecked(false);
        }
        activeInboxUserRef.current = user.id;
        const remembered = readInboxSnapshot<Conversation>(user.id)
          .filter(item => item.id && item.listing_id && item.accessKey && (item.role === "buyer" || item.role === "owner"));
        if (remembered.length) {
          conversationsRef.current = remembered;
          setConversations(remembered);
          const initialThread = new URLSearchParams(window.location.search).get("thread") || "";
          const initialSelection = initialThread || (window.innerWidth >= 768 ? remembered[0].id : "");
          if (initialSelection && remembered.some(item => item.id === initialSelection)) {
            selectedIdRef.current = initialSelection;
            setSelectedId(initialSelection);
          }
        }
        // Show the actual inbox immediately, not a full-screen loading wall.
        setLoading(false);
        const privacyPromise = supabase
          .from("profiles")
          .select("message_activity_visible,message_typing_indicators,message_requests_enabled,message_notification_previews")
          .eq("id", user.id)
          .maybeSingle();

        // Only the current account's buyer key needs registration. Registering
        // every historical owner/listing key could launch hundreds of RPCs and
        // starve the two inbox queries, especially on mobile Safari.
        void supabase.rpc("loadlink_register_chat_access_key", {
          p_access_key: getBuyerKey(),
        }).then(() => undefined);
        void syncAccountState().catch(() => undefined);
        void privacyPromise.then(({ data: privacyRow }) => {
          if (!privacyRow) return;
          const nextPrivacy = profileRowToMessagePrivacy(privacyRow as Record<string, unknown>);
          writeMessagePrivacy(nextPrivacy);
          setMessagePrivacy(nextPrivacy);
        });
        const params = new URLSearchParams(window.location.search);
        initialMessageDraftRef.current = String(params.get("draft") || "").trim();
        let listingId = params.get("listing");
        const dealershipId = params.get("dealership");
        if (!listingId && dealershipId) {
          const dealerListing = await supabase
            .from("job_listings")
            .select("id")
            .eq("dealership_id", dealershipId)
            .eq("status", "active")
            .eq("moderation_status", "approved")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (!dealerListing.error && dealerListing.data?.id) listingId = String(dealerListing.data.id);
        }
        setShowStarterSuggestions(params.get("suggest") === "1" || Boolean(listingId));
        const metadata = user.user_metadata || {};
        const buyerName =
          params.get("name") ||
          String(metadata.full_name || metadata.name || user.email?.split("@")[0] || "Interested LoadLink user");
        const buyerPhoto = String(metadata.avatar_url || metadata.picture || "").trim() || null;
        let openedId = "";

        if (listingId) {
          let openResult = await supabase.rpc("open_listing_guest_chat_v2", {
            p_listing_id: listingId,
            p_buyer_key: getBuyerKey(),
            p_buyer_name: buyerName,
            p_buyer_photo: buyerPhoto,
          });
          if (
            openResult.error &&
            /function|schema cache|does not exist/i.test(
              openResult.error.message,
            )
          ) {
            openResult = await supabase.rpc("open_listing_guest_chat", {
              p_listing_id: listingId,
              p_buyer_key: getBuyerKey(),
              p_buyer_name: buyerName,
            });
          }
          if (openResult.error) throw openResult.error;
          openedId = String((openResult.data && typeof openResult.data === "object" && "id" in openResult.data ? openResult.data.id : openResult.data) || "");
          await recordUserActivity("conversation_opened", {
            entityType: "listing",
            entityId: listingId,
            metadata: { threadId: openedId },
          }).catch(() => undefined);
          void syncAccountState().catch(() => undefined);
          window.history.replaceState(
            {},
            "",
            openedId ? `/messages?thread=${openedId}` : "/messages",
          );
        } else {
          openedId = params.get("thread") || "";
        }

        if (!active) return;
        // Do not hold the inbox or polling setup behind a network response.
        void loadConversations(openedId, true).catch(() => setInboxFetchError(true));
        refreshTimer = setInterval(
          () => { if (document.visibilityState === "visible" && navigator.onLine) void loadConversations().catch(() => setInboxFetchError(true)); },
          12000,
        );
      } catch (initialiseError) {
        if (active) {
          setError(cleanError(initialiseError, "Chat could not open."));
          setInboxFetchError(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    initialise();
    return () => {
      active = false;
      if (refreshTimer) clearInterval(refreshTimer);
    };
  }, [loadConversations, router, connectionRetry]);

  useEffect(() => {
    if (!selectedConversation) {
      setMessages([]);
      return;
    }

    let active = true;
    messageLoadSequenceRef.current += 1;
    messageReadInFlightRef.current = "";
    const cached = readMessageSnapshot<ChatMessage>(activeInboxUserRef.current, selectedConversation.id);
    setMessages(cached);
    setThreadChecked(cached.length>0);setThreadError("");
    messageSignatureRef.current = cached.map((row) => `${row.id}:${row.created_at}:${row.body}:${row.attachment_id || ""}:${row.edited_at || ""}:${row.deleted_at || ""}:${row.message_kind || ""}:${JSON.stringify(row.structured_payload || {})}`).join("|");
    forceScrollRef.current = true;
    setBlockState({ blocked_by_me: false, blocked_by_other: false });
    loadMessages(selectedConversation, true);
    supabase.rpc("get_listing_guest_block_status", {
      p_thread_id: selectedConversation.id,
      p_access_key: selectedConversation.accessKey,
    }).then(({ data, error: blockError }) => {
      if (!active || blockError) return;
      const status = ((data || []) as BlockState[])[0];
      if (status) setBlockState(status);
    });
    const messageTimer = setInterval(() => {
      if (active && document.visibilityState === "visible" && navigator.onLine) void loadMessages(selectedConversation).catch(() => undefined);
    }, 2400);
    const touchPresence = () => {
      if (document.visibilityState === "hidden") return;
      if (!messagePrivacy.activityVisible) return;
      supabase.rpc("touch_listing_guest_presence", {
        p_thread_id: selectedConversation.id,
        p_access_key: selectedConversation.accessKey,
        p_is_typing:
          messagePrivacy.typingIndicators && typingActiveRef.current,
      }).then(() => undefined);
    };
    touchPresence();
    const presenceTimer = setInterval(touchPresence, 10_000);
    const refreshAfterReconnect = () => { if (document.visibilityState === "visible" && navigator.onLine) { touchPresence(); void loadMessages(selectedConversation).catch(() => undefined); } };
    const handleVisibility = refreshAfterReconnect;
    window.addEventListener("online", refreshAfterReconnect);
    window.addEventListener("focus", refreshAfterReconnect);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      clearInterval(messageTimer);
      clearInterval(presenceTimer);
      window.removeEventListener("online", refreshAfterReconnect);
      window.removeEventListener("focus", refreshAfterReconnect);
      document.removeEventListener("visibilitychange", handleVisibility);
      recordingRequestRef.current += 1;
      recordingPendingRef.current = false;
      if (mediaRecorderRef.current?.state !== "inactive") stopRecording(true);
      recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
      recordingStreamRef.current = null;
      supabase
        .rpc("touch_listing_guest_presence", {
          p_thread_id: selectedConversation.id,
          p_access_key: selectedConversation.accessKey,
          p_is_typing: false,
        })
        .then(() => undefined);
    };
  }, [
    loadMessages,
    messagePrivacy.activityVisible,
    messagePrivacy.typingIndicators,
    selectedId, selectedConversation?.id, selectedConversation?.accessKey,
  ]);

  useEffect(() => {
    if (!forceScrollRef.current) return;
    const frame = window.requestAnimationFrame(() => {
      const viewport = messageViewportRef.current;
      if (!viewport) return;
      viewport.scrollTo({ top: viewport.scrollHeight, behavior: messagesLoading || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      forceScrollRef.current = false;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [messages, messagesLoading, selectedId]);

  useEffect(() => {
    const viewport = messageViewportRef.current;
    if (!viewport || viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight > 180) return;
    const frame = window.requestAnimationFrame(() => viewport.scrollTo({ top: viewport.scrollHeight, behavior: "auto" }));
    return () => window.cancelAnimationFrame(frame);
  }, [chatCalls.calls]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (!selectedConversation || !text.trim() || sending || uploading) return;
    if (editingMessageId) {
      await saveEditedMessage();
      return;
    }
    if (potentialDealDeclined) {
      setError("This potential deal was declined and can no longer receive messages.");
      return;
    }
    if (potentialDealPending) {
      setError("Accept this potential deal before replying.");
      return;
    }
    if (conversationBlocked) {
      setError(blockState.blocked_by_me ? "Unblock this user before sending a message." : "This user has blocked this conversation.");
      return;
    }
    if (dailyLimitReached) {
      setError(
        "You have used today’s 50 free messages. Upgrade to Pro to keep messaging today.",
      );
      return;
    }

    if (
      /\b(?:otp|one[- ]time pin|password|banking pin|card pin|cvv)\b/i.test(text) &&
      !window.confirm(
        "LoadLink will never ask for your password, OTP, PIN or CVV. Send this message only if it does not expose private security information.",
      )
    ) {
      return;
    }

    setSending(true);
    setError("");
    try {
      const user = await getFreshAuthenticatedUser();
      if (!user) throw new Error("Your sign-in session expired.");
      const result = await supabase.rpc("send_listing_guest_message", {
        p_thread_id: selectedConversation.id,
        p_access_key: selectedConversation.accessKey,
        p_body: text.trim(),
      });
      if (result.error) throw result.error;
      void sendPushNotification(selectedConversation, text.trim());
      forceScrollRef.current = true;
      typingActiveRef.current = false;
      setText("");
      await recordUserActivity("message_sent", {
        entityType: "conversation",
        entityId: selectedConversation.id,
        metadata: { listingId: selectedConversation.listing_id },
      }).catch(() => undefined);
      await loadMessages(selectedConversation);
      await loadConversations(selectedConversation.id);
    } catch (sendError) {
      setError(cleanError(sendError, "Message could not be sent."));
    } finally {
      setSending(false);
    }
  }

  async function sendApplicationPreview() {
    const draft = pendingApplication;
    if (!selectedConversation || !draft || sending || uploading || dailyLimitReached ||
        potentialDealDeclined || potentialDealPending || conversationBlocked) return;
    if (selectedConversation.role !== "buyer" || selectedConversation.listing_id !== draft.listing_id) {
      setError("This application does not belong to the selected conversation.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const user = await getFreshAuthenticatedUser();
      if (!user) throw new Error("Please sign in to send your application.");
      if(draft.account_id!==user.id){setPendingApplication(null);throw new Error("This application belongs to a different account.");}
      const identity=await getMyIdentityAccess();if(!identityLevelReady(identity,"full")){setApplicationIdentityNeeded(identity);return;}setApplicationIdentityNeeded(null);
      const result = await supabase.rpc("send_listing_guest_application", {
        p_thread_id: selectedConversation.id,
        p_access_key: selectedConversation.accessKey,
        p_payload: draft,
      });
      if (result.error) throw result.error;
      // The confirmed database id is enough to display the structured preview
      // immediately, even if a slower inbox poll is already in flight.
      const sentId = typeof result.data === "string" ? result.data : "";
      if (!sentId) throw new Error("The application was not confirmed by the server. Your draft is saved; please retry.");
      if (sentId) {
        setMessages(previous => previous.some(message => message.id === sentId)
          ? previous : [...previous, {
            id: sentId, sender_role: "buyer", body: "LoadLink " + draft.kind + " application",
            created_at: new Date().toISOString(), attachment_id: null,
            file_name: null, file_type: null, file_size: null,
            message_kind: "application", structured_payload: draft,
          }]);
      }
      clearPendingApplication(draft.listing_id,user.id);
      setPendingApplication(null);
      const current = new URL(window.location.href);
      current.searchParams.delete("application");
      window.history.replaceState(window.history.state, "", current.pathname + current.search + current.hash);
      void sendPushNotification(selectedConversation, "New LoadLink " + draft.kind + " application");
      forceScrollRef.current = true;
      await loadMessages(selectedConversation);
      await loadConversations(selectedConversation.id);
    } catch (applicationError) {
      setError(cleanError(applicationError, "Your application could not be sent. Please retry the same preview."));
    } finally {
      setSending(false);
    }
  }

  function discardApplicationPreview() {
    if (pendingApplication) clearPendingApplication(pendingApplication.listing_id,pendingApplication.account_id);
    setPendingApplication(null);
    const current = new URL(window.location.href);
    current.searchParams.delete("application");
    window.history.replaceState(window.history.state, "", current.pathname + current.search + current.hash);
  }

  async function sendPushNotification(conversation: Conversation, preview: string) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) return;
      await fetch("/api/push/message", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          threadId: conversation.id,
          preview: preview.slice(0, 180),
        }),
      });
    } catch {
      // Push delivery is best-effort and must never block messaging.
    }
  }

  async function sendStructuredQuote(quote: StructuredQuote) {
    if (isTransportConversation && !formalQuotesAvailable) {
      setError("The poster has not enabled formal transport quotations for this listing.");
      return;
    }
    if (!selectedConversation || sending || uploading || conversationBlocked || dailyLimitReached || potentialDealPending || potentialDealDeclined) return;
    setSending(true);
    setError("");
    try {
      const result = await supabase.rpc("send_listing_guest_structured_message", {
        p_thread_id: selectedConversation.id,
        p_access_key: selectedConversation.accessKey,
        p_kind: "quote",
        p_payload: {
          ...quote,
          listing_title: selectedConversation.listing_title,
          status: "pending",
          ...(quoteBranding.name ? { dealership_name: quoteBranding.name } : {}),
          ...(quoteBranding.logo ? { dealership_logo: quoteBranding.logo } : {}),
        },
      });
      if (result.error) throw result.error;
      void sendPushNotification(selectedConversation, `New rate quote · R${quote.amount}`);
      forceScrollRef.current = true;
      await loadMessages(selectedConversation);
      await loadConversations(selectedConversation.id);
    } catch (quoteError) {
      setError(cleanError(quoteError, "The structured quote could not be sent. Run LOADLINK-MESSAGES-V2.sql if the message upgrade is not installed yet."));
    } finally {
      setSending(false);
    }
  }

  function beginEdit(message: ChatMessage) {
    if (!selectedConversation || message.sender_role !== selectedConversation.role || message.deleted_at) return;
    const age = Date.now() - new Date(message.created_at).getTime();
    if (!Number.isFinite(age) || age > 15 * 60_000) {
      setError("Messages can be edited for 15 minutes after sending.");
      return;
    }
    setEditingMessageId(message.id);
    updateTyping(message.body);
    window.requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('[data-loadlink-message-composer="true"]')?.focus());
  }

  async function saveEditedMessage() {
    if (!selectedConversation || !editingMessageId || !text.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const result = await supabase.rpc("edit_listing_guest_message", {
        p_message_id: editingMessageId,
        p_access_key: selectedConversation.accessKey,
        p_body: text.trim(),
      });
      if (result.error) throw result.error;
      setEditingMessageId("");
      setText("");
      await loadMessages(selectedConversation);
      await loadConversations(selectedConversation.id);
    } catch (editError) {
      setError(cleanError(editError, "The message could not be edited."));
    } finally {
      setSending(false);
    }
  }

  async function deleteMessage(message: ChatMessage) {
    if (!selectedConversation || message.sender_role !== selectedConversation.role || message.deleted_at) return;
    if (!window.confirm("Delete this message for everyone? This is available for 15 minutes after sending.")) return;
    setError("");
    try {
      const result = await supabase.rpc("delete_listing_guest_message", {
        p_message_id: message.id,
        p_access_key: selectedConversation.accessKey,
      });
      if (result.error) throw result.error;
      if (editingMessageId === message.id) { setEditingMessageId(""); setText(""); }
      await loadMessages(selectedConversation);
      await loadConversations(selectedConversation.id);
    } catch (deleteError) {
      setError(cleanError(deleteError, "The message could not be deleted."));
    }
  }

  async function respondToQuote(message: ChatMessage, status: "accepted" | "declined") {
    if (!selectedConversation || message.sender_role === selectedConversation.role) return;
    setError("");
    try {
      const result = await supabase.rpc("respond_listing_guest_quote", {
        p_message_id: message.id,
        p_access_key: selectedConversation.accessKey,
        p_status: status,
      });
      if (result.error) throw result.error;
      void sendPushNotification(selectedConversation, status === "accepted" ? "Your LoadLink quote was accepted" : "Your LoadLink quote was declined");
      await loadMessages(selectedConversation);
    } catch (quoteError) {
      setError(cleanError(quoteError, "The quote response could not be saved."));
    }
  }

  async function updatePotentialDeal(status: "accepted" | "declined") {
    if (!selectedConversation || selectedConversation.role !== "owner") return;
    setError("");
    try {
      const result = await supabase.rpc("set_listing_guest_request_status", {
        p_thread_id: selectedConversation.id,
        p_access_key: selectedConversation.accessKey,
        p_status: status,
      });
      if (result.error) throw result.error;
      await loadConversations(selectedConversation.id);
      if (status === "accepted") setFolder("inbox");
      else returnToInbox();
    } catch (requestError) {
      setError(cleanError(requestError, "The potential-deal request could not be updated."));
    }
  }

  function updateTyping(nextText: string) {
    setText(nextText);
    typingActiveRef.current =
      messagePrivacy.typingIndicators && Boolean(nextText.trim());
    if (!selectedConversation || !messagePrivacy.typingIndicators) return;

    const now = Date.now();
    if (!nextText.trim() || now - lastTypingPingRef.current > 2500) {
      lastTypingPingRef.current = now;
      supabase.rpc("touch_listing_guest_presence", {
        p_thread_id: selectedConversation.id,
        p_access_key: selectedConversation.accessKey,
        p_is_typing:
          messagePrivacy.typingIndicators && Boolean(nextText.trim()),
      }).then(() => undefined);
    }

    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      typingActiveRef.current = false;
      supabase
        .rpc("touch_listing_guest_presence", {
          p_thread_id: selectedConversation.id,
          p_access_key: selectedConversation.accessKey,
          p_is_typing: false,
        })
        .then(() => undefined);
    }, 2200);
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  }

  async function sendAttachment(file: File, caption?: string) {
    if (!selectedConversation || uploading || sending) return;
    if (potentialDealDeclined) {
      setError("This potential deal was declined and can no longer receive attachments.");
      return;
    }
    if (potentialDealPending) {
      setError("Accept this potential deal before sending an attachment.");
      return;
    }
    if (conversationBlocked) {
      setError(blockState.blocked_by_me ? "Unblock this user before sending an attachment." : "This user has blocked this conversation.");
      return;
    }
    if (dailyLimitReached) {
      setError("You have used today’s 50 free messages. Upgrade to Pro to keep messaging today.");
      return;
    }
    const fileType = normaliseAttachmentType(file);
    if (!ACCEPTED_FILE_TYPES.includes(fileType)) {
      setError("Use a JPG, PNG, WEBP, PDF, Office document, text file or supported voice note.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setError("Files and voice notes must be 5 MB or smaller.");
      return;
    }

    setUploading(true);
    setUploadProgress(1);
    setFailedUpload(null);
    setError("");
    try {
      const user = await getFreshAuthenticatedUser();
      if (!user) throw new Error("Your sign-in session expired.");
      const base64 = await fileToBase64(file, setUploadProgress);
      setUploadProgress(78);
      const result = await supabase.rpc("send_listing_guest_attachment", {
        p_thread_id: selectedConversation.id,
        p_access_key: selectedConversation.accessKey,
        p_file_name: file.name,
        p_file_type: fileType,
        p_file_base64: base64,
        p_caption: caption ?? (text.trim() || null),
      });
      if (result.error) throw result.error;
      setUploadProgress(100);
      void sendPushNotification(selectedConversation, fileType.startsWith("audio/") ? "Voice note" : file.name);
      forceScrollRef.current = true;
      typingActiveRef.current = false;
      setText("");
      await recordUserActivity(fileType.startsWith("audio/") ? "voice_note_sent" : "attachment_sent", {
        entityType: "conversation",
        entityId: selectedConversation.id,
        metadata: { listingId: selectedConversation.listing_id, fileType },
      }).catch(() => undefined);
      await loadMessages(selectedConversation);
      await loadConversations(selectedConversation.id);
    } catch (uploadError) {
      setFailedUpload({ file, caption });
      setError(cleanError(uploadError, fileType.startsWith("audio/") ? "The voice note could not be sent. You can retry it below." : "The file could not be sent. You can retry it below."));
    } finally {
      setUploading(false);
      window.setTimeout(() => setUploadProgress(0), 350);
    }
  }

  async function uploadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await sendAttachment(file);
  }

  async function startRecording() {
    if (recordingPendingRef.current) return;
    if (!selectedConversation || recording || uploading || sending || conversationBlocked || dailyLimitReached || potentialDealPending || potentialDealDeclined) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice notes are not supported by this browser. You can attach an audio file instead.");
      return;
    }
    setError("");
    const requestId = ++recordingRequestRef.current;
    recordingPendingRef.current = true;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: { ideal: 1 },
          sampleRate: { ideal: 48_000 },
        },
      });
      if (requestId !== recordingRequestRef.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      const prefersMp4 = /iPad|iPhone|iPod|Macintosh/i.test(navigator.userAgent) && ("ontouchend" in window || /iPhone|iPad|iPod/i.test(navigator.userAgent));
      const preferredTypes = prefersMp4
        ? ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]
        : ["audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];
      const mimeType = preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || "";
      const options: MediaRecorderOptions = { audioBitsPerSecond: 128_000 };
      if (mimeType) options.mimeType = mimeType;
      const recorder = new MediaRecorder(stream, options);
      recordingStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      const chunks: Blob[] = [];
      recordingChunksRef.current = chunks;
      recordingCancelledRef.current = false;
      setRecordingSeconds(0);
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = () => {
        recordingCancelledRef.current = true;
        setError("The voice note recording stopped unexpectedly. Record it again.");
        if (recorder.state !== "inactive") recorder.stop();
        stream?.getTracks().forEach((track) => track.stop());
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
        setRecording(false);
      };
      recorder.onstop = () => {
        const actualType = recorder.mimeType || mimeType || "audio/webm";
        const cancelled = recordingCancelledRef.current || requestId !== recordingRequestRef.current;
        const blob = new Blob(chunks, { type: actualType });
        if (requestId !== recordingRequestRef.current) { stream?.getTracks().forEach((track) => track.stop()); return; }
        recordingChunksRef.current = [];
        recordingCancelledRef.current = false;
        stream?.getTracks().forEach((track) => track.stop());
        if (recordingStreamRef.current === stream) recordingStreamRef.current = null;
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
        setRecording(false);
        const extension = actualType.includes("mp4") ? "m4a" : actualType.includes("ogg") ? "ogg" : "webm";
        if (!cancelled && blob.size > 0) {
          const file = new File([blob], `LoadLink-voice-note-${Date.now()}.${extension}`, { type: actualType.split(";")[0] });
          void sendAttachment(file, "Voice note");
        }
      };
      // MP4 fragments may be unplayable on Safari when concatenated.
      recorder.start();
      setRecording(true);
      const startedAt = Date.now();
      recordingTimerRef.current = setInterval(() => {
        const seconds = Math.min(90, Math.floor((Date.now() - startedAt) / 1000));
        setRecordingSeconds(seconds);
        if (seconds >= 90 && recorder.state !== "inactive") recorder.stop();
      }, 1000);
    } catch (recordError) {
      stream?.getTracks().forEach((track) => track.stop());
      recordingStreamRef.current = null;
      mediaRecorderRef.current = null;
      setRecording(false);
      setError(recordError instanceof Error && /permission|denied|notallowed/i.test(recordError.message) ? "Microphone permission is required to record a voice note." : "The microphone could not be opened.");
    } finally {
      if (requestId === recordingRequestRef.current) recordingPendingRef.current = false;
    }
  }

  function stopRecording(cancel = false) {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    if (cancel) {
      recordingCancelledRef.current = true;
      recordingChunksRef.current = [];
    }
    recorder.stop();
    mediaRecorderRef.current = null;
    if (cancel) setError("Voice note cancelled.");
  }

  async function toggleArchive() {
    if (!selectedConversation || archiveBusy) return;
    const willArchive = !Boolean(selectedConversation.archived);
    setArchiveBusy(true);
    setError("");

    const archivedIds = readLocalArchivedIds();
    if (willArchive) archivedIds.add(selectedConversation.id);
    else archivedIds.delete(selectedConversation.id);
    writeLocalArchivedIds(archivedIds);
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === selectedConversation.id
          ? { ...conversation, archived: willArchive }
          : conversation,
      ),
    );

    try {
      const result = await supabase.rpc("set_listing_guest_archived", {
        p_thread_id: selectedConversation.id,
        p_access_key: selectedConversation.accessKey,
        p_archived: willArchive,
      });
      if (result.error && !/function|schema cache|does not exist/i.test(result.error.message)) {
        throw result.error;
      }
      setError(willArchive ? "Conversation archived." : "Conversation restored to the inbox.");
      if (willArchive && folder !== "archived") returnToInbox();
      if (!willArchive && folder === "archived") returnToInbox();
    } catch (archiveError) {
      setError(cleanError(archiveError, "The archive setting could not be saved."));
    } finally {
      setArchiveBusy(false);
    }
  }

  async function toggleBlock() {
    if (!selectedConversation || blockBusy) return;
    const willBlock = !blockState.blocked_by_me;
    if (willBlock && recording) stopRecording(true);
    if (willBlock && !window.confirm(`Block ${selectedConversation.other_name}? Neither person will be able to send messages until you unblock them.`)) return;
    setBlockBusy(true);
    setError("");
    try {
      const functionName = willBlock ? "block_listing_guest_user" : "unblock_listing_guest_user";
      const result = await supabase.rpc(functionName, {
        p_thread_id: selectedConversation.id,
        p_access_key: selectedConversation.accessKey,
      });
      if (result.error) throw result.error;
      setBlockState((current) => ({ ...current, blocked_by_me: willBlock }));
      setError(willBlock ? `${selectedConversation.other_name} has been blocked.` : `${selectedConversation.other_name} has been unblocked.`);
    } catch (blockError) {
      const text = cleanError(blockError, "The block setting could not be changed.");
      const rawMessage = blockError && typeof blockError === "object" && "message" in blockError
        ? String((blockError as { message?: unknown }).message || "")
        : "";
      setError(/function|schema cache|does not exist/i.test(rawMessage) ? "Run LOADLINK-PHASE-2-FINAL.sql in Supabase to enable blocking." : text);
    } finally {
      setBlockBusy(false);
    }
  }

  async function reportConversation() {
    if (!selectedConversation || reportBusy) return;
    const reason = window.prompt(
      "Briefly explain what is unsafe, misleading or inappropriate about this conversation.",
    );
    if (!reason?.trim()) return;
    if (reason.trim().length < 5) {
      setError("Add a little more detail before submitting the report.");
      return;
    }

    setReportBusy(true);
    setError("");
    try {
      const result = await supabase.rpc("report_listing_guest_conversation", {
        p_thread_id: selectedConversation.id,
        p_access_key: selectedConversation.accessKey,
        p_reason: reason.trim(),
      });
      if (result.error) throw result.error;
      setError("Report submitted privately to LoadLink for review.");
    } catch (reportError) {
      setError(
        cleanError(
          reportError,
          "The conversation report could not be submitted.",
        ),
      );
    } finally {
      setReportBusy(false);
    }
  }

  async function downloadAttachment(message: ChatMessage) {
    if (!selectedConversation || !message.attachment_id) return;
    setError("");
    try {
      const result = await supabase.rpc("get_listing_guest_attachment", {
        p_attachment_id: message.attachment_id,
        p_access_key: selectedConversation.accessKey,
      });
      if (result.error) throw result.error;
      const payload = ((result.data || []) as AttachmentPayload[])[0];
      if (!payload) throw new Error("Attachment unavailable.");

      const blob = base64ToBlob(payload.file_base64, payload.file_type);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = payload.file_name || "LoadLink attachment";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(cleanError(downloadError, "Attachment could not be opened."));
    }
  }

  function chooseConversation(conversation: Conversation) {
    if(driverRoute)onCloseDriverThread();
    selectedIdRef.current = conversation.id;
    setSelectedId(conversation.id);
    setShowDetails(false);
    setChatSearch("");
    setChatSearchOpen(false);
    setEditingMessageId("");
    setMessageMenuId("");
    window.history.replaceState({}, "", `/messages?thread=${conversation.id}`);
  }

  function returnToInbox(){returnToInboxNow()}
  function returnToInboxNow() {
    selectedIdRef.current = "";
    setSelectedId("");
    setMessages([]);
    setShowDetails(false);
    setChatSearch("");
    setChatSearchOpen(false);
    setEditingMessageId("");
    setMessageMenuId("");
    window.history.replaceState({}, "", "/messages");
  }

  if (selectedConversation && logisticsWorkspaceOpen) {
    return (
      <LogisticsMessageTools
        threadId={selectedConversation.id}
        listingTitle={selectedConversation.listing_title}
        role={selectedConversation.role}
        darkMode={darkMode}
        disabled={sending || uploading || dailyLimitReached || conversationBlocked || potentialDealPending || potentialDealDeclined}
        trigger="hidden"
        forceOpen
        onClose={() => setLogisticsWorkspaceOpen(false)}
        onSendQuote={sendStructuredQuote}
        allowStructuredQuotes={formalQuotesAvailable}
        quoteDefaults={quoteDefaults}
        savedVehicles={quoteVehicles}
        onInsert={(message) => updateTyping(text.trim() ? `${text.trim()}

${message}` : message)}
      />
    );
  }

  return (
    <main
      data-loadlink-smart-glass="true"
      data-theme={darkMode ? "dark" : "light"}
      style={{ height: "var(--loadlink-message-vh, 100dvh)", minHeight: "var(--loadlink-message-vh, 100svh)" }}
      className={`${styles.messageApp} loadlink-messages flex flex-col overflow-hidden ${
        darkMode ? "bg-[#050505] text-white" : "bg-[#eeeae0] text-black"
      }`}
    >
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} sticky={false} />

      <div className={`mx-auto grid min-h-0 w-full max-w-[1500px] flex-1 md:grid-cols-[360px_minmax(0,1fr)] ${driverRoute?"xl:grid-cols-[380px_minmax(0,1fr)]":"xl:grid-cols-[380px_minmax(0,1fr)_300px]"}`}>
        <aside
          className={`${selectedId||driverRoute ? "hidden md:flex" : "flex"} loadlink-inbox-panel min-h-0 flex-col border-r border-black/10 bg-white`}
        >
          {!selectedId ? (
            <></>
          ) : null}
          <div className={`${styles.inboxHeader} min-w-0 border-b border-black/10 p-4 sm:p-5`}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold tracking-[-.025em]">Messages</h2>
              </div>
              <span className="rounded-full bg-black px-3 py-1.5 text-xs font-black text-[#f6b800]">
                {conversations.reduce(
                  (total, conversation) => total + conversation.unreadCount,
                  0,
                )}{" "}
                unread
              </span>
            </div>

            <label className="mt-5 block">
              <span className="sr-only">Search conversations</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search messages or listings"
                className={`${styles.inboxSearch} h-12 w-full min-w-0 rounded-full border border-current/10 bg-current/[.03] px-4 text-sm font-medium outline-none focus:border-[#f6b800]`}
              />
            </label>
            <div data-loadlink-folder-tabs="v2619-fixed" className="loadlink-folder-tabs mt-3 grid min-w-0 grid-cols-[0.8fr_1.35fr_0.9fr] gap-2" role="tablist" aria-label="Conversation folders">
              <button type="button" role="tab" aria-selected={folder === "inbox"} onClick={() => { setFolder("inbox"); setQuery(""); }} className={`min-w-0 whitespace-nowrap rounded-xl border px-2 py-2.5 text-[10px] font-black transition ${folder === "inbox" ? "border-[#f6b800] bg-[#f6b800] text-black shadow-sm" : darkMode ? "border-white/12 bg-[#0b0b0b] text-white/62" : "border-black/10 bg-white text-black/62"}`}>Inbox</button>
              <button type="button" role="tab" aria-selected={folder === "potential"} onClick={() => { setFolder("potential"); setQuery(""); }} className={`min-w-0 whitespace-nowrap rounded-xl border px-2 py-2.5 text-[10px] font-black transition ${folder === "potential" ? "border-[#f6b800] bg-[#f6b800] text-black shadow-sm" : darkMode ? "border-white/12 bg-[#0b0b0b] text-white/62" : "border-black/10 bg-white text-black/62"}`}>Potential Deals{potentialDealCount ? <span className="ml-1.5 opacity-65">{potentialDealCount}</span> : null}</button>
              <button type="button" role="tab" aria-selected={folder === "archived"} onClick={() => { setFolder("archived"); setQuery(""); }} className={`min-w-0 whitespace-nowrap rounded-xl border px-2 py-2.5 text-[10px] font-black transition ${folder === "archived" ? "border-[#f6b800] bg-[#f6b800] text-black shadow-sm" : darkMode ? "border-white/12 bg-[#0b0b0b] text-white/62" : "border-black/10 bg-white text-black/62"}`}>Archived{archivedCount ? <span className="ml-1.5 opacity-65">{archivedCount}</span> : null}</button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {unifiedInboxItems.length ? (
              unifiedInboxItems.map((item)=>{
                if(item.kind==="service"){
                  const t=item.thread;
                  return <button key={"service-"+t.id} type="button" onClick={()=>{selectedIdRef.current="";setSelectedId("");setMessages([]);onOpenServiceThread(t.id)}}
                    className={styles.conversationRow+" flex w-full items-center gap-3 border-b p-4 text-left "+(darkMode?"border-white/10 bg-[#111]":"border-black/5 bg-white")}>
                    <Avatar name={t.name} photo={null} size="h-12 w-12"/>
                    <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2">
                      <strong className="truncate text-sm font-semibold">{t.name}</strong>
                      <span className="text-[10px] opacity-60">{formatConversationDate(t.updated_at)}</span></span>
                      <span className="mt-1 block truncate text-xs opacity-75">Service enquiry · {t.business}</span>
                    </span>
                    {t.unread>0?<span className="rounded-full bg-[#f6b800] px-2 text-xs font-bold text-black">{t.unread}</span>:null}
                  </button>;
                }
                if(item.kind==="recruitment"){
                  const t=item.thread;
                  return <button key={`recruitment-${t.id}`} type="button" onClick={()=>{selectedIdRef.current="";setSelectedId("");setMessages([]);onOpenRecruitmentThread(t.id)}} className={`${styles.conversationRow} flex w-full items-center gap-3 border-b p-4 text-left ${darkMode?"border-white/10 bg-[#111]":"border-black/5 bg-white"}`}><Avatar name={t.name} photo={null} size="h-12 w-12"/><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><strong className="truncate text-sm font-semibold">{t.name}</strong><span className="text-[10px] opacity-60">{formatConversationDate(t.updated_at)}</span></span><span className="mt-1 block truncate text-xs opacity-75">{t.title}</span><span className="mt-1 block text-xs opacity-60">{t.status.replaceAll("_"," ")}</span></span></button>
                }
                if(item.kind==="driver"){
                  const t=item.thread;
                  const other=t.driver_user_id===currentUserId?t.enquirer_name:t.driver_name;
                  return <button key={`driver-${t.id}`} type="button" onClick={()=>{selectedIdRef.current="";setSelectedId("");setMessages([]);onOpenDriverThread(t.id)}}
                    className={`${styles.conversationRow} flex w-full items-center gap-3 border-b p-4 text-left transition ${darkMode?"border-white/10 bg-[#111] hover:bg-[#191919]":"border-black/5 bg-white hover:bg-[#f8f6f0]"}`}>
                    <Avatar name={other} photo={messageAvatars[`driver:${t.id}`]||null} size="h-12 w-12"/>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2"><strong className="truncate text-sm font-semibold">{other}</strong><span className="text-[10px] text-black/40">{formatConversationDate(t.updated_at)}</span></span>
                      <span className="mt-1 inline-flex rounded-full bg-[#f6b800] px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-black">Driver</span>
                      <span className="mt-1 block truncate text-xs text-black/50">LoadLink driver conversation</span>
                    </span>
                  </button>
                }
                const conversation=item.conversation;
                const active = conversation.id === selectedId;
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => chooseConversation(conversation)}
                    className={`${styles.conversationRow} flex w-full gap-3 border-b border-black/5 p-4 text-left transition ${
                      active ? "bg-[#fff4c7]" : "bg-white hover:bg-[#f8f6f0]"
                    }`}
                  >
                    <Avatar
                      name={conversation.other_name}
                      photo={messageAvatars[`listing:${conversation.id}`]||conversation.other_photo}
                      size="h-12 w-12"
                      online={Boolean(
                        isRecentlyActive(conversation.other_last_seen, presenceNow),
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <strong className="truncate text-sm font-semibold">
                          {conversation.other_name}
                        </strong>
                        <span className="shrink-0 text-[10px] font-bold text-black/40">
                          {formatConversationDate(conversation.last_message_at)}
                        </span>
                      </span>
                      <span className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${(listingKinds[conversation.listing_id]==="contract"||/contract/i.test(conversation.listing_title))?"bg-[#269c58] text-white":"bg-[#2f9f5b] text-white"}`}>{(listingKinds[conversation.listing_id]==="contract"||/contract/i.test(conversation.listing_title))?"Contract":"Job"}</span>
                        <span className="min-w-0 truncate text-xs font-medium opacity-55">{conversation.listing_title}</span>
                      </span>
                      <span className="mt-1 flex items-center justify-between gap-3">
                        <span
                          className={`truncate text-xs ${conversation.unreadCount ? "font-black text-black" : "font-medium text-black/50"}`}
                        >
                          {messagePrivacy.notificationPreviews
                            ? `${conversation.last_message_has_attachment ? "Attachment · " : ""}${conversation.last_message || "Start the conversation"}`
                            : conversation.unreadCount
                              ? "New message"
                              : "Message preview hidden"}
                        </span>
                        {conversation.unreadCount ? (
                          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#f6b800] px-1 text-[10px] font-black text-black">
                            {conversation.unreadCount > 99
                              ? "99+"
                              : conversation.unreadCount}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                );
              })
            ) : (loading || !inboxChecked) && !inboxFetchError ? (
              <div className="space-y-2 p-4" role="status" aria-label="Retrieving your chats">
                {[0, 1, 2, 3].map(index => (
                  <div key={index} className="flex items-center gap-3 rounded-xl border border-black/[.04] bg-white px-2 py-4">
                    <div className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-black/[.07]" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="h-3 w-1/2 animate-pulse rounded-full bg-black/[.08]" />
                      <div className="h-2.5 w-4/5 animate-pulse rounded-full bg-black/[.05]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : inboxFetchError && !inboxChecked ? (
              <div className="p-7 text-center">
                <p className="text-sm font-semibold">Your chats could not sync. Existing messages have not been deleted.</p>
                <button type="button" onClick={() => { setInboxFetchError(false); setConnectionRetry(value => value + 1); }}
                  className="mt-4 min-h-11 rounded-full border border-black/15 bg-white px-6 text-xs font-bold">Retry connection</button>
              </div>
            ) : (
              <div className="p-7 text-center">
                <p className="text-sm font-semibold">{query.trim() ? "No matching conversations" : folder === "archived" ? "Nothing archived yet" : folder === "potential" ? "No pending enquiries" : "Nothing in your inbox yet"}</p>
              </div>
            )}
          </div>
        </aside>

        <section
          className={`${selectedId||driverRoute ? "flex" : "hidden md:flex"} loadlink-chat-panel min-h-0 flex-col bg-[#f3f0e8]`}
         data-loadlink-mobile-chat-fit="true" data-loadlink-unified-thread={driverRoute?"driver":selectedConversation?"listing":"none"}>
          {driverRoute?.service||driverRoute?.provider ? (serviceUser?<ServiceConversation key={serviceUser+(driverRoute.service||driverRoute.provider)} provider={driverRoute.provider} thread={driverRoute.service} onBack={onCloseDriverThread}/>:null) : driverRoute?.application ? <RecruitmentConversation key={driverRoute.application} applicationId={driverRoute.application} onBack={onCloseDriverThread}/> : driverRoute ? <DriverMessagesInbox key={driverRoute.thread||driverRoute.profile} profileId={driverRoute.profile} threadId={driverRoute.thread} onBack={onCloseDriverThread}/> : selectedConversation ? (
            <>
              <header className="loadlink-chat-header flex min-h-[78px] items-center gap-3 border-b border-black/10 bg-white px-3 py-3 md:px-5">
                <button
                  type="button"
                  onClick={returnToInbox}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-black/10 text-xl font-black md:hidden"
                  aria-label="Back to conversations"
                >
                  <LoadLinkIcon name="chevronLeft" size={18} className="inline-block shrink-0 align-middle" />
                </button>
                <DealerUpdateAvatar
                  listingId={selectedConversation.listing_id}
                  name={selectedConversation.other_name}
                  photo={messageAvatars[`listing:${selectedConversation.id}`]||selectedConversation.other_photo}
                  online={Boolean(isRecentlyActive(selectedConversation.other_last_seen, presenceNow))}
                  darkMode={darkMode}
                />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-base font-bold md:text-lg">
                    {selectedConversation.other_name}
                  </h2>
                  <p
                    className={`truncate text-xs font-bold ${selectedConversation.other_typing ? "text-[#168b42]" : "text-black/45"}`}
                  >
                    {activityText(selectedConversation, presenceNow)}
                  </p>
                  <p className="hidden truncate text-[11px] font-semibold text-black/40 sm:block">
                    {replyText(selectedConversation.average_reply_minutes)}
                  </p>

                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={requestChatCall}
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-black/10 bg-white text-black md:w-auto md:px-4"
                    aria-label="Start voice call">
                    <PhoneIcon /><span className="ml-2 hidden text-xs font-black md:inline">Call</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleBlock()}
                    disabled={blockBusy}
                    className={`hidden h-10 items-center justify-center rounded-full border px-4 text-[10px] font-black uppercase md:flex ${blockState.blocked_by_me ? "border-red-500 bg-red-50 text-red-600" : "border-black/10 bg-white text-black"}`}
                  >
                    {blockBusy ? "Saving…" : blockState.blocked_by_me ? "Unblock" : "Block"}
                  </button>
                  <button type="button" onClick={() => setChatSearchOpen((value) => !value)} className="flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-white text-black" aria-label="Search this conversation" aria-expanded={chatSearchOpen}><SearchIcon /></button>
                  <button
                    type="button"
                    onClick={() => setShowDetails((value) => !value)}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-white text-black xl:hidden"
                    aria-label="Conversation details"
                    aria-expanded={showDetails}
                  >
                    <InfoIcon />
                  </button>
                </div>
              </header>

              <div className={`loadlink-listing-context flex min-h-[40px] items-center gap-2 border-b px-3 py-1.5 md:px-5 ${darkMode ? "border-white/10 bg-[#0b0b0b]" : "border-black/10 bg-white"}`}>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black text-[#f6b800]"><BriefcaseIcon /></span>
                <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black uppercase ${starterPost?.listing_kind==="contract"?"bg-[#269c58] text-white":"bg-[#2f9f5b] text-white"}`}>{starterPost?.listing_kind==="contract"?"Contract":"Job"}</span>
                <p className="min-w-0 flex-1 truncate text-[11px] font-semibold">{selectedConversation.listing_title}</p>
                {dueForClosure?<button type="button" onClick={()=>setChatExitPrompt({listingId:selectedConversation.listing_id,threadId:selectedConversation.id,title:selectedConversation.listing_title,listingKind:starterPost?.listing_kind==="contract"?"contract":"job"})} className="shrink-0 rounded-lg border border-[#efb919] px-2 py-1.5 text-[10px] font-bold text-[#936b00]">Confirm completed</button>:null}
                {workCompleted?<span className="shrink-0 rounded-full bg-[#daf3df] px-2 py-1 text-[10px] font-bold text-[#247c45]">Completed</span>:null}
                <Link href={`/listing/${selectedConversation.listing_id}`} className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[9px] font-semibold uppercase ${darkMode ? "border-white/15 text-white/75" : "border-black/10 text-black/70"}`}>View</Link>
              </div>

              {potentialDealPending ? (
                <>
                  <div className={`flex min-h-[44px] items-center justify-between gap-3 border-b px-3 py-2 text-xs font-medium md:px-5 ${darkMode ? "border-white/10 bg-[#121212] text-white" : "border-black/10 bg-[#f6f6f6] text-black"}`}>
                    <span className="min-w-0 truncate"><strong>Potential deal</strong><span className={darkMode ? "text-white/50" : "text-black/50"}> · new listing enquiry</span></span>
                    <button type="button" onClick={() => setPotentialDealReviewOpen((value) => !value)} className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold ${darkMode ? "border-white/20 bg-[#242424] text-white" : "border-black/10 bg-white text-black"}`}>{potentialDealReviewOpen ? "Close" : "Review"}</button>
                  </div>
                  {potentialDealReviewOpen ? (
                    <div className={`grid grid-cols-2 gap-2 border-b px-3 py-2 md:max-w-none md:px-5 ${darkMode ? "border-white/10 bg-[#101010]" : "border-black/10 bg-white"}`}>
                      <button type="button" onClick={() => void updatePotentialDeal("accepted")} className="min-w-0 min-h-11 rounded-xl bg-black px-3 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f6b800]">Accept deal</button>
                      <button type="button" onClick={() => void updatePotentialDeal("declined")} className={`min-w-0 min-h-11 rounded-xl border px-3 text-xs font-semibold ${darkMode ? "border-white/20 bg-[#202020] text-white" : "border-black/15 bg-white text-black"}`}>Decline</button>
                    </div>
                  ) : null}
                </>
              ) : null}

              {potentialDealDeclined ? (
                <div className="border-b border-black/10 bg-[#f5f3ed] px-4 py-3 text-xs font-bold text-black/55 md:px-5">This potential deal was declined. The conversation is read-only.</div>
              ) : null}

              {chatSearchOpen ? (
                <div className="flex items-center gap-2 border-b border-black/10 bg-white px-3 py-2 md:px-5"><SearchIcon /><input autoFocus value={chatSearch} onChange={(event) => setChatSearch(event.target.value)} placeholder="Search messages, rates or files" className="h-10 min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none" /><span className="hidden text-[10px] font-bold text-black/40 sm:inline">{chatSearch.trim() ? `${searchedMessages.length} found` : ""}</span><button type="button" onClick={() => { setChatSearch(""); setChatSearchOpen(false); }} className="h-9 w-9 rounded-full border border-black/10 text-sm font-black" aria-label="Close"><LoadLinkIcon name="close" size={18} className="inline-block shrink-0 align-middle" /></button></div>
              ) : null}

              {conversationBlocked ? (
                <div className="flex items-center justify-between gap-3 border-b border-red-300 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">
                  <span>{workCompleted ? "This work was confirmed completed by the original poster. The conversation is archived in History." : blockState.blocked_by_me ? "You blocked this user. Unblock them to continue the conversation." : "This user blocked the conversation. New messages are disabled."}</span>
                  {blockState.blocked_by_me ? <button type="button" onClick={() => void toggleBlock()} className="shrink-0 border border-red-500 px-3 py-2 text-[10px] font-black uppercase">Unblock</button> : null}
                </div>
              ) : null}

              {showDetails ? (
                <section
                  role="dialog"
                  aria-modal="true"
                  aria-label="Chat settings"
                  data-loadlink-chat-settings-open="true"
                  className={`fixed inset-x-0 bottom-0 top-20 z-[900] flex min-h-0 flex-col overflow-hidden xl:hidden ${darkMode ? "bg-[#0c0d0c] text-white" : "bg-[#f8f7f4] text-[#171717]"}`}
                >
                  <header className={`flex h-[62px] shrink-0 items-center justify-between gap-3 border-b px-4 ${darkMode ? "border-white/10 bg-[#121312]" : "border-black/10 bg-white"}`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <button type="button" onClick={() => setShowDetails(false)} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${darkMode ? "border-white/15" : "border-black/10"}`} aria-label="Back to conversation">
                        <LoadLinkIcon name="chevronLeft" size={19} />
                      </button>
                      <h2 className="truncate text-[17px] font-bold tracking-[-.02em]">Chat settings</h2>
                    </div>
                    <button type="button" autoFocus onClick={() => setShowDetails(false)} className={`flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${darkMode ? "border-white/15" : "border-black/10"}`} aria-label="Close chat settings">
                      <LoadLinkIcon name="close" size={16} /> Close
                    </button>
                  </header>
                  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5 [-webkit-overflow-scrolling:touch]">
                    <div className="mx-auto w-full max-w-[560px]">
                      <ConversationDetails darkMode={darkMode} conversation={selectedConversation} blockState={blockState} blockBusy={blockBusy} reportBusy={reportBusy} archiveBusy={archiveBusy} onToggleArchive={toggleArchive} onToggleBlock={toggleBlock} onReport={reportConversation} />
                    </div>
                  </div>
                </section>
              ) : null}

              <div
                ref={messageViewportRef}
                className={`loadlink-message-viewport loadlink-chat-wallpaper relative min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain px-3 py-5 sm:px-5 md:px-8 ${darkMode ? "bg-[#090909]" : "bg-[#f8f9fa]"}`}
              >
                {chatCalls.error ? <div className="ll-call-history-retry" role="status">{chatCalls.error} <button type="button" onClick={chatCalls.retry}>Retry</button></div> : null}
                {messages.length === 0 && chatTimeline.length === 0 && threadError ? (
                  <div className="mx-auto max-w-sm py-8 text-center" role="alert"><p className="text-sm">{threadError}</p><button type="button" className="mt-3 rounded-lg border border-current/20 px-4 py-2 text-sm font-semibold" onClick={()=>void loadMessages(selectedConversation,true)}>Retry</button></div>
                ) : !threadChecked && messages.length === 0 && chatTimeline.length === 0 ? (
                  <div className="mx-auto max-w-sm py-8 text-center text-sm opacity-65" role="status">Loading messages…</div>
                ) : chatTimeline.length ? (
                  <div className="mx-auto max-w-3xl space-y-3">
                    {chatTimeline.map((entry, index) => {
                      const previousEntry = chatTimeline[index - 1];
                      const showEntryDay = !previousEntry || new Date(previousEntry.created_at).toDateString() !== new Date(entry.created_at).toDateString();
                      if (entry.kind === "call") return <div key={entry.key}>
                        {showEntryDay ? <div className="my-5 flex justify-center"><span className="ll-chat-day">{new Intl.DateTimeFormat("en-ZA", { weekday: "short", day: "2-digit", month: "short" }).format(new Date(entry.created_at))}</span></div> : null}
                        <ChatCallCard call={entry.call} onCall={requestChatCall} />
                      </div>;
                      const message = entry.message;
                      const mine = message.sender_role === selectedConversation.role;
                      const recipientSeenAt = selectedConversation.other_last_seen ? new Date(selectedConversation.other_last_seen).getTime() : 0;
            const messageSentAt = new Date(message.created_at).getTime();
            const seen = mine && Number.isFinite(recipientSeenAt) && recipientSeenAt >= messageSentAt;
                      const showDay = showEntryDay;
                      return (
                        <div key={message.id}>
                          {showDay ? (
                            <div className="my-5 flex justify-center">
                              <span className="rounded-full border border-black/5 bg-white/80 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-black/45">
                                {new Intl.DateTimeFormat("en-ZA", {
                                  weekday: "short",
                                  day: "2-digit",
                                  month: "short",
                                }).format(new Date(message.created_at))}
                              </span>
                            </div>
                          ) : null}
                          <div
                            className={`flex items-end gap-2 ${mine ? "justify-end" : "justify-start"}`}
                          >
                            {!mine ? (
                              <Avatar
                                name={selectedConversation.other_name}
                                photo={messageAvatars[`listing:${selectedConversation.id}`]||selectedConversation.other_photo}
                                size="h-8 w-8"
                                online={isRecentlyActive(selectedConversation.other_last_seen, presenceNow)}
                              />
                            ) : null}
                            <div
                              className={`relative min-w-0 max-w-[calc(100%_-_2.75rem)] break-words [overflow-wrap:anywhere] sm:max-w-[72%] ${
                                message.message_kind === "application" && !message.deleted_at
                                  ? "rounded-lg bg-transparent p-0 shadow-none"
                                  : mine
                                    ? "rounded-2xl rounded-br-sm bg-black px-4 py-3 text-white shadow-sm"
                                    : "rounded-2xl rounded-bl-sm border border-black/5 bg-white px-4 py-3 text-black shadow-sm"
                              }`}
                            >
                              {message.deleted_at ? (
                                <p className={`text-sm italic ${mine ? "text-white/55" : "text-black/45"}`}>Message deleted</p>
                              ) : message.message_kind === "application" && message.structured_payload ? (
                                <LoadLinkApplicationCard application={message.structured_payload as LoadLinkApplication} />
                              ) : message.message_kind === "quote" && message.structured_payload ? (
                                <QuoteMessageCard message={message} mine={mine} canRespond={!mine} branding={quoteBranding} onRespond={(status) => void respondToQuote(message, status)} />
                              ) : message.attachment_id ? (
                                message.file_type?.startsWith("audio/") ? (
                                  <VoiceAttachment message={message} accessKey={selectedConversation.accessKey} mine={mine} onError={setError} />
                                ) : (
                                  <DocumentAttachmentCard message={message} mine={mine} onOpen={() => void downloadAttachment(message)} />
                                )
                              ) : null}
                              {!message.deleted_at && message.message_kind !== "quote" && message.message_kind !== "application" && message.body && (!message.attachment_id || message.body !== "Shared an attachment") ? (
                                <p className="whitespace-pre-wrap break-words text-sm font-medium leading-6">{message.body}</p>
                              ) : null}
                              <div className={`mt-1.5 flex items-center justify-end gap-1 text-[9px] font-semibold ${message.message_kind === "application" && !message.deleted_at ? (darkMode ? "text-white/65" : "text-black/55") : mine ? "text-white/45" : "text-black/35"}`}>
                                {message.edited_at && !message.deleted_at ? <span>edited ·</span> : null}<span>{formatClock(message.created_at)}</span>{mine ? <span className={seen ? "font-black text-[#f6b800]" : ""} aria-label={seen ? "Seen" : "Sent"}>{seen ? "Seen" : "Sent"}<LoadLinkIcon name={seen ? "checkDouble" : "check"} size={12} /></span> : null}
                                {!message.deleted_at ? <button type="button" onClick={() => setMessageMenuId((current) => current === message.id ? "" : message.id)} className={`ml-1 flex h-5 w-6 items-center justify-center rounded-md text-[13px] leading-none ${message.message_kind === "application" && !message.deleted_at ? (darkMode ? "text-white/70 hover:bg-white/10" : "text-black/55 hover:bg-black/5") : mine ? "text-white/55 hover:bg-white/10" : "text-black/40 hover:bg-black/5"}`} aria-label="Message options" aria-expanded={messageMenuId === message.id}>•••</button> : null}
                              </div>
                              {!message.deleted_at && messageMenuId === message.id ? (
                                <div className={`absolute bottom-7 right-2 z-20 min-w-[126px] overflow-hidden rounded-xl border p-1 shadow-xl ${mine ? "border-white/15 bg-[#171717] text-white" : "border-black/10 bg-white text-black"}`}>
                                  {mine && message.message_kind !== "quote" && message.message_kind !== "application" && Date.now() - new Date(message.created_at).getTime() <= 15 * 60_000 ? <><button type="button" onClick={() => { beginEdit(message); setMessageMenuId(""); }} className={`block w-full rounded-lg px-3 py-2 text-left text-[10px] font-semibold ${mine ? "hover:bg-white/10" : "hover:bg-black/[.04]"}`}>Edit</button><button type="button" onClick={() => { setMessageMenuId(""); void deleteMessage(message); }} className="block w-full rounded-lg px-3 py-2 text-left text-[10px] font-semibold text-red-500 hover:bg-red-500/10">Delete</button></> : null}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {selectedConversation.other_typing ? (
                      <div className="flex items-end justify-start gap-2">
                        <Avatar name={selectedConversation.other_name} photo={messageAvatars[`listing:${selectedConversation.id}`]||selectedConversation.other_photo} size="h-8 w-8" online />
                        <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm border border-black/5 bg-white px-4 py-3 shadow-sm">
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-black/40 [animation-delay:-.2s]" />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-black/40 [animation-delay:-.1s]" />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-black/40" />
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center px-5 text-center">
                    <div className="max-w-sm">
                      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-black text-[#f6b800]">
                        <MessageIcon />
                      </div>
                      <h3 className="mt-5 text-2xl font-black">{chatSearch.trim() ? "No matching messages" : "Start the conversation"}</h3>
                      <p className="mt-2 text-sm leading-6 text-black/50">{chatSearch.trim() ? "Try a different search." : "Ask about availability, location, timing, price or the requirements for this listing."}</p>
                    </div>
                  </div>
                )}
              </div>

              {error ? (
                <div className="border-t border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                  <span>{error}</span>
                  {/connection interrupted|took too long|messages could not load|network|timeout/i.test(error) ? (
                    <button type="button" onClick={() => {
                      setError("");
                      setConnectionRetry((value) => value + 1);
                      if (selectedConversation) void loadMessages(selectedConversation, true);
                    }} className="ml-3 inline-flex min-h-9 items-center rounded-full border border-red-300 px-3 text-xs font-bold">Retry</button>
                  ) : null}
                </div>
              ) : null}

              {showStarterSuggestions && selectedConversation && !conversationBlocked && !potentialDealDeclined ? (
                <div className={`border-t px-3 py-2.5 ${darkMode ? "border-white/10 bg-[#0c0c0c]" : "border-black/10 bg-[#fbfaf7]"}`}>
                  <div className="mx-auto flex max-w-3xl items-center gap-2">
                    <span className={`shrink-0 text-[9px] font-semibold uppercase tracking-[.12em] ${darkMode ? "text-white/40" : "text-black/40"}`}>Suggested</span>
                    <div className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto">
                      {starterMessages(selectedConversation).map((suggestion) => (
                        <button key={suggestion} type="button" aria-label={suggestion} title={suggestion} onClick={() => { updateTyping(suggestion); setShowStarterSuggestions(false); }} className={`shrink-0 rounded-full border px-3 py-2 text-[10px] font-semibold ${darkMode ? "border-white/12 bg-white/[.04] text-white/80" : "border-black/10 bg-white text-black/75"}`}>{suggestion.length > 58 ? `${suggestion.slice(0, 58)}…` : suggestion}</button>
                      ))}
                    </div>
                    <button type="button" onClick={() => setShowStarterSuggestions(false)} className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm ${darkMode ? "text-white/45" : "text-black/40"}`} aria-label="Hide suggested messages"><LoadLinkIcon name="close" size={18} className="inline-block shrink-0 align-middle" /></button>
                  </div>
                </div>
              ) : null}

              {selectedConversation ? (
                <div data-loadlink-job-timing-toast="v272">
                  <JobTimingToast listingId={selectedConversation.listing_id} conversationId={selectedConversation.id} listingTitle={selectedConversation.listing_title} darkMode={darkMode} onFollowUp={(message) => updateTyping(message)} />
                </div>
              ) : null}
              {applicationIdentityNeeded&&pendingApplication?<IdentityRequirementPanel level={"full"} access={applicationIdentityNeeded} onReady={()=>setApplicationIdentityNeeded(null)}/>:null}
              {pendingApplication && selectedConversation?.role === "buyer" &&
                pendingApplication.listing_id === selectedConversation.listing_id ? (
                <section data-loadlink-application-composer="true"
                  aria-label="Review application before sending"
                  className={`max-h-[45dvh] overflow-y-auto border-t px-3 py-3 sm:px-5 ${darkMode ? "border-white/10 bg-[#101010]" : "border-black/10 bg-[#faf9f6]"}`}>
                  <div className="mx-auto max-w-3xl">
                    <p className={`mb-2 text-xs font-semibold ${darkMode ? "text-white/70" : "text-black/60"}`}>
                      Review your application · Not sent
                    </p>
                    <LoadLinkApplicationCard application={pendingApplication} preview />
                    <div className="mt-3 flex gap-2">
                      <button type="button" onClick={discardApplicationPreview}
                        className={`min-h-11 rounded-lg border px-4 text-xs font-semibold ${darkMode ? "border-white/20 text-white" : "border-black/15 text-black"}`}>
                        Cancel
                      </button>
                      <button type="button" disabled={sending || uploading || dailyLimitReached ||
                        potentialDealDeclined || potentialDealPending || conversationBlocked}
                        onClick={() => void sendApplicationPreview()}
                        className="min-h-11 flex-1 rounded-lg bg-[#f6b800] px-4 text-xs font-semibold text-black disabled:opacity-40">
                        {sending ? "Sending…" : "Send application"}
                      </button>
                    </div>
                  </div>
                </section>
              ) : null}

              <form
                onSubmit={send}
                className="loadlink-chat-composer border-t border-black/10 bg-white/55 p-2.5 pb-[max(.65rem,env(safe-area-inset-bottom))] backdrop-blur-2xl sm:p-3"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_FILE_TYPES.join(",")}
                  onChange={uploadFile}
                  className="hidden"
                />
                {editingMessageId ? <div className="mx-auto mb-2 flex max-w-3xl items-center justify-between gap-3 rounded-xl border border-black/10 bg-[#f7f4ed] px-3 py-2 text-[10px] font-bold"><span>Editing message · changes are allowed for 15 minutes after sending.</span><button type="button" onClick={() => { setEditingMessageId(""); setText(""); }} className="font-black uppercase">Cancel</button></div> : null}
                {uploading && uploadProgress ? <div className="mx-auto mb-2 max-w-3xl"><div className="h-1.5 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-[#f6b800] transition-[width]" style={{ width: `${uploadProgress}%` }} /></div><p className="mt-1 text-right text-[9px] font-bold text-black/40">Uploading {uploadProgress}%</p></div> : null}
                {failedUpload && !uploading ? <div className="mx-auto mb-2 flex max-w-3xl items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[10px] font-bold text-red-700"><span className="min-w-0 truncate">{failedUpload.file.type.startsWith("audio/") ? "Voice note" : failedUpload.file.name} failed to send.</span><span className="flex shrink-0 gap-2"><button type="button" onClick={() => void sendAttachment(failedUpload.file, failedUpload.caption)} className="rounded-lg bg-red-600 px-3 py-1.5 font-black text-white">Retry</button><button type="button" onClick={() => setFailedUpload(null)} className="rounded-lg border border-red-300 px-2 py-1.5 font-black">Dismiss</button></span></div> : null}
                <div className="mx-auto flex w-full max-w-3xl items-end gap-2">
                  <div className={`loadlink-message-input min-w-0 flex-1 rounded-[22px] border px-4 py-2.5 shadow-sm focus-within:border-[#f6b800] ${darkMode ? "border-white/15 bg-[#171717] text-white" : "border-black/10 bg-white text-[#171717]"}`}>
                    <textarea
                      value={text}
                      onChange={(event) => updateTyping(event.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      data-loadlink-message-composer="true"
                      placeholder={
                        potentialDealDeclined
                          ? "Potential deal declined"
                          : potentialDealPending
                            ? "Accept this potential deal to reply"
                            : conversationBlocked
                          ? "Messaging is blocked"
                          : dailyLimitReached
                            ? "Daily free message limit reached"
                            : recording
                              ? "Recording voice note…"
                              : uploading
                                ? "Sending attachment…"
                                : "Message"
                      }
                      rows={1}
                      maxLength={4000}
                      disabled={sending || uploading || dailyLimitReached || conversationBlocked || potentialDealPending || potentialDealDeclined}
                      className={`max-h-28 min-h-7 w-full resize-none bg-transparent py-1 text-[15px] font-medium leading-6 outline-none disabled:opacity-50 ${darkMode ? "text-white caret-[#f6b800] placeholder:text-white/45" : "text-[#171717] caret-[#b98b00] placeholder:text-black/45"}`}
                    />
                  </div>
                  {text.trim() || editingMessageId ? (
                    <button
                      type="submit"
                      disabled={!text.trim() || sending || uploading || dailyLimitReached || conversationBlocked || potentialDealPending || potentialDealDeclined}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#f6b800] text-black shadow-sm transition active:scale-95 disabled:bg-black/10 disabled:text-black/25"
                      aria-label={editingMessageId ? "Save edited message" : "Send message"}
                    >
                      {sending ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-black/20 border-t-black" /> : <SendIcon />}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => recording ? stopRecording(false) : void startRecording()}
                      disabled={sending || uploading || dailyLimitReached || conversationBlocked || potentialDealPending || potentialDealDeclined}
                      className={`flex h-11 shrink-0 items-center justify-center rounded-full border text-xs font-black ${recording ? "min-w-[76px] border-red-500 bg-red-500 px-3 text-white" : "w-11 border-black/10 bg-[#f3f0e8] text-black"} disabled:opacity-40`}
                      aria-label={recording ? "Stop and send voice note" : "Record voice note"}
                    >
                      {recording ? recordingTime(recordingSeconds) : <MicrophoneIcon />}
                    </button>
                  )}
                </div>
              </form>
            </>
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-center">
              <div className="max-w-md">
                <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-black text-[#f6b800]">
                  <MessageIcon large />
                </div>
                <h2 className="mt-6 text-4xl font-black tracking-[-.05em]">
                  Your logistics conversations in one place
                </h2>
                <p className="mt-4 text-sm font-medium leading-7 text-black/50">
                  Select a conversation to message a listing owner or respond to
                  someone interested in your post.
                </p>
              </div>
            </div>
          )}
        </section>

        {!driverRoute ? <aside className="loadlink-details-panel hidden min-h-0 overflow-y-auto border-l border-black/10 bg-white p-5 xl:block">
          {selectedConversation ? (
            <ConversationDetails darkMode={darkMode} conversation={selectedConversation} blockState={blockState} blockBusy={blockBusy} reportBusy={reportBusy} archiveBusy={archiveBusy} onToggleArchive={toggleArchive} onToggleBlock={toggleBlock} onReport={reportConversation} />
          ) : null}
        </aside> : null}
      </div>
      {chatExitPrompt ? <JobConversationStatusDialog listingId={chatExitPrompt.listingId} threadId={chatExitPrompt.threadId} listingTitle={chatExitPrompt.title} listingKind={chatExitPrompt.listingKind} onCompleted={()=>setWorkCompleted(true)} onExit={()=>setChatExitPrompt(null)}/> : null}
    </main>
  );
}

function VoiceAttachment({ message, accessKey, mine, onError }: { message: ChatMessage; accessKey: string; mine: boolean; onError: (message: string) => void }) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [waveform, setWaveform] = useState<WaveformBar[]>(() => defaultWaveformBars());
  const [loadFailed, setLoadFailed] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<0.5 | 1 | 1.5 | 2>(1);
  const audioRef = useRef<HTMLAudioElement>(null);
  const attachmentRef = useRef<HTMLDivElement>(null);
  const autoplayRef = useRef(false);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  // Prefetch voice notes near the visible chat so mobile Play receives a user gesture.
  useEffect(() => {
    const element = attachmentRef.current;
    if (!element || !message.attachment_id || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        void loadVoiceNote(false);
      }
    }, { rootMargin: "250px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  // Only rerun when a different voice attachment is opened.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message.attachment_id, accessKey]);

  useEffect(() => {
    if (!url || !autoplayRef.current) return;
    autoplayRef.current = false;
    const timer = window.setTimeout(() => {
      void audioRef.current?.play().catch(() => { setPlaying(false); /* iOS can require a fresh tap. */ });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [url]);

  async function loadVoiceNote(playAfterLoad = false, forceReload = false) {
    if (!message.attachment_id || loading) return;
    if (url && !forceReload) {
      if (playAfterLoad) void audioRef.current?.play().catch(() => { setPlaying(false); /* iOS can require a fresh tap. */ });
      return;
    }
    if (forceReload && url) { URL.revokeObjectURL(url); setUrl(""); }
    setLoading(true);
    setLoadFailed(false);
    try {
      const result = await supabase.rpc("get_listing_guest_attachment", {
        p_attachment_id: message.attachment_id,
        p_access_key: accessKey,
      });
      if (result.error) throw result.error;
      const payload = ((result.data || []) as AttachmentPayload[])[0];
      if (!payload) throw new Error("Voice note unavailable.");
      const blob = base64ToBlob(payload.file_base64, payload.file_type);
      void audioWaveform(blob).then(setWaveform).catch(() => undefined);
      autoplayRef.current = playAfterLoad;
      setUrl(URL.createObjectURL(blob));
    } catch (error) {
      setLoadFailed(true);
      onError(cleanError(error, "Voice note could not be opened. Tap Retry on the voice note."));
    } finally {
      setLoading(false);
    }
  }

  async function togglePlayback() {
    if (!url) {
      await loadVoiceNote(true);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) { audio.playbackRate = playbackRate; await audio.play().catch(() => onError("This voice note could not play. Tap Play to retry.")); }
    else audio.pause();
  }

  function seek(event: ReactMouseEvent<HTMLButtonElement>) {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  }

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div ref={attachmentRef} className={`loadlink-voice-note mb-2 w-full min-w-0 max-w-full rounded-2xl border px-3 py-2.5 ${mine ? "border-white/15 bg-white/10" : "border-black/10 bg-[#f7f4ed]"}`}>
      {url ? (
        <audio
          ref={audioRef}
          src={url}
          preload="metadata"
          onError={() => { setPlaying(false); setLoadFailed(true); onError("This audio format is not supported on this device. Try another browser or re-record in MP4."); }}
          className="hidden"
          onLoadedMetadata={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
          onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
          onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime || 0)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => { setPlaying(false); setCurrentTime(0); }}
        />
      ) : null}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void togglePlayback()}
          disabled={loading}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-sm transition active:scale-95 ${mine ? "bg-[#f6b800] text-black" : "bg-black text-[#f6b800]"}`}
          aria-label={playing ? "Pause voice note" : "Play voice note"}
        >
          {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current/25 border-t-current" /> : <PlayPauseIcon playing={playing} />}
        </button>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={seek}
            disabled={!url || !duration}
            className="flex h-9 w-full items-center gap-[2px] overflow-hidden disabled:cursor-default"
            aria-label="Seek voice note"
          >
            {waveform.map((bar, index) => {
              const active = index / waveform.length <= progress;
              return (
                <span
                  key={`${message.id}-wave-${index}`}
                  className={`w-[3px] min-w-[2px] rounded-full transition-colors ${active ? "bg-[#f6b800]" : mine ? "bg-white/35" : "bg-black/25"}`}
                  style={{ height: `${bar.height}%` }}
                />
              );
            })}
          </button>
          <div className={`mt-0.5 flex items-center justify-between gap-3 text-[10px] font-bold ${mine ? "text-white/58" : "text-black/48"}`}>
            <span>{url ? timeLabel(currentTime) : "Voice note"}</span>
            <span className="flex items-center gap-2">{loadFailed ? <button type="button" onClick={() => void loadVoiceNote(false, true)} className="font-black underline">Retry</button> : null}<span data-loadlink-voice-speeds="v2619-fixed" className="flex items-center gap-1" aria-label="Voice note playback speed">
                  {([0.5, 1, 1.5, 2] as const).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => { setPlaybackRate(rate); if (audioRef.current) audioRef.current.playbackRate = rate; }}
                      className={`min-w-[30px] rounded-full border px-1.5 py-0.5 text-[9px] font-black transition ${playbackRate === rate ? "border-[#f6b800] bg-[#f6b800] text-black" : "border-current/20"}`}
                      aria-label={`Play voice note at ${rate}x speed`}
                    >
                      {rate}x
                    </button>
                  ))}
                </span><span>{duration ? timeLabel(duration) : ""}</span></span>
          </div>
        </div>
      </div>
    </div>
  );
}

function documentKind(message: ChatMessage) {
  const name = (message.file_name || "").toLowerCase();
  if (/\bpod\b|proof[- _]?of[- _]?delivery/.test(name)) return "Proof of delivery";
  if (/invoice|tax[- _]?invoice/.test(name)) return "Invoice";
  if (/quote|quotation/.test(name)) return "Quotation";
  if (message.file_type?.startsWith("image/")) return "Photo";
  return "Document";
}

function DocumentAttachmentCard({ message, mine, onOpen }: { message: ChatMessage; mine: boolean; onOpen: () => void }) {
  const kind = documentKind(message);
  return (
    <button type="button" onClick={onOpen} className={`mb-2 w-full rounded-2xl border p-3 text-left ${mine ? "border-white/15 bg-white/10" : "border-black/10 bg-[#f7f4ed]"}`}>
      <div className="flex items-center gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${mine ? "bg-[#f6b800] text-black" : "bg-black text-[#f6b800]"}`}><PaperclipIcon /></span>
        <span className="min-w-0 flex-1"><span className={`block text-[9px] font-black uppercase tracking-wide ${mine ? "text-white/50" : "text-black/45"}`}>{kind}</span><strong className="mt-0.5 block truncate text-xs font-black">{message.file_name || kind}</strong><span className={`mt-0.5 block text-[10px] font-semibold ${mine ? "text-white/55" : "text-black/45"}`}>Open</span></span>
      </div>
    </button>
  );
}

function QuoteMessageCard({ message, mine, canRespond, branding, onRespond }: { message: ChatMessage; mine: boolean; canRespond: boolean; branding: QuoteBranding; onRespond: (status: "accepted" | "declined") => void }) {
  const payload = (message.structured_payload || {}) as QuotePayload;
  const status = payload.status || "pending";
  const unitText = payload.unit === "km" ? "per km" : payload.unit === "ton" ? "per ton" : payload.unit === "day" ? "per day" : "total trip";
  const brandName = String(payload.dealership_name || branding.name || "").trim();
  const brandLogo = String(payload.dealership_logo || branding.logo || "").trim();
  const statusClass = status === "accepted" ? "bg-emerald-500/15 text-emerald-500" : status === "declined" ? "bg-red-500/15 text-red-500" : mine ? "bg-white/10 text-white/60" : "bg-black/5 text-black/55";
  return (
    <div className={`loadlink-quote-card w-full min-w-0 max-w-full overflow-hidden rounded-2xl border ${mine ? "border-white/15 bg-white/[.06]" : "border-black/10 bg-[#fffaf0]"}`}>
      <div className={`flex items-center gap-2 border-b px-3 py-2 ${mine ? "border-white/10" : "border-black/10"}`}>
        {brandLogo ? <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1"><LoadLinkImage src={brandLogo} alt={brandName ? `${brandName} logo` : "Dealership logo"} className="h-full w-full object-contain" /></span> : null}
        <div className="min-w-0 flex-1"><strong className="block truncate text-[10px] font-black">{brandName || "Rate quote"}</strong><span className={`block text-[8px] font-semibold ${mine ? "text-white/45" : "text-black/40"}`}>{brandName ? "Dealership quote" : "Structured quote"}</span></div>
        <span className="flex h-7 w-[76px] shrink-0 items-center justify-center overflow-hidden rounded-md bg-white px-1.5"><LoadLinkImage src="/images/loadlink-logo-light.png" alt="LoadLink" className="h-full w-full object-contain" /></span>
      </div>
      <div className="p-3">
        <div className="flex items-center justify-between gap-3"><strong className="text-[10px] font-black uppercase tracking-wide">Quote</strong><span className={`rounded-full px-2 py-1 text-[8px] font-black uppercase ${statusClass}`}>{status}</span></div>
        <p className="mt-2 text-2xl font-black">R{payload.amount || "—"} <span className={`text-[9px] font-bold ${mine ? "text-white/50" : "text-black/45"}`}>{unitText}</span></p>
        <div className={`mt-2 grid gap-1 text-[9px] font-semibold ${mine ? "text-white/65" : "text-black/60"}`}>{payload.vehicle ? <span><strong>Vehicle:</strong> {payload.vehicle}</span> : null}{payload.route ? <span><strong>Route:</strong> {payload.route}</span> : null}{payload.availability ? <span><strong>Available:</strong> {payload.availability}</span> : null}<span><strong>VAT:</strong> {(payload.vat || "not_applicable").replace("_", " ")}</span>{payload.terms ? <span><strong>Terms:</strong> {payload.terms}</span> : null}</div>
        {canRespond && status === "pending" ? <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={() => onRespond("declined")} className={`h-9 rounded-xl border text-[9px] font-black uppercase ${mine ? "border-white/20" : "border-black/15"}`}>Decline</button><button type="button" onClick={() => onRespond("accepted")} className="h-9 rounded-xl bg-[#f6b800] text-[9px] font-black uppercase text-black">Accept</button></div> : null}
      </div>
    </div>
  );
}

function DealerUpdateAvatar({ name, photo }: { listingId: string; name: string; photo?: string | null; online?: boolean; darkMode: boolean }) {
  return <Avatar name={name} photo={photo} size="h-11 w-11" />;
}

function Avatar({
  name,
  photo,
  size,
  online = false,
}: {
  name: string;
  photo?: string | null;
  size: string;
  online?: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || "")
      .join("")
      .toUpperCase() || "LL";

  return (
    <span aria-label={`${name} profile picture`} className={`relative ${size} shrink-0`} style={{ aspectRatio: "1 / 1" }}>
      <span className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-full bg-black text-xs font-black text-[#f6b800] ring-1 ring-[#f6b800]/35">
        {photo && !imageFailed ? (
          <LoadLinkImage
            src={photo}
            alt={`${name} profile`}
            className="absolute inset-0 block h-full w-full rounded-full object-cover"
            style={{ aspectRatio: "1 / 1" }}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <span aria-hidden="true">{initials}</span>
        )}
      </span>
      {online ? (
        <span
          className="absolute bottom-[-1px] right-[-1px] h-3.5 w-3.5 rounded-full border-2 border-white bg-[#25b85a] shadow-sm"
          aria-label="Active in messages"
        />
      ) : null}
    </span>
  );
}

function ConversationDetails({
  darkMode,
  conversation,
  blockState,
  blockBusy,
  reportBusy,
  archiveBusy,
  onToggleArchive,
  onToggleBlock,
  onReport,
}: {
  darkMode: boolean;
  conversation: Conversation;
  blockState: BlockState;
  blockBusy: boolean;
  reportBusy: boolean;
  archiveBusy: boolean;
  onToggleArchive: () => Promise<void>;
  onToggleBlock: () => Promise<void>;
  onReport: () => Promise<void>;
}) {
  const muted = darkMode ? "text-white/55" : "text-black/55";
  const border = darkMode ? "border-white/12" : "border-black/10";
  const action = `flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-center text-xs font-semibold transition active:scale-[.99] ${border}`;
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const sync = () => {
      try {
        const stored = JSON.parse(window.localStorage.getItem("loadlink-pinned-conversations-v1") || "[]");
        setPinned(Array.isArray(stored) && stored.includes(conversation.id));
      } catch { setPinned(false); }
    };
    sync();
    window.addEventListener("loadlink:pins-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("loadlink:pins-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, [conversation.id]);

  function togglePin() {
    try {
      const stored: unknown = JSON.parse(window.localStorage.getItem("loadlink-pinned-conversations-v1") || "[]");
      const ids = new Set<string>(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
      if (ids.has(conversation.id)) ids.delete(conversation.id);
      else ids.add(conversation.id);
      window.localStorage.setItem("loadlink-pinned-conversations-v1", JSON.stringify([...ids]));
      setPinned(ids.has(conversation.id));
      window.dispatchEvent(new Event("loadlink:pins-changed"));
      window.dispatchEvent(new Event("loadlink-pins-updated"));
    } catch { /* Storage may be unavailable in private browsing. */ }
  }


  return (
    <div className={darkMode ? "text-white" : "text-black"} data-loadlink-conversation-info="true">

      <div className="flex items-center gap-3 pb-4">
        <Avatar
          name={conversation.other_name}
          photo={conversation.other_photo}
          size="h-12 w-12"
          online={isRecentlyActive(conversation.other_last_seen)}
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-bold">{conversation.other_name}</h3>
          <p className={`mt-1 truncate text-xs font-medium ${muted}`}>{activityText(conversation)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Link href={`/listing/${conversation.listing_id}`} className="flex min-h-11 items-center justify-center rounded-xl bg-[#f6b800] px-3 text-center text-xs font-bold text-black">
          View listing
        </Link>
        <button type="button" aria-pressed={pinned} onClick={togglePin} className={action}>
          <LoadLinkIcon name="pin" size={17} /> {pinned ? "Unpin chat" : "Pin chat"}
        </button>
        <button type="button" onClick={() => void onToggleArchive()} disabled={archiveBusy} className={`${action} disabled:opacity-45`}>
          <ArchiveIcon /> {archiveBusy ? "Saving…" : conversation.archived ? "Restore" : "Archive"}
        </button>
        {conversation.other_phone ? (
          <a href={`tel:${conversation.other_phone.replace(/\s/g, "")}`} className={action}>
            <PhoneIcon /> Call contact
          </a>
        ) : <div aria-hidden="true" />}
      </div>

      <div className={`mt-5 border-t pt-4 ${border}`}>
        <h4 className="mb-3 text-xs font-bold uppercase tracking-[.08em]">Conversation details</h4>
        <div className="grid gap-3 text-sm">
          <div>
            <p className={`text-[11px] font-semibold ${muted}`}>Related listing</p>
            <p className="mt-1 break-words font-semibold">{conversation.listing_title}</p>
          </div>
          <div className={`border-t pt-3 ${border}`}>
            <p className={`text-[11px] font-semibold ${muted}`}>Response pattern</p>
            <p className="mt-1 font-medium">{replyText(conversation.average_reply_minutes)}</p>
          </div>
        </div>
      </div>

      <details className={`group mt-5 rounded-xl border ${border}`}>
        <summary className={`flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden`}>
          Privacy and safety
          <LoadLinkIcon name="chevronDown" size={17} className="transition-transform group-open:rotate-180" />
        </summary>
        <div className={`border-t px-4 pb-4 pt-3 ${border}`}>
          <p className="text-sm font-semibold">Private conversation</p>
          <p className={`mt-1 text-xs leading-5 ${muted}`}>Messages and attachments are visible only to participants in this conversation.</p>
          <p className={`mt-3 text-xs leading-5 ${muted}`}>Confirm listing details before paying. Never share passwords or verification codes.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => void onToggleBlock()} disabled={blockBusy || blockState.blocked_by_other} className={`${action} disabled:opacity-45`}>
              {blockBusy ? "Saving…" : blockState.blocked_by_me ? "Unblock" : blockState.blocked_by_other ? "Blocked" : "Block"}
            </button>
            <button type="button" onClick={() => void onReport()} disabled={reportBusy} className={`${action} border-red-500/40 text-red-500 disabled:opacity-45`}>
              {reportBusy ? "Sending…" : "Report"}
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}

function PlayPauseIcon({ playing }: { playing: boolean }) {
  return playing ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6.5" y="5" width="4" height="14" rx="1" />
      <rect x="13.5" y="5" width="4" height="14" rx="1" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.8v12.4c0 .85.94 1.36 1.65.9l9.1-6.2a1.08 1.08 0 0 0 0-1.8l-9.1-6.2A1.08 1.08 0 0 0 8 5.8Z" />
    </svg>
  );
}

function SearchIcon() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" /><path d="m16 16 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>; }
function BriefcaseIcon() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16v12H4V7Zm5 0V4h6v3M4 12h16" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>; }

function InfoIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
      <path d="M12 10.7v5.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="7.5" r="1.1" fill="currentColor" />
    </svg>
  );
}

function ArchiveIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7.5h16v11A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5v-11Z" stroke="currentColor" strokeWidth="2" />
      <path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h15A1.5 1.5 0 0 1 21 4.5v3H3v-3ZM9 11h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MessageIcon({ large = false }: { large?: boolean }) {
  const size = large ? 34 : 24;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3v-3.7A2 2 0 0 1 3 14.6V6a2 2 0 0 1 2-2Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M7 9h10M7 12h7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PaperclipIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="m20.5 11.5-7.8 7.8a5 5 0 0 1-7.1-7.1l8.5-8.5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-2.8-2.8l7.8-7.8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MicrophoneIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="8" y="3" width="8" height="12" rx="4" stroke="currentColor" strokeWidth="2" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="m4 4 17 8-17 8 3-8-3-8Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M7 12h14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M7.2 3h3l1.5 4-2 1.5a15 15 0 0 0 5.8 5.8l1.5-2 4 1.5v3A3.2 3.2 0 0 1 17.8 20C10.2 20 4 13.8 4 6.2A3.2 3.2 0 0 1 7.2 3Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
