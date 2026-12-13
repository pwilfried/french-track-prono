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
