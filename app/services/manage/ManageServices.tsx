"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, useEffect, useRef, type FormEvent } from "react";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import {
  SOUTH_AFRICAN_PROVINCES,
  provinceForSouthAfricanLocation,
  resolveSouthAfricanLocation,
} from "@/lib/southAfricaLocations";
import { useLoadLinkAccount } from "@/lib/loadLinkAccountStore";
import { isAuthenticatedUser, loginHref } from "@/lib/auth";
import { supabase } from "@/lib/supabaseClient";
import { services, categoryLabel, type ServiceKey, type ServiceProfile } from "@/lib/serviceProviders";
import styles from "../services.module.css";

const states = {
  pending: "Awaiting review",
  approved: "Published",
  rejected: "Changes requested",
  withdrawn: "Withdrawn",
};
export default function ManageServices() {
  const account = useLoadLinkAccount();
  const params = useSearchParams();
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const selected = services.find((s) => s.key === params.get("category"));
  const next = "/services/manage" + (selected ? "?category=" + selected.key : "");
  return (
    <main className={styles.page} data-dark={darkMode}>
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />
      <div className={styles.manage}>
        <Link href="/services" className={styles.back}>
          <LoadLinkIcon name="chevronLeft" size={17} />
          Service providers
        </Link>
        {!account.ready ? (
          <p>Checking your account…</p>
        ) : !isAuthenticatedUser(account.user) ? (
          <>
            <h1>List your business</h1>
            <p>Sign in to create a profile or check your review status.</p>
            <Link className={styles.gold} href={loginHref(next)}>
              Sign in
            </Link>
          </>
        ) : (
          <ProfileEditor
            key={account.user.id}
            verified={Boolean(account.user.email_confirmed_at)}
            initialCategory={selected?.key}
            darkMode={darkMode}
          />
        )}
      </div>
    </main>
  );
}

function ProfileEditor({
  verified,
  initialCategory,
  darkMode,
}: {
  verified: boolean;
  initialCategory?: ServiceKey;
  darkMode: boolean;
}) {
  const [profile, setProfile] = useState<ServiceProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [city, setCity] = useState("");
  const [province, setProvince] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      const { data, error } = await supabase.rpc("loadlink_service_profile");
      if (!active) return;
      if (error) setError("Your service profile could not be loaded.");
      else {
        const item = data as ServiceProfile | null;
        setProfile(item);
        setCity(item?.city || "");
        setProvince(item?.province || "");
        setEditing(!item);
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [retry]);

  async function save(form: Record<string, unknown> | null) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await supabase.rpc("loadlink_service_profile", {
        p_action: form ? "submit" : "withdraw",
        p_version: profile?.version || 0,
        p_form: form,
      });
      if (error || !data)
        throw Error(
          error?.code === "P0001"
            ? error.message
            : "We couldn’t save your profile. Check your connection and try again.",
        );
      setProfile(data);
      setEditing(false);
      setConfirm(false);
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const categories = form.getAll("categories");
    if (!categories.length) {
      setError("Select at least one service.");
      return;
    }
    if (city.trim().length < 2 || city.trim().length > 80 || !province) {
      setError("Enter a town or city and choose its province.");
      return;
    }
    const place = resolveSouthAfricanLocation(city);
    if (place && place.kind !== "place") {
      setError("Enter the town or city where the business is based.");
      return;
    }
    const known = place?.province;
    if (known && known !== province) {
      setError("Check that the town and province match.");
      return;
    }
    void save({
      business: form.get("business"),
      city: place?.name || city.trim(),
      province,
      description: form.get("description"),
      hours: form.get("hours"),
      categories,
      consent: form.has("consent"),
    });
  }
  if (loading) return <p role="status">Loading your service profile…</p>;
  if (!editing && !profile)
    return (
      <div role="alert">
        <p>{error}</p>
        <button className={styles.outline} onClick={() => setRetry((x) => x + 1)}>
          Try again
        </button>
      </div>
    );
  const feedback = error ? (
    <div role="alert" className={styles.error}>
      {error}
      {error.includes("Refresh") ? (
        <button onClick={() => setRetry((x) => x + 1)} type="button" className={styles.textButton}>
          Load latest profile
        </button>
      ) : null}
    </div>
  ) : null;
  if (!editing && profile)
    return (
      <>
        <h1>My service profile</h1>
        <article className={styles.box}>
          <strong className={styles.status} role="status">
            {states[profile.status]}
          </strong>
          <p>
            {profile.status === "pending"
              ? "The Control Centre has received your profile. It stays private until approved."
              : profile.status === "approved"
                ? "Customers can find your business and contact you through Messages."
                : profile.status === "rejected"
                  ? profile.reason
                  : "Your profile is hidden. You can edit it and submit it for review again."}
          </p>
          <h2>{profile.business}</h2>
          <p>
            {profile.city}, {profile.province}
          </p>
          <strong>{profile.categories.map(categoryLabel).join(" · ")}</strong>
          <p className={styles.copy}>{profile.description}</p>
          <p>{profile.hours}</p>
          {feedback}
          {confirm ? (
            <div>
              <strong>Withdraw this profile from the directory and review queue?</strong>
              <div className={styles.actions}>
                <button className={styles.outline} disabled={busy} onClick={() => setConfirm(false)}>
                  Cancel
                </button>
                <button className={styles.gold} disabled={busy} onClick={() => void save(null)}>
                  Confirm withdrawal
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.actions}>
              {profile.status === "approved" ? (
                <Link className={styles.gold} href={"/services?provider=" + profile.id}>
                  View public profile
                </Link>
              ) : null}
              <button
                className={styles.outline}
                onClick={() => {
                  setEditing(true);
                  setError("");
                  setCity(profile.city);
                  setProvince(profile.province);
                }}
              >
                Edit profile
              </button>
              {["pending", "approved"].includes(profile.status) ? (
                <button className={styles.textButton} onClick={() => setConfirm(true)}>
                  Withdraw
                </button>
              ) : null}
            </div>
          )}
        </article>
      </>
    );
  return (
    <>
      <h1>{profile ? "Edit service profile" : "List your business"}</h1>
      <p>
        {profile?.status === "approved"
          ? "Submitting changes hides your current profile until the team approves the update."
          : "Tell customers what you offer. The Control Centre will review your profile before it appears in the directory."}
      </p>
      <form className={styles.box} onSubmit={submit}>
        <label>
          Business name
          <input
            className={styles.field}
            name="business"
            autoComplete="organization"
            defaultValue={profile?.business}
            required
            minLength={2}
            maxLength={100}
          />
        </label>
        <fieldset>
          <legend>Services offered</legend>
          <div className={styles.choices}>
            {services.map((s) => (
              <label key={s.key} className={styles.check}>
                <input
                  type="checkbox"
                  name="categories"
                  value={s.key}
                  defaultChecked={profile ? profile.categories.includes(s.key) : s.key === initialCategory}
                />
                {s.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className={styles.pair}>
          <div>
            <label htmlFor="service-city">Town or city</label>
            <SouthAfricaLocationInput
              id="service-city"
              value={city}
              onChange={(v, selection) => {
                setCity(v);
                const region = selection?.province || provinceForSouthAfricanLocation(v);
                if (region) setProvince(region);
              }}
              darkMode={darkMode}
              placeholder="Town or city"
              placesOnly
              required
              className={styles.field}
            />
          </div>
          <label>
            Province
            <select
              className={styles.field}
              value={province}
              required
              onChange={(event) => setProvince(event.target.value)}
            >
              <option value="">Choose province</option>
              {SOUTH_AFRICAN_PROVINCES.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Trading hours (optional)
          <input
            className={styles.field}
            name="hours"
            inputMode="text"
            defaultValue={profile?.hours}
            maxLength={100}
            placeholder="Monday to Friday, 08:00 to 17:00"
          />
        </label>
        <label>
          About your services
          <textarea
            className={styles.field}
            name="description"
            rows={5}
            defaultValue={profile?.description}
            required
            minLength={20}
            maxLength={800}
            placeholder="Describe what you offer and the areas you serve."
          />
        </label>
        <p className={styles.note}>
          Use 20 to 800 characters. Leave out personal details and contact numbers. Customers will reach you
          through LoadLink Messages.
        </p>
        <label className={styles.check}>
          <input type="checkbox" name="consent" required />
          I’m authorised to list this business and agree to publish these details after review.
        </label>
        <p className={styles.note}>
          LoadLink uses these details to review and display your business. Read our{" "}
          <Link href="/legal#privacy-policy" target="_blank" className={styles.textButton}>
            Privacy Policy
          </Link>
          .
        </p>
        {!verified ? (
          <p className={styles.error}>Confirm your email before submitting your profile.</p>
        ) : null}
        {feedback}
        <div className={styles.actions}>
          <button disabled={busy || !verified} className={styles.gold}>
            {busy ? "Saving…" : "Submit for review"}
          </button>
          {profile ? (
            <button
              type="button"
              disabled={busy}
              className={styles.textButton}
              onClick={() => {
                setError("");
                setEditing(false);
              }}
            >
              Cancel
            </button>
          ) : null}
        </div>
      </form>
    </>
  );
}
