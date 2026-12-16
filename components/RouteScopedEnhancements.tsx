"use client";
import { lazy, Suspense } from "react";
import { usePathname } from "next/navigation";

// Keep route-specific UI and its dependencies out of unrelated startup bundles.
// Global incoming-call, security and account components remain mounted.
const ChatComposerActions = lazy(() => import("@/components/ChatComposerActions"));
const LoadLinkDealerChatStatus20260823 = lazy(() => import("@/components/LoadLinkDealerChatStatus20260823"));
const LoadLinkChatUiPolish20260823 = lazy(() => import("@/components/LoadLinkChatUiPolish20260823"));
const LoadLinkChatMediaPreview20260823 = lazy(() => import("@/components/LoadLinkChatMediaPreview20260823"));
const LoadLinkChatInfoCompletion20260823 = lazy(() => import("@/components/LoadLinkChatInfoCompletion20260823"));
const DealerWorkspaceNavigationEnhancer = lazy(() => import("@/components/dealer/DealerWorkspaceNavigationEnhancer"));
const DealerPackageDetailsEnhancer = lazy(() => import("@/components/dealer/DealerPackageDetailsEnhancer"));
export default function RouteScopedEnhancements() {
  const pathname = usePathname() || "";
  return <>
    {pathname === "/messages" ? <Suspense fallback={null}><ChatComposerActions /><LoadLinkDealerChatStatus20260823 /><LoadLinkChatUiPolish20260823 /><LoadLinkChatMediaPreview20260823 /><LoadLinkChatInfoCompletion20260823 /></Suspense> : null}
    {pathname === "/dealer" ? <Suspense fallback={null}><DealerWorkspaceNavigationEnhancer /></Suspense> : null}
    {pathname.includes("packages") ? <Suspense fallback={null}><DealerPackageDetailsEnhancer /></Suspense> : null}
  </>;
}
