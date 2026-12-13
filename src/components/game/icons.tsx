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
