"use client";
import ContactNumberVerification from "@/components/ContactNumberVerification";
import {requireVerifiedContacts} from "@/lib/contactVerificationClient";
import {contactEnforcementEnabled} from "@/lib/contactVerification";

import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";

import LoadLinkIcon from "@/components/LoadLinkIcon";
import LoadLinkImage from "@/components/LoadLinkImage";

import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";

import Link from "next/link";
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import LoadLinkLoading from "@/components/LoadLinkLoading";
import MfaSecurityCard from "@/components/MfaSecurityCard";
import PasswordStrengthMeter from "@/components/PasswordStrengthMeter";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import { clearActiveAccountState, syncAccountState } from "@/lib/accountState";
import { isAuthenticatedUser, loginHref } from "@/lib/auth";
import { refreshLoadLinkAccount } from "@/lib/loadLinkAccountStore";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import { SOUTH_AFRICAN_PROVINCES } from "@/lib/southAfricaLocations";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import { profileRowToMessagePrivacy, writeMessagePrivacy } from "@/lib/messagePrivacy";
import { enableLoadLinkPush, getLoadLinkPushState, type PushState } from "@/lib/pushNotifications";
import { enableBrowserAlerts, getBrowserAlertState, type BrowserAlertState } from "@/lib/browserAlerts";

type SettingsView = "overview" | "profile" | "work" | "notifications" | "messages" | "security" | "billing" | "team";

type PreferenceKey =
  | "email_notifications"
  | "chat_notifications"
  | "listing_notifications"
  | "marketing_notifications"
  | "message_activity_visible"
  | "message_typing_indicators"
  | "message_requests_enabled"
  | "message_notification_previews";
type ProfileForm = {
  full_name: string;
  phone: string;
  whatsapp_number: string;
  company_name: string;
  job_title: string;
  city: string;
  province: string;
  bio: string;
  avatar_url: string;
  email_notifications: boolean;
  chat_notifications: boolean;
  listing_notifications: boolean;
  marketing_notifications: boolean;
  message_activity_visible: boolean;
  message_typing_indicators: boolean;
  message_requests_enabled: boolean;
  message_notification_previews: boolean;
  verification_status: string;
  subscription_plan: string;
};

const EMPTY: ProfileForm = {
  full_name: "", phone: "", whatsapp_number: "", company_name: "", job_title: "", city: "", province: "", bio: "", avatar_url: "",
  email_notifications: true, chat_notifications: true, listing_notifications: true, marketing_notifications: false,
  message_activity_visible: true, message_typing_indicators: true, message_requests_enabled: true, message_notification_previews: false,
  verification_status: "not_started", subscription_plan: "standard",
};

const PROFILE_FIELDS: (keyof ProfileForm)[] = ["full_name", "phone", "whatsapp_number", "company_name", "job_title", "city", "province", "bio"];
const ACCEPTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export default function AccountSettingsPage() {
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [user, setUser] = useState<User | null>(null);
  const [form, setForm] = useState<ProfileForm>(EMPTY);
  const [savedForm, setSavedForm] = useState<ProfileForm>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [preferenceSaving, setPreferenceSaving] = useState<PreferenceKey | null>(null);
  const [hasDriverProfile, setHasDriverProfile] = useState(false);
  const [settingsView, setSettingsView] = useState<SettingsView>("overview");

  const [pushState, setPushState] = useState<PushState>("disabled");
  const [pushBusy, setPushBusy] = useState(false);
  const [browserAlertState, setBrowserAlertState] = useState<BrowserAlertState>("disabled");
  const [browserAlertBusy, setBrowserAlertBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const dirty = useMemo(() => PROFILE_FIELDS.some((key) => form[key] !== savedForm[key]), [form, savedForm]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function load() {
    if (!isSupabaseConfigured) { setMessage("Profile settings are temporarily unavailable. Please try again later."); setLoading(false); return; }
    const { data: { user: currentUser } } = await supabase.auth.getUser();
    if (!isAuthenticatedUser(currentUser)) { window.location.href = loginHref("/account/settings"); return; }
    setUser(currentUser);
    const columns = "*";
    const [{ data, error }, { data: driverProfile }] = await Promise.all([
      supabase.from("profiles").select(columns).eq("id", currentUser.id).maybeSingle(),
      supabase.from("driver_profiles").select("id").eq("user_id", currentUser.id).maybeSingle(),
    ]);
    setHasDriverProfile(Boolean(driverProfile?.id));
    if (error && !isMissingSchemaError(error.message)) setMessage(friendlyError(error));
    const metadata = currentUser.user_metadata || {};
    const next: ProfileForm = {
      ...EMPTY,
      full_name: String(data?.full_name || metadata.full_name || metadata.name || ""),
      phone: String(data?.phone || ""), whatsapp_number: String(data?.whatsapp_number || ""), company_name: String(data?.company_name || ""), job_title: String(data?.job_title || ""),
      city: String(data?.city || ""), province: String(data?.province || ""), bio: String(data?.bio || ""), avatar_url: String(data?.avatar_url || metadata.avatar_url || metadata.picture || ""),
      email_notifications: data?.email_notifications ?? true, chat_notifications: data?.chat_notifications ?? true, listing_notifications: data?.listing_notifications ?? true, marketing_notifications: data?.marketing_notifications ?? false,
      message_activity_visible: data?.message_activity_visible ?? true,
      message_typing_indicators: data?.message_typing_indicators ?? true,
      message_requests_enabled: data?.message_requests_enabled ?? true,
      message_notification_previews: data?.message_notification_previews ?? false,
      verification_status: String(data?.verification_status || "not_started"), subscription_plan: String(data?.subscription_plan || "standard"),
    };
    setForm(next); setSavedForm(next);
    writeMessagePrivacy(profileRowToMessagePrivacy(next as unknown as Record<string, unknown>));
    setLoading(false);
  }

  useEffect(() => {
    const syncHash = () => {
      const hash = window.location.hash;
      if (hash === "#message-privacy") setSettingsView("messages");
      else if (hash === "#notifications") setSettingsView("notifications");
      else if (hash === "#work") setSettingsView("work");
      else if (hash === "#billing") setSettingsView("billing");
      else if (hash === "#security") setSettingsView("security");
      else if (hash === "#team") setSettingsView("team");
      else if (hash === "#profile") setSettingsView("profile");
      else setSettingsView("overview");
    };
    const initialSync = window.setTimeout(syncHash, 0);
    window.addEventListener("hashchange", syncHash);
    const initialLoad = window.setTimeout(() => void load(), 0);
    getLoadLinkPushState().then(setPushState).catch(() => undefined);
    const permissionSync = window.setTimeout(() => setBrowserAlertState(getBrowserAlertState()), 0);
    return () => { window.clearTimeout(initialSync); window.clearTimeout(initialLoad); window.clearTimeout(permissionSync); window.removeEventListener("hashchange", syncHash); };
  }, []);

  function field<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) { setForm((current) => ({ ...current, [key]: value })); }

  function rpcPayload(source: ProfileForm, userId: string) {
    return {
      id: userId, full_name: source.full_name.trim(), phone: source.phone.trim(), whatsapp_number: source.whatsapp_number.trim(), company_name: source.company_name.trim(), job_title: source.job_title.trim(),
      city: source.city.trim(), province: source.province, bio: source.bio.trim(), avatar_url: source.avatar_url,
      email_notifications: source.email_notifications, chat_notifications: source.chat_notifications, listing_notifications: source.listing_notifications, marketing_notifications: source.marketing_notifications,
      message_activity_visible: source.message_activity_visible,
      message_typing_indicators: source.message_typing_indicators,
      message_requests_enabled: source.message_requests_enabled,
      message_notification_previews: source.message_notification_previews,
      updated_at: new Date().toISOString(),
    };
  }

  async function savePreference(key: PreferenceKey, value: boolean) {
    if (!user || preferenceSaving) return;
    const previous = form[key];
    const nextSaved = { ...savedForm, [key]: value };
    setForm((current) => ({ ...current, [key]: value }));
    setPreferenceSaving(key); setMessage("");
    try {
      const { error } = await supabase.rpc("loadlink_update_my_profile", { p_payload: rpcPayload(nextSaved, user.id) });
      if (error) throw error;
      setSavedForm(nextSaved);
      if (key.startsWith("message_")) {
        writeMessagePrivacy({
          activityVisible: nextSaved.message_activity_visible,
          typingIndicators: nextSaved.message_typing_indicators,
          allowNewRequests: nextSaved.message_requests_enabled,
          notificationPreviews: nextSaved.message_notification_previews,
        });
      }
      setMessage("Preference saved.");
    } catch (error) {
      setForm((current) => ({ ...current, [key]: previous }));
      setMessage(friendlyError(error, "The preference could not be saved."));
    } finally { setPreferenceSaving(null); }
  }

  async function enablePush() {
    if (pushBusy || pushState === "enabled") return;
    setPushBusy(true); setMessage("");
    try {
      const next = await enableLoadLinkPush();
      setPushState(next);
      if (next === "enabled") setMessage("This device is subscribed to push notifications. Actual delivery depends on the LoadLink notification service.");
      else if (next === "blocked") setMessage("Push notifications are blocked in this browser's notification settings.");
      else if (next === "unconfigured") setMessage("Push notifications are temporarily unavailable. Please try again later.");
      else if (next === "unsupported") setMessage("This browser does not support web push notifications.");
    } catch (error) {
      setMessage(friendlyError(error, "Push notifications could not be enabled."));
    } finally { setPushBusy(false); }
  }

  async function activateBrowserAlerts() {
    if (browserAlertBusy || browserAlertState === "enabled") return;
    setBrowserAlertBusy(true);
    try {
      const next = await enableBrowserAlerts();
      setBrowserAlertState(next);
      if (next === "enabled") setMessage("Browser alerts enabled while LoadLink is open. Alerts when the browser is closed require phone push delivery.");
      else if (next === "blocked") setMessage("Allow notifications in your browser or phone settings.");
      else setMessage("Browser alerts are not available in this browser.");
    } catch {
      setMessage("Browser alerts could not be enabled. Check notification permissions.");
    } finally {
      setBrowserAlertBusy(false);
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (!user || saving) return;
    const phone = normaliseSouthAfricanPhone(form.phone);
    const whatsapp = form.whatsapp_number.trim() ? normaliseSouthAfricanPhone(form.whatsapp_number) : "";
    if (form.phone.trim() && !phone) { setMessage("Enter a valid South African cellphone number, such as 0821234567 or +27821234567."); return; }
    if (form.whatsapp_number.trim() && !whatsapp) { setMessage("Enter a valid South African WhatsApp number."); return; }
    if (form.city.trim() && !form.province.trim()) { setMessage("Select the province for your city or town."); return; }

    setSaving(true); setMessage("");
    const clean = { ...form, phone, whatsapp_number: whatsapp };
    try {
      await requireVerifiedContacts([phone,whatsapp]);
      const payload = rpcPayload(clean, user.id);
      const { error } = await supabase.rpc("loadlink_update_my_profile", { p_payload: payload });
      if (error) throw error;
      await supabase.auth.updateUser({ data: { full_name: payload.full_name, avatar_url: payload.avatar_url } });
      setForm(clean); setSavedForm(clean);
      await Promise.allSettled([syncAccountState(), refreshLoadLinkAccount()]);
      window.dispatchEvent(new Event("loadlink-profile-updated"));
      setMessage("Your profile settings have been saved.");
    } catch (error) { setMessage(friendlyError(error, "Profile settings could not be saved.")); }
    finally { setSaving(false); }
  }

  async function uploadAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !user) return;
    if (!ACCEPTED_IMAGE_TYPES.has(file.type) || file.size > 5 * 1024 * 1024) { setMessage("Choose a JPEG, PNG or WebP image smaller than 5 MB."); return; }
    setUploading(true); setMessage("");
    try {
      const processed = await resizeAvatar(file);
      const path = `${user.id}/avatar-${Date.now()}.webp`;
      const { error } = await supabase.storage.from("profile-media").upload(path, processed, { upsert: false, contentType: "image/webp" });
      if (error) throw error;
      const { data } = supabase.storage.from("profile-media").getPublicUrl(path);
      const next = { ...savedForm, avatar_url: data.publicUrl };
      const { error: profileError } = await supabase.rpc("loadlink_update_my_profile", { p_payload: rpcPayload(next, user.id) });
      if (profileError) throw profileError;
      await supabase.auth.updateUser({ data: { avatar_url: data.publicUrl } });
      const oldPath = profileMediaPath(savedForm.avatar_url);
      if (oldPath && oldPath !== path) await supabase.storage.from("profile-media").remove([oldPath]).catch(() => undefined);
      setForm((current) => ({ ...current, avatar_url: data.publicUrl }));
      setSavedForm(next);
      await refreshLoadLinkAccount();
      window.dispatchEvent(new Event("loadlink-profile-updated"));
      setMessage("Profile picture updated.");
    } catch (error) { setMessage(friendlyError(error, "Profile picture could not be uploaded.")); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  async function updatePassword() {
    if (password.length < 12 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) { setMessage("Use at least 12 characters with upper/lowercase, a number and a symbol."); return; }
    if (password !== confirmPassword) { setMessage("The two passwords do not match."); return; }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) { setMessage(friendlyError(error, "The password could not be updated.")); return; }
    setPassword(""); setConfirmPassword(""); setMessage("Password updated successfully.");
  }

  async function signOut() { await supabase.auth.signOut(); clearActiveAccountState(); window.location.href = "/"; }

  function requestDeletion() {
    if (!user) return;
    const confirmed = window.confirm("Request account deletion? LoadLink support will confirm the request before any account or listing is removed.");
    if (!confirmed) return;
    const subject = encodeURIComponent("LoadLink account deletion request");
    const body = encodeURIComponent(`Please review my LoadLink account deletion request.\n\nAccount email: ${user.email || "Not available"}\nUser ID: ${user.id}\n\nI understand that LoadLink must confirm how my listings and conversations will be handled before deletion.`);
    window.location.href = `mailto:loadlinksouthafrica@gmail.com?subject=${subject}&body=${body}`;
  }

  const initials = useMemo(() => form.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "LL", [form.full_name]);
  const googleOnly = Boolean(user?.identities?.some((identity) => identity.provider === "google")) && !user?.identities?.some((identity) => identity.provider === "email");
  const page = darkMode ? "bg-black text-white" : "bg-[#f4efe3] text-black";
  const surface = darkMode ? "rounded-[24px] border-white/10 bg-[#0b0b0b]" : "rounded-[24px] border-black/10 bg-white";
  const input = `mt-2 h-12 w-full rounded-xl border px-4 text-sm font-semibold outline-none transition focus:border-[#f6b800] ${darkMode ? "border-white/15 bg-black text-white" : "border-black/15 bg-[#fffdf8] text-black"}`;
  const textarea = `${input} min-h-28 py-3`;
  const muted = darkMode ? "text-white/55" : "text-black/55";

  if (loading) return <LoadLinkLoading />;


  return (
    <main data-loadlink-settings="20261021" data-theme={darkMode ? "dark" : "light"} className={`min-h-screen ${page}`}>
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />

      <section className="mx-auto max-w-6xl px-4 py-7 sm:px-5 md:px-8 md:py-10">
        <div className="max-w-3xl">
          <h1 className="text-3xl font-semibold tracking-[-.035em] md:text-4xl">Settings</h1>
          <p className={`mt-1.5 text-sm font-semibold leading-6 ${muted}`}>Manage your account, work and privacy.</p>
        </div>


        <div className="ll-settings-shell" data-overview={settingsView === "overview"}>


        <div className="ll-settings-content">
        {dirty && settingsView === "profile" ? <p className={`mt-4 text-sm font-medium ${muted}`}>You have unsaved profile changes.</p> : null}
        {message ? <div role="status" className={`mt-5 max-w-3xl rounded-xl border p-3 text-sm font-medium ${darkMode ? "border-white/10 bg-white/[.035]" : "border-black/10 bg-white"}`}>{message}</div> : null}

        {settingsView === "overview" ? (
          <div className="ll-settings-overview ll-settings-modern">
            <button
              type="button"
              className="ll-settings-person"
              onClick={() => { setSettingsView("profile"); window.history.replaceState(null, "", "#profile"); }}
            >
              <span className="ll-settings-photo">
                {form.avatar_url ? <LoadLinkImage src={form.avatar_url} alt="Your profile" className="h-full w-full object-cover" /> : initials}
              </span>
              <span className="min-w-0 flex-1">
                <strong>{form.full_name || "Your account"}</strong>
                <span>{user?.email}</span>
              </span>
              <LoadLinkIcon name="chevronRight" size={18} />
            </button>

            {([
              {
                heading: "Account",
                rows: [
                  ["profile", "user", "Profile", "Personal information and profile picture"],
                  ["work", "truck", "Work", "Driver details and your listings"],
                  ["billing", "wallet", "Plan and billing", "Your package, payments and access"],
                  ...(form.subscription_plan.toLowerCase().includes("dealer") ? [["team", "users", "Dealership", "Team and business access"]] : []),
                ],
              },
              {
                heading: "Preferences",
                rows: [
                  ["notifications", "bell", "Notifications", "Email, chat and listing alerts"],
                  ["messages", "message", "Messages", "Privacy and message preferences"],
                ],
              },
              {
                heading: "Privacy & security",
                rows: [
                  ["security", "lock", "Security and privacy", "Password, cookies and account access"],
                ],
              },
            ] as Array<{ heading: string; rows: Array<[SettingsView, import("@/components/LoadLinkIcon").LoadLinkIconName, string, string]> }>).map((group) => (
              <section key={group.heading} className="ll-settings-group" aria-label={group.heading}>
                <h2 className="ll-settings-group-heading">{group.heading}</h2>
                <div className="ll-settings-menu">
                  {group.rows.map(([view, icon, title, copy]) => (
                    <button
                      key={view}
                      type="button"
                      data-loadlink-settings-option="true"
                      onClick={() => {
                        setSettingsView(view);
                        window.history.replaceState(null, "", `#${view === "messages" ? "message-privacy" : view}`);
                      }}
                    >
                      <span className="ll-settings-row-icon"><LoadLinkIcon name={icon} size={19} /></span>
                      <span className="ll-settings-row-copy"><strong>{title}</strong><small>{copy}</small></span>
                      <LoadLinkIcon name="chevronRight" size={16} />
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <button
            type="button"
            className="ll-settings-mobile-back"
            onClick={() => { setSettingsView("overview"); window.history.replaceState(null, "", window.location.pathname); }}
          >
            <LoadLinkIcon name="chevronLeft" size={16} /> All settings
          </button>
        )}

        {settingsView === "profile" ? (
          <div id="profile" className="mt-6 grid max-w-3xl gap-5">

            <form onSubmit={saveProfile} className={`border p-5 md:p-7 ${surface}`}>
              <div className="mb-6 flex items-center gap-4"><div className="ll-settings-photo">{form.avatar_url ? <LoadLinkImage src={form.avatar_url} alt="Your profile" className="h-full w-full object-cover" /> : initials}</div><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => void uploadAvatar(event)} className="hidden" /><button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="rounded-full border border-current/20 px-4 py-2.5 text-xs font-semibold">{uploading ? "Uploading…" : "Change photo"}</button></div>
              <h2 className="text-xl font-bold">Profile details</h2>
              <p className={`mt-2 text-sm ${muted}`}>Keep your name, contact number and location up to date.</p>
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <Field label="Full name"><input required value={form.full_name} onChange={(event) => field("full_name", event.target.value)} className={input} /></Field>
                <Field label="City or town"><SouthAfricaLocationInput value={form.city} onChange={(value, selected) => { field("city", value); if (selected?.province) field("province", selected.province); }} darkMode={darkMode} allowAllSouthAfrica={false} className={input} /></Field>
                <Field label="Province"><select value={form.province} onChange={(event) => field("province", event.target.value)} className={input}><option value="">Select province</option>{SOUTH_AFRICAN_PROVINCES.map((province) => <option key={province}>{province}</option>)}</select></Field>
                <Field label="Cellphone number"><input value={form.phone} onChange={(event) => field("phone", event.target.value)} inputMode="tel" placeholder="0821234567" className={input} /></Field><ContactNumberVerification phone={form.phone} label="Cellphone number"/>
              </div>

              <details className="group mt-5 border-t border-current/10 pt-4"><summary className="flex cursor-pointer items-center gap-3 text-sm font-semibold">Work details and WhatsApp<LoadLinkIcon name="chevronDown" size={16} className="ml-auto shrink-0 transition-transform group-open:rotate-180" /></summary><div className="mt-4 grid gap-4 md:grid-cols-2">
                <Field label="Job title or role"><input value={form.job_title} onChange={(event) => field("job_title", event.target.value)} placeholder="Owner, driver, fleet manager" className={input} /></Field>
                <Field label="Company name"><input value={form.company_name} onChange={(event) => field("company_name", event.target.value)} className={input} /></Field>
                <Field label="WhatsApp number"><input value={form.whatsapp_number} onChange={(event) => field("whatsapp_number", event.target.value)} inputMode="tel" placeholder="0821234567" className={input} /></Field><ContactNumberVerification phone={form.whatsapp_number} label="WhatsApp number"/>
                <div className="md:col-span-2"><Field label="Professional summary"><textarea value={form.bio} onChange={(event) => field("bio", event.target.value)} maxLength={500} className={textarea} /></Field></div>
              </div></details>

              <button type="submit" disabled={saving || !dirty} className="mt-6 h-11 rounded-xl bg-[#f6b800] px-5 text-xs font-semibold text-black disabled:opacity-40">{saving ? "Saving…" : dirty ? "Save changes" : "Saved"}</button>
            <SensitiveInformationNotice purpose="account" />
          </form>
          </div>
        ) : null}

        {settingsView === "work" ? (
          <section id="work" className={`mt-6 max-w-3xl border p-5 md:p-7 ${surface}`}>
            <h2 className="text-xl font-bold">Work and availability</h2>
            <p className={`mt-2 text-sm leading-6 ${muted}`}>Your active work preferences and listing information are managed through these existing LoadLink tools.</p>
            <div className="mt-5 grid gap-2">
              <SettingsRoute href="/account/settings#profile" title="Operating location" description="Edit the city and province on your professional profile." darkMode={darkMode} onClick={() => setSettingsView("profile")} />
              <SettingsRoute href={hasDriverProfile ? "/driver-profile" : "/driver-portal"} title="Driver profile and availability" description={hasDriverProfile ? "Update your driver profile or availability." : "Create a professional driver profile."} darkMode={darkMode} />
              <SettingsRoute href="/list-your-vehicle" title="Vehicle and mobile-unit listings" description="List equipment or resume a listing." darkMode={darkMode} />
              <SettingsRoute href="/jobs" title="Find transport jobs" description="Search current work using filters." darkMode={darkMode} />
              <SettingsRoute href="/contracts" title="Find contracts" description="Explore recurring or long-term transport opportunities." darkMode={darkMode} />
            </div>
          </section>
        ) : null}

        {settingsView === "notifications" ? (
          <section id="notifications" className={`mt-6 max-w-3xl border p-5 md:p-7 ${surface}`}>
            <h2 className="text-xl font-bold">Notification preferences</h2>
            <p className={`mt-2 text-sm leading-6 ${muted}`}>Choose which LoadLink updates you receive. These preferences are saved to your account.</p>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <Toggle label="Email account updates" checked={form.email_notifications} busy={preferenceSaving === "email_notifications"} onChange={(value) => void savePreference("email_notifications", value)} darkMode={darkMode} />
              <Toggle label="New chat messages" checked={form.chat_notifications} busy={preferenceSaving === "chat_notifications"} onChange={(value) => void savePreference("chat_notifications", value)} darkMode={darkMode} />
              <Toggle label="Listing and review updates" checked={form.listing_notifications} busy={preferenceSaving === "listing_notifications"} onChange={(value) => void savePreference("listing_notifications", value)} darkMode={darkMode} />
              <Toggle label="Product news" checked={form.marketing_notifications} busy={preferenceSaving === "marketing_notifications"} onChange={(value) => void savePreference("marketing_notifications", value)} darkMode={darkMode} />
            </div>
            <div data-loadlink-browser-alerts="true" className={`mt-5 flex flex-col gap-3 rounded-xl border px-4 py-4 sm:flex-row sm:items-center sm:justify-between ${darkMode ? "border-white/20 bg-[#1a1a1a]" : "border-black/10 bg-[#faf9f5]"}`}>
              <div className="min-w-0">
                <strong className="block text-sm font-semibold">Browser notifications</strong>
                <p className={`mt-1 text-xs leading-5 ${muted}`}>
                  {browserAlertState === "enabled" ? "Enabled. Receive new alerts while LoadLink is open, including background tabs."
                    : browserAlertState === "blocked" ? "Blocked by your browser or device. Change notification permissions in Settings."
                    : browserAlertState === "unsupported" ? "Not supported by this browser. On iPhone, try adding LoadLink to your Home Screen."
                    : "Receive notifications for new LoadLink activity when the browser is open."}
                </p>
              </div>
              <button type="button" onClick={() => void activateBrowserAlerts()} disabled={browserAlertBusy || browserAlertState !== "disabled"}
                className="min-h-11 shrink-0 rounded-xl bg-[#f6b800] px-5 text-xs font-semibold text-black disabled:cursor-not-allowed disabled:bg-black/10 disabled:text-current disabled:opacity-60">
                {browserAlertBusy ? "Enabling…" : browserAlertState === "enabled" ? "Enabled" : browserAlertState === "disabled" ? "Enable alerts" : "Unavailable"}
              </button>
            </div>
            <div data-loadlink-push-status="true" className={`mt-5 flex flex-col gap-3 rounded-xl border px-4 py-4 sm:flex-row sm:items-center sm:justify-between ${darkMode ? "border-white/15 bg-white/[.03]" : "border-black/10 bg-[#faf9f5]"}`}>
              <div className="min-w-0">
                <strong className="block text-sm font-semibold">Phone push notifications</strong>
                <p role="status" className={`mt-1 text-xs leading-5 ${muted}`}>
                  {pushState === "enabled" ? "This device is subscribed. Delivery is not guaranteed until the notification service is verified."
                    : pushState === "blocked" ? "Notifications are blocked. Allow them in your browser or device settings."
                    : pushState === "unconfigured" ? "Phone alerts are unavailable while the notification service is not configured."
                    : pushState === "unsupported" ? "This browser cannot receive LoadLink push notifications."
                    : "Enable supported phone alerts for messages and account activity."}
                </p>
              </div>
              <button type="button" onClick={() => void enablePush()}
                disabled={pushBusy || pushState === "enabled" || pushState === "unsupported" || pushState === "unconfigured" || pushState === "blocked"}
                className={`min-h-11 shrink-0 rounded-xl px-5 text-xs font-semibold ${pushState === "disabled" ? "bg-[#f6b800] text-black" : darkMode ? "bg-white/10 text-white" : "bg-black/5 text-black"} disabled:cursor-not-allowed disabled:opacity-60`}>
                {pushBusy ? "Enabling…" : pushState === "enabled" ? "Subscribed" : pushState === "disabled" ? "Enable alerts" : "Unavailable"}
              </button>
            </div>
            <div className="mt-5 grid gap-2">
              <SettingsRoute href="/notifications" title="Notification inbox" description="See notifications and mark them read." darkMode={darkMode} />
              <SettingsRoute href="/account/settings#message-privacy" title="Message privacy" description="Manage typing, activity and notification preview settings." darkMode={darkMode} onClick={() => setSettingsView("messages")} />
            </div>
          </section>
        ) : null}

        {settingsView === "billing" ? (
          <section id="billing" className={`mt-6 max-w-3xl border p-5 md:p-7 ${surface}`}>
            <h2 className="text-xl font-bold">Billing and subscriptions</h2>
            <p className={`mt-2 text-sm leading-6 ${muted}`}>Find your current plan, compare packages and view real billing records.</p>
            <div className="mt-4 grid gap-2">
              <SettingsRoute href="/packages/manage" title="Plan overview" description="Check your current plan, period and listing permissions." darkMode={darkMode} />
              <SettingsRoute href="/packages" title="Compare packages" description="See available Standard, Pro and Dealer options." darkMode={darkMode} />
              <SettingsRoute href="/account/packages" title="Billing history" description="See your recorded payments and their status." darkMode={darkMode} />
            </div>
          </section>
        ) : null}

        {settingsView === "team" && form.subscription_plan.toLowerCase().includes("dealer") ? (
          <section id="team" className={`mt-6 max-w-3xl border p-5 md:p-7 ${surface}`}>
            <h2 className="text-xl font-bold">Dealership team access</h2>
            <p className={`mt-2 text-sm leading-6 ${muted}`}>Manage your dealership’s authorised staff through the existing Dealer workspace.</p>
            <div className="mt-5"><SettingsRoute href="/dealer" title="Manage dealership and team" description="Open team access, permissions and inventory tools." darkMode={darkMode} /></div>
          </section>
        ) : null}

        {settingsView === "messages" ? (
          <section id="message-privacy" className={`mt-6 max-w-3xl scroll-mt-24 border p-5 md:p-7 ${surface}`}>
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Messages</h2><p className={`mt-2 text-sm leading-6 ${muted}`}>Choose what people can see and how new conversations reach you.</p></div><Link href="/messages" className="flex h-10 items-center justify-center rounded-xl bg-[#f6b800] px-4 text-xs font-semibold text-black">Open messages</Link></div>
            <div className="mt-5 grid gap-2">
              <Toggle label="Share activity status" description="Show when you are active in Messages and your recent activity time." checked={form.message_activity_visible} busy={preferenceSaving === "message_activity_visible"} onChange={(value) => void savePreference("message_activity_visible", value)} darkMode={darkMode} />
              <Toggle label="Share typing indicators" description="Let the other person see when you are typing." checked={form.message_typing_indicators} busy={preferenceSaving === "message_typing_indicators"} onChange={(value) => void savePreference("message_typing_indicators", value)} darkMode={darkMode} />
              <Toggle label="Allow potential deals" description="Let new people contact you about your listings. New enquiries appear in Potential Deals before you accept them." checked={form.message_requests_enabled} busy={preferenceSaving === "message_requests_enabled"} onChange={(value) => void savePreference("message_requests_enabled", value)} darkMode={darkMode} />
              <Toggle label="Show notification previews" description="Show sender and message text in supported notifications." checked={form.message_notification_previews} busy={preferenceSaving === "message_notification_previews"} onChange={(value) => void savePreference("message_notification_previews", value)} darkMode={darkMode} />
            </div>

          </section>
        ) : null}

        {settingsView === "security" ? (
          <div className="mt-6 grid max-w-3xl gap-4">
            <section className={`border p-5 md:p-7 ${surface}`}><h2 className="text-xl font-bold">Password</h2><a href="/forgot-password" className="mt-3 block text-sm font-semibold underline">Request password reset</a><a href="/account/verification" className="mt-3 block text-sm font-semibold underline">Email and cellphone verification</a><p className={`mt-2 text-sm ${muted}`}>{googleOnly ? "Set a LoadLink password while keeping Google sign-in connected." : "Change your password without disconnecting other sign-in methods."}</p><div className="mt-5 grid gap-4 md:grid-cols-2"><div className="grid gap-2"><Field label={googleOnly ? "Set a password" : "New password"}><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" className={input} /></Field>{password ? <PasswordStrengthMeter password={password} darkMode={darkMode} /> : null}</div><Field label="Confirm password"><input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" className={input} /></Field></div><button type="button" onClick={() => void updatePassword()} disabled={saving || !password} className="mt-5 h-11 rounded-xl bg-[#f6b800] px-5 text-xs font-semibold text-black disabled:opacity-40">{googleOnly ? "Set password" : "Update password"}</button></section>
            <MfaSecurityCard darkMode={darkMode} />
            <section className={`border p-5 md:p-7 ${surface}`}><div className="flex items-center justify-between gap-4"><div><h2 className="text-xl font-bold">Cookies</h2><p className={`mt-2 text-sm ${muted}`}>Choose whether to allow optional cookies.</p></div><button type="button" onClick={() => window.dispatchEvent(new Event("loadlink:open-cookie-preferences"))} className="ll-settings-neutral-action ll-settings-manage-button">Manage</button></div></section>
            <section className={`border p-5 md:p-7 ${surface}`}><h2 className="text-xl font-bold">Account access</h2><p className={`mt-2 text-sm ${muted}`}>Sign out or request account deletion.</p><div className="ll-settings-security-actions"><button type="button" onClick={() => void signOut()} className="ll-settings-security-button ll-settings-neutral-action"><LoadLinkIcon name="logout" size={17} />Sign out</button><button type="button" onClick={requestDeletion} className="ll-settings-security-button ll-settings-danger-action"><LoadLinkIcon name="trash" size={17} />Request deletion</button></div></section>
          </div>
        ) : null}
        </div></div>
      </section>
    </main>
  );

}

function SettingsRoute({ href, title, description, darkMode, onClick }: { href: string; title: string; description: string; darkMode: boolean; onClick?: () => void }) {
  return <Link href={href} onClick={onClick} className={`ll-settings-route flex items-center justify-between gap-3 border transition active:scale-[.99] ${darkMode ? "border-white/10 bg-white/[.02] hover:bg-white/[.055]" : "border-black/10 bg-black/[.015] hover:bg-black/[.04]"}`}>
    <span className="min-w-0"><strong className="block text-sm font-bold">{title}</strong><span className={`mt-1 block text-xs font-semibold leading-5 ${darkMode ? "text-white/55" : "text-black/55"}`}>{description}</span></span>
    <span aria-hidden="true" className="shrink-0 text-xl opacity-55">›</span>
  </Link>;
}
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="block text-xs font-semibold uppercase tracking-[.09em]">{label}{children}</label>; }
function Toggle({ label, description, checked, busy, onChange, darkMode }: { label: string; description?: string; checked: boolean; busy?: boolean; onChange: (value: boolean) => void; darkMode: boolean }) {
  return (
    <div className={`ll-settings-toggle-row ${darkMode ? "ll-settings-toggle-dark" : "ll-settings-toggle-light"}`}>
      <span className="ll-settings-toggle-copy">
        <strong>{label}</strong>
        {description ? <span>{description}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        aria-busy={Boolean(busy)}
        disabled={busy}
        onClick={() => onChange(!checked)}
        className="ll-settings-switch"
      >
        <span className="ll-settings-switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) { return <div className="mb-4 last:mb-0"><p className="text-[10px] font-semibold uppercase tracking-[.1em] opacity-50">{label}</p><p className="mt-1 break-words text-sm font-semibold capitalize">{value}</p></div>; }

function isMissingSchemaError(message: string) { return /column|schema cache|does not exist|relation/i.test(message); }
function friendlyError(error: unknown, fallback = "That change could not be completed. Please try again or contact LoadLink support.") {
  const text = error instanceof Error ? error.message : typeof error === "object" && error && "message" in error ? String((error as { message?: unknown }).message || "") : "";
  if (/PHONE_ALREADY_IN_USE/i.test(text)) return "This phone number is already in use on another LoadLink account.";
  if (/INVALID_SOUTH_AFRICAN_PHONE/i.test(text)) return "Enter a valid South African cellphone number.";
  if (!text || isMissingSchemaError(text) || /row-level|bucket|permission|policy/i.test(text)) return fallback;
  return text;
}
function normaliseSouthAfricanPhone(value: string) {
  const clean = value.trim().replace(/[\s()-]/g, "");
  if (!clean) return "";
  if (/^0\d{9}$/.test(clean)) return `+27${clean.slice(1)}`;
  if (/^\+27\d{9}$/.test(clean)) return clean;
  if (/^27\d{9}$/.test(clean)) return `+${clean}`;
  return "";
}
function profileMediaPath(url: string) {
  const marker = "/storage/v1/object/public/profile-media/";
  const index = url.indexOf(marker);
  return index >= 0 ? decodeURIComponent(url.slice(index + marker.length).split("?")[0]) : "";
}
function resizeAvatar(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const size = Math.min(image.naturalWidth, image.naturalHeight);
      if (!size) { reject(new Error("The image could not be read.")); return; }
      const canvas = document.createElement("canvas"); canvas.width = 720; canvas.height = 720;
      const context = canvas.getContext("2d");
      if (!context) { reject(new Error("The image could not be processed.")); return; }
      const sx = Math.max(0, (image.naturalWidth - size) / 2); const sy = Math.max(0, (image.naturalHeight - size) / 2);
      context.drawImage(image, sx, sy, size, size, 0, 0, 720, 720);
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The image could not be processed.")), "image/webp", 0.86);
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Choose a valid JPEG, PNG or WebP image.")); };
    image.src = url;
  });
}
