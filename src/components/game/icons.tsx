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
export const Globe = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </Icon>
);
export const Mic = (p: Props) => (
  <Icon {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0m-7 7v3" />
  </Icon>
);
export const Share = (p: Props) => (
  <Icon {...p}>
    <path d="M12 15V4m-4 4 4-4 4 4M5 13v6h14v-6" />
  </Icon>
);

/** Icons of the settings rows (#1490). */
export const IdCard = (p: Props) => (
  <Icon {...p}>
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M4 8h16m-11 4h6" />
  </Icon>
);
export const Shelter = (p: Props) => (
  <Icon {...p}>
    <path d="M4 21V10l8-6 8 6v11M9 21v-6h6v6" />
  </Icon>
);
export const Mail = (p: Props) => (
  <Icon {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </Icon>
);
export const Runner = (p: Props) => (
  <Icon {...p}>
    <circle cx="14" cy="4.5" r="1.5" />
    <path d="m9 21 3-6-3-3 2-5 4 3 3 1M12 15l4 2v4M8 9l-3 3" />
  </Icon>
);
export const Phone = (p: Props) => (
  <Icon {...p}>
    <rect x="7" y="2" width="10" height="20" rx="2" />
    <path d="M11 18h2" />
  </Icon>
);
export const Bell = (p: Props) => (
  <Icon {...p}>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2ZM10 21h4" />
  </Icon>
);
export const Download = (p: Props) => (
  <Icon {...p}>
    <path d="M12 3v12m-5-5 5 5 5-5M4 21h16" />
  </Icon>
);
export const Book = (p: Props) => (
  <Icon {...p}>
    <path d="M3 5h7a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H3V5Zm18 0h-7a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h7V5Z" />
  </Icon>
);
export const DocCheck = (p: Props) => (
  <Icon {...p}>
    <path d="M6 3h12v18H6V3Zm3 9 2 2 4-4" />
  </Icon>
);
export const PlayCircle = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="m10 8.5 5 3.5-5 3.5v-7Z" />
  </Icon>
);
export const Bulb = (p: Props) => (
  <Icon {...p}>
    <path d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z" />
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
export const Check = (p: Props) => (
  <Icon {...p}>
    <path d="m5 12 5 5 9-10" />
  </Icon>
);
export const Circle = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8" />
  </Icon>
);
export const Grip = (p: Props) => (
  <Icon {...p}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Icon>
);
export const More = (p: Props) => (
  <Icon {...p}>
    <circle cx="5" cy="12" r="1" />
    <circle cx="12" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
  </Icon>
);
export const Swap = (p: Props) => (
  <Icon {...p}>
    <path d="M4 9h14m-4-4 4 4-4 4M20 15H6m4-4-4 4 4 4" />
  </Icon>
);
export const Info = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v6M12 7.5v.5" />
  </Icon>
);
export const Help = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17v.5" />
  </Icon>
);

/** A five-point star in outline (#1614): « Phare ». */
export const Star = (p: Props) => (
  <Icon {...p}>
    <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
  </Icon>
);
export const Cross = (p: Props) => (
  <Icon {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Icon>
);

export const Copy = (p: Props) => (
  <Icon {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a1 1 0 0 1 1-1h10" />
  </Icon>
);

export const Upload = (p: Props) => (
  <Icon {...p}>
    <path d="M12 4v11M7 9l5-5 5 5M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5" />
  </Icon>
);

export const Search = (p: Props) => (
  <Icon {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4-4" />
  </Icon>
);

/** The icons of the moments of a league and of its events (#1751). */
export const Crown = (p: Props) => (
  <Icon {...p}>
    <path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z" />
  </Icon>
);
export const Flame = (p: Props) => (
  <Icon {...p}>
    <path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-4 0-6 2-9.5Z" />
  </Icon>
);
export const Medal = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="15" r="5" />
    <path d="m8.5 11 -3-8h4l2.5 5m3.5 3 3-8h-4l-2.5 5" />
  </Icon>
);
export const Door = (p: Props) => (
  <Icon {...p}>
    <path d="M6 21V4h9v17M4 21h16M12 12.5v.5" />
  </Icon>
);
export const Bomb = (p: Props) => (
  <Icon {...p}>
    <circle cx="11" cy="14" r="7" />
    <path d="M16 8.5 18 6.5m0 0 1-2m-1 2 2-1" />
  </Icon>
);
export const Mirror = (p: Props) => (
  <Icon {...p}>
    <ellipse cx="12" cy="10" rx="6" ry="7" />
    <path d="M12 17v4m-3 0h6" />
  </Icon>
);
export const Hourglass = (p: Props) => (
  <Icon {...p}>
    <path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9m8-18c0 5-8 5-8 9s8 4 8 9" />
  </Icon>
);
export const Cards = (p: Props) => (
  <Icon {...p}>
    <rect x="4" y="5" width="11" height="15" rx="2" />
    <path d="M18 8.5 20 9l-3 11" />
  </Icon>
);
export const Shirt = (p: Props) => (
  <Icon {...p}>
    <path d="M9 3 4 5v5h2v11h12V10h2V5l-5-2a3 3 0 0 1-6 0Z" />
  </Icon>
);
