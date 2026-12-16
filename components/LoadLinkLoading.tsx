"use client";

export default function LoadLinkLoading() {
  return (
    <div data-loadlink-page-loading="true" role="status" aria-label="Loading LoadLink" aria-live="polite" className="pointer-events-none fixed inset-0 z-[9999] grid place-items-center">
      <div className="ll-compact-loading" aria-hidden="true">
        <img src="/images/loadlink-logo-light.png" alt="" className="ll-loading-logo-light" width="168" height="52" />
        <img src="/images/loadlink-logo-dark.png" alt="" className="ll-loading-logo-dark" width="168" height="52" />
        <span className="ll-loading-track"><span /></span>
      </div>
    </div>
  );
}
