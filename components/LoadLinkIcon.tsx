import type { SVGProps } from "react";

export type LoadLinkIconName =
  | "arrowUpRight"
  | "callIncoming"
  | "callOutgoing"
  | "refresh"
  | "star"
  | "checkDouble"
  | "archive"
  | "bell"
  | "calendar"
  | "check"
  | "chevronDown"
  | "chevronLeft"
  | "chevronRight"
  | "close"
  | "edit"
  | "home"
  | "logout"
  | "menu"
  | "message"
  | "mic"
  | "paperclip"
  | "phone"
  | "plus"
  | "search"
  | "send"
  | "settings"
  | "tools"
  | "trash"
  | "truck"
  | "user"
  | "lock"
  | "volume"
  | "wallet"
  | "users"
  | "pin"
  | "heart"
  | "spanner" | "wheel" | "fuel" | "shield" | "locator" | "warehouse" | "tow" | "training"
  | "share";

type Props = Omit<SVGProps<SVGSVGElement>, "name"> & {
  name: LoadLinkIconName;
  size?: number;
  strokeWidth?: number;
};

export default function LoadLinkIcon({ name, size = 20, strokeWidth = 1.9, ...props }: Props) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
    ...props,
  };

  switch (name) {
    case "arrowUpRight": return <svg {...common}><path d="M7 17 17 7M7 7h10v10" /></svg>;
    case "callIncoming": return <svg {...common}><path d="M17 7 7 17M7 7v10h10" /></svg>;
    case "callOutgoing": return <svg {...common}><path d="M7 17 17 7M7 7h10v10" /></svg>;
    case "refresh": return <svg {...common}><path d="M20 10a8 8 0 1 0-2 8M20 4v6h-6" /></svg>;
    case "star": return <svg {...common}><path d="m12 3 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.6l6.2-.9L12 3Z" /></svg>;
    case "checkDouble": return <svg {...common}><path d="m2 12 4 4L16 6m-5 7 3 3L22 8" /></svg>;
    case "menu": return <svg {...common}><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
    case "close": return <svg {...common}><path d="m6 6 12 12M18 6 6 18" /></svg>;
    case "search": return <svg {...common}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>;
    case "user": return <svg {...common}><circle cx="12" cy="8" r="3.3" /><path d="M5.5 20c.7-4 3-6 6.5-6s5.8 2 6.5 6" /></svg>;
    case "users": return <svg {...common}><circle cx="9" cy="8" r="3" /><path d="M2.5 20c.6-3.8 2.9-5.7 6.5-5.7s5.9 1.9 6.5 5.7M16.5 5.5a3 3 0 0 1 0 6M17.5 14.5c2.4.4 3.8 2.2 4 5.5" /></svg>;
    case "wallet": return <svg {...common}><rect x="3" y="6" width="18" height="14" rx="2.5" /><path d="M3 9V6a2 2 0 0 1 2-2h13M15 12h6v5h-6a2.5 2.5 0 0 1 0-5Z" /></svg>;
    case "pin": return <svg {...common}><path d="M9 3h6l-1 5 4 4v2h-5v7l-1 1-1-1v-7H6v-2l4-4-1-5Z" /></svg>;
    case "heart": return <svg {...common}><path d="M20.8 4.7a5.2 5.2 0 0 0-7.4 0L12 6.1l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.3L12 20l8.8-8a5.2 5.2 0 0 0 0-7.3Z" /></svg>;
    case "spanner": return <svg {...common}><path d="M21 6.5a6.2 6.2 0 0 1-8 8l-6.6 6.6a2.5 2.5 0 0 1-3.5-3.5l6.6-6.6a6.2 6.2 0 0 1 8-8l-4 4L17 10.5Z"/></svg>;
    case "wheel": return <svg {...common}><circle cx="12" cy="12" r="9.6"/><circle cx="12" cy="12" r="5.4"/><path d="m12 10 .01 0M10.3 13h.01M13.7 13h.01"/></svg>;
    case "fuel": return <svg {...common}><path d="M2 21h13M4 21V5q0-2 2-2h6q2 0 2 2v16M4 10h10m0 3h1a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V8l-4-4m4 6h-2a1 1 0 0 1-1-1V6"/></svg>;
    case "shield": return <svg {...common}><path d="M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8.5 11.5l2.5 2.6 4.8-5"/></svg>;
    case "locator": return <svg {...common}><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/></svg>;
    case "warehouse": return <svg {...common}><path d="m2 8 10-5 10 5v13H2Zm4 13V10h12v11M6 14h12M6 17.5h12"/></svg>;
    case "tow": return <svg {...common}><path d="M3 16v-4h13V7h3l3 5v5h-2M9 17h6M13 12 4 4v3.5a1.5 1.5 0 1 1-3 0"/><circle cx="6" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>;
    case "training": return <svg {...common}><path d="m2 9 10-5 10 5-10 5Zm4 2v6q6 5 12 0v-6M22 9v7"/></svg>;
    case "share": return <svg {...common}><path d="M12 15V3m0 0-4 4m4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>;
    case "lock": return <svg {...common}><rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></svg>;
    case "message": return <svg {...common}><path d="M5 5.5h14v10H9l-4 3v-13Z" /><path d="M8.5 9h7M8.5 12h5" /></svg>;
    case "bell": return <svg {...common}><path d="M6.5 16.5h11l-1.4-2.1V10a4.1 4.1 0 0 0-8.2 0v4.4l-1.4 2.1Z" /><path d="M10 19a2.2 2.2 0 0 0 4 0" /></svg>;
    case "calendar": return <svg {...common}><rect x="4" y="5.5" width="16" height="14" rx="2.5" /><path d="M8 3.5v4M16 3.5v4M4 9.5h16" /></svg>;
    case "check": return <svg {...common}><path d="m5 12.5 4.2 4.2L19 7" /></svg>;
    case "trash": return <svg {...common}><path d="M5 7h14M9 7V4.5h6V7M7.5 7l.7 12h7.6l.7-12M10 10.5v5M14 10.5v5" /></svg>;
    case "logout": return <svg {...common}><path d="M10 5H6.5A2.5 2.5 0 0 0 4 7.5v9A2.5 2.5 0 0 0 6.5 19H10M14 8l4 4-4 4M9 12h9" /></svg>;
    case "settings": return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.1l2-1.6-2-3.4-2.5 1A7.4 7.4 0 0 0 14.5 6L14 3.5h-4L9.5 6a7.4 7.4 0 0 0-1.9 1l-2.5-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .7.1 1.1l-2 1.6 2 3.4 2.5-1a7.4 7.4 0 0 0 1.9 1l.5 2.4h4l.5-2.4a7.4 7.4 0 0 0 1.9-1l2.5 1 2-3.4-2-1.6c.1-.4.1-.7.1-1.1Z" /></svg>;
    case "tools": return <svg {...common}><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h7M15 17h5" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="13" cy="17" r="2" /></svg>;
    case "paperclip": return <svg {...common}><path d="m9 12.5 5.8-5.8a3 3 0 1 1 4.2 4.2l-7.5 7.5a5 5 0 0 1-7.1-7.1l7.1-7.1" /></svg>;
    case "send": return <svg {...common}><path d="m4 5 16 7-16 7 3-7-3-7Z" /><path d="M7 12h13" /></svg>;
    case "truck": return <svg {...common}><path d="M3 7h11v9H3V7Zm11 3h3.5l3.5 3.7V16h-7v-6Z" /><circle cx="7" cy="17.5" r="1.7" /><circle cx="17.5" cy="17.5" r="1.7" /></svg>;
    case "archive": return <svg {...common}><path d="M4 7h16v12H4V7ZM3 4h18v3H3V4Z" /><path d="M9 11h6" /></svg>;
    case "edit": return <svg {...common}><path d="M5 19h4l10-10-4-4L5 15v4ZM13.5 6.5l4 4" /></svg>;
    case "home": return <svg {...common}><path d="m4 11 8-7 8 7v9h-6v-6h-4v6H4v-9Z" /></svg>;
    case "chevronLeft": return <svg {...common}><path d="m14.5 6-6 6 6 6" /></svg>;
    case "chevronRight": return <svg {...common}><path d="m9.5 6 6 6-6 6" /></svg>;
    case "chevronDown": return <svg {...common}><path d="m6 9 6 6 6-6" /></svg>;
    case "phone": return <svg {...common}><path d="M6.5 3.8 9 3l2.1 5-1.7 1.5c1 2.1 2.9 4 5 5l1.5-1.7 5 2.1-.8 2.5c-.4 1.2-1.5 2-2.8 2C10.2 19.4 4.6 13.8 4.6 6.6c0-1.3.8-2.4 1.9-2.8Z" /></svg>;
    case "mic": return <svg {...common}><rect x="8" y="3" width="8" height="12" rx="4" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" /></svg>;
    case "volume": return <svg {...common}><path d="M4 10h4l5-4v12l-5-4H4v-4Z" /><path d="M16 9.2c1.5 1.6 1.5 4 0 5.6M18.5 7c2.8 2.8 2.8 7.2 0 10" /></svg>;
    case "plus": return <svg {...common}><path d="M12 5v14M5 12h14" /></svg>;
    default: return null;
  }
}
