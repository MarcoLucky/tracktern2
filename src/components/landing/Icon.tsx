import type { ReactNode } from "react";

export type LandingIconName =
  | "grid"
  | "clock"
  | "check"
  | "checkCircle"
  | "file"
  | "chart"
  | "users"
  | "shieldCheck"
  | "calendar"
  | "hourglass"
  | "mapPin"
  | "userPlus"
  | "classroom"
  | "settings"
  | "upload"
  | "circle"
  | "plus"
  | "arrowRight"
  | "chevronDown"
  | "menu"
  | "close"
  | "more"
  | "mail"
  | "facebook"
  | "github"
  | "youtube"
  | "graduationCap";

const paths: Record<Exclude<LandingIconName, "facebook" | "github" | "youtube">, ReactNode> = {
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1" /><rect x="13.5" y="3.5" width="7" height="7" rx="1" /><rect x="3.5" y="13.5" width="7" height="7" rx="1" /><rect x="13.5" y="13.5" width="7" height="7" rx="1" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>,
  check: <path d="m5 12 4.2 4.2L19 6.5" />,
  checkCircle: <><circle cx="12" cy="12" r="8.5" /><path d="m8 12 2.5 2.5L16.5 9" /></>,
  file: <><path d="M6 3.5h8l4 4v13H6z" /><path d="M14 3.5v4h4M9 12h6M9 16h6" /></>,
  chart: <><path d="M4 20V11M10 20V5M16 20v-8M22 20H2" /></>,
  users: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a4 4 0 0 1 3 4v2" /></>,
  shieldCheck: <><path d="M12 3 20 6v5c0 5-3.4 8.2-8 10-4.6-1.8-8-5-8-10V6z" /><path d="m8.5 12 2.3 2.3 4.8-5" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M7.5 3.5v3M16.5 3.5v3M4 9.5h16M8 13h2M14 13h2M8 16.5h2" /></>,
  hourglass: <><path d="M6 3.5h12M6 20.5h12M7 4c0 4 2.5 5.3 5 8-2.5 2.7-5 4-5 8M17 4c0 4-2.5 5.3-5 8 2.5 2.7 5 4 5 8" /></>,
  mapPin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.2" /></>,
  userPlus: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M19 8v6M16 11h6" /></>,
  classroom: <><path d="M3.5 20.5h17M5 20V6l7-3 7 3v14M9 9h1M14 9h1M9 13h1M14 13h1M10 20v-3h4v3" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33h-.08a1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.77 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.23 9c.45.45 1.06.7 1.7.7H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></>,
  upload: <><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v4.5h16V15" /></>,
  circle: <circle cx="12" cy="12" r="8" />,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  arrowRight: <><path d="M4 12h15M13 6l6 6-6 6" /></>,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  mail: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="m4.5 7 7.5 6 7.5-6" /></>,
  graduationCap: <><path d="m2 9 10-5.5L22 9l-10 5.5L2 9Z" /><path d="M6 11.2v4.3c3.8 3 8.2 3 12 0v-4.3M22 9v6" /></>,
};

export function LandingIcon({ name, className = "" }: { name: LandingIconName; className?: string }) {
  if (name === "facebook") {
    return <svg aria-hidden="true" className={`landing-icon ${className}`} fill="currentColor" viewBox="0 0 24 24"><path d="M13.5 21v-8.2h2.8l.4-3.2h-3.2v-2c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.4-.1-2.6-.1-2.6 0-4.4 1.6-4.4 4.5v2.1H7v3.2h2.8V21h3.7Z" /></svg>;
  }
  if (name === "github") {
    return <svg aria-hidden="true" className={`landing-icon ${className}`} fill="currentColor" viewBox="0 0 24 24"><path d="M12 2.5a9.5 9.5 0 0 0-3 18.5c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.2-3.4-1.2-.5-1.1-1.1-1.4-1.1-1.4-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.9.1-.6.4-1.1.6-1.3-2.2-.2-4.5-1.1-4.5-4.8 0-1.1.4-2 1-2.7-.1-.2-.4-1.3.1-2.7 0 0 .8-.3 2.8 1a9.7 9.7 0 0 1 5.1 0c2-1.3 2.8-1 2.8-1 .5 1.4.2 2.5.1 2.7.6.7 1 1.6 1 2.7 0 3.7-2.3 4.6-4.5 4.8.4.3.7.9.7 1.8v2.6c0 .3.2.6.7.5A9.5 9.5 0 0 0 12 2.5Z" /></svg>;
  }
  if (name === "youtube") {
    return <svg aria-hidden="true" className={`landing-icon ${className}`} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="4" /><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none" /></svg>;
  }
  return (
    <svg aria-hidden="true" className={`landing-icon ${className}`} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}
