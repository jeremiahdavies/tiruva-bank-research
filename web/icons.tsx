import type { ReactNode } from "react";

const paths: Record<string, ReactNode> = {
  bank: <><path d="M3 9 12 4l9 5H3ZM5 20h14M7 10.5v6.5m5-6.5V17m5-6.5V17M4 17.5h16" /></>,
  search: <><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 4 4" /></>,
  right: <path d="M5 12h14m-5-5 5 5-5 5" />,
  left: <path d="M19 12H5m5-5-5 5 5 5" />,
  external: <path d="M8 16 17 7M8 7h9v9" />,
  chevron: <path d="m7 10 5 5 5-5" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  pin: <><path d="M20 10c0 5-8 10-8 10s-8-5-8-10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
