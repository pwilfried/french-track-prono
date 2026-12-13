import type { SVGProps } from "react";

/** Line icons of the game direction (#1487): 24 px grid, 2 px stroke, the colour of the text. */
function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

type Props = SVGProps<SVGSVGElement>;

export const ChevronRight = (p: Props) => (
  <Icon {...p}>
    <path d="m9 6 6 6-6 6" />
  </Icon>
);
export const ChevronLeft = (p: Props) => (
  <Icon {...p}>
    <path d="m15 6-6 6 6 6" />
  </Icon>
);
export const ChevronDown = (p: Props) => (
  <Icon {...p}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);
export const ChevronUp = (p: Props) => (
  <Icon {...p}>
    <path d="m6 15 6-6 6 6" />
  </Icon>
);
export const ArrowUp = (p: Props) => (
  <Icon {...p}>
    <path d="M12 19V5m-6 6 6-6 6 6" />
  </Icon>
);
export const ArrowDown = (p: Props) => (
  <Icon {...p}>
    <path d="M12 5v14m-6-6 6 6 6-6" />
  </Icon>
);
export const Gear = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" />
  </Icon>
);
export const Lock = (p: Props) => (
  <Icon {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Icon>
);
export const Cup = (p: Props) => (
  <Icon {...p}>
    <path d="M8 4h8v6a4 4 0 0 1-8 0V4ZM8 6H4v1a3 3 0 0 0 4 3m8-4h4v1a3 3 0 0 1-4 3M12 14v4m-4 2h8" />
  </Icon>
);
export const Mic = (p: Props) => (
  <Icon {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0m-7 7v3" />
  </Icon>
);
export const Pencil = (p: Props) => (
  <Icon {...p}>
    <path d="m4 20 1-4L16 5l3 3L8 19l-4 1Z" />
  </Icon>
);
export const Share = (p: Props) => (
  <Icon {...p}>
    <path d="M12 15V4m-4 4 4-4 4 4M5 13v6h14v-6" />
  </Icon>
);

/** The line drawings of the game badges (#1489), one per way of playing. */
export const Crystal = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="10" r="6" />
    <path d="M8 20h8m-6-4-1 4m5-4 1 4" />
  </Icon>
);
export const Target = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="0.5" />
  </Icon>
);
export const Eye = (p: Props) => (
  <Icon {...p}>
    <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
    <circle cx="12" cy="12" r="2.8" />
  </Icon>
);
export const Bolt = (p: Props) => (
  <Icon {...p}>
    <path d="M13 3 5 13h6l-1 8 8-10h-6l1-8Z" />
  </Icon>
);
export const Flag = (p: Props) => (
  <Icon {...p}>
    <path d="M6 21V4m0 1h12l-2 4 2 4H6" />
  </Icon>
);
export const Calendar = (p: Props) => (
  <Icon {...p}>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M9 3v4m6-4v4" />
  </Icon>
);

/** The line drawings of the trophies (#1489). */
export const Laurel = (p: Props) => (
  <Icon {...p}>
    <path d="M12 21c-5 0-8-4-8-9m8 9c5 0 8-4 8-9M4 12c-1-3 0-5 1-7m15 7c1-3 0-5-1-7M3 5l2 1m16-1-2 1M8 17l-2-1m10 1 2-1" />
  </Icon>
);
export const Stopwatch = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="14" r="7" />
    <path d="M12 14V10m-2-7h4M12 3v4m7 0 1.5-1.5" />
  </Icon>
);
export const Bars = (p: Props) => (
  <Icon {...p}>
    <path d="M4 21V14h4v7m2 0V9h4v12m2 0V4h4v17M3 21h18" />
  </Icon>
);
export const Baton = (p: Props) => (
  <Icon {...p}>
    <path d="m5 19 3.5-1L19 7.5 16.5 5 6 15.5 5 19ZM14 7l3 3" />
  </Icon>
);
