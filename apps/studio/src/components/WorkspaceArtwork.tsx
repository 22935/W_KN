import { useId } from "react";

export function BrandMark() {
  return (
    <svg
      className="brand-mountain"
      viewBox="0 0 86 42"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="m3 35 17-16 10 8L45 3l14 21 9-9 15 21-23-9-16 12-16-8-25 4Z"
        fill="currentColor"
        opacity=".55"
      />
      <path
        d="m3 35 17-16-3 12L3 35Zm27-8L45 3l-4 22-11 2Zm14 12 15-15 9-9-3 15-21 9Z"
        fill="currentColor"
      />
      <path
        d="m20 19 10 8 11-2 4-22M59 24l6 6 18 6"
        stroke="var(--sidebar-text)"
        strokeOpacity=".7"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function ContourLines({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`contour-lines ${className}`}
      viewBox="0 0 600 230"
      fill="none"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      {Array.from({ length: 17 }, (_, i) => (
        <path
          key={i}
          d={`M${-100 + i * 9} ${210 + i * 9} C${150 + i * 4} ${50 + i * 7},${230 + i * 8} ${280 - i * 4},${390 + i * 9} ${100 + i * 3} S${590 + i * 6} ${20 + i * 4},700 40`}
          stroke="currentColor"
          strokeWidth=".8"
          opacity={0.28 + i * 0.018}
        />
      ))}
    </svg>
  );
}

export function Landscape({
  className = "",
  architectural = false,
}: {
  className?: string;
  architectural?: boolean;
}) {
  const id = useId().replaceAll(":", "");
  return (
    <svg
      className={`studio-landscape ${className}`}
      viewBox="0 0 1440 380"
      preserveAspectRatio="xMidYMax slice"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={`${id}-mist`}
          x1="720"
          y1="40"
          x2="720"
          y2="380"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--landscape-far, #c5cfcc)" stopOpacity=".1" />
          <stop
            offset="1"
            stopColor="var(--landscape-far, #c5cfcc)"
            stopOpacity=".8"
          />
        </linearGradient>
        <linearGradient
          id={`${id}-ridge`}
          x1="850"
          y1="140"
          x2="850"
          y2="380"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--landscape-near, #92a7a4)" stopOpacity=".75" />
          <stop
            offset="1"
            stopColor="var(--landscape-near, #92a7a4)"
            stopOpacity=".04"
          />
        </linearGradient>
        <linearGradient
          id={`${id}-sun`}
          x1="1120"
          y1="30"
          x2="1120"
          y2="190"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--brand-copper)" stopOpacity=".62" />
          <stop offset="1" stopColor="var(--brand-copper)" stopOpacity=".02" />
        </linearGradient>
      </defs>
      <circle cx="1128" cy="113" r="65" fill={`url(#${id}-sun)`} />
      <path
        d="M0 124C55 58 94 104 155 114S233 111 293 146s101 22 168 48 110-5 171 30 104-9 162 11 114-14 174-26 119-63 189-46 132-53 190-34 67 5 93-4V380H0Z"
        fill={`url(#${id}-mist)`}
      />
      <path
        d="M160 365c99-2 127-49 206-47s121-51 185-38 98-37 160-33 100-49 169-29 108-25 166-50 87-54 145-54 91-35 141-18 74-16 108-2v286H160Z"
        fill={`url(#${id}-ridge)`}
      />
      <path
        d="M410 377c81-21 126-53 190-48s91-37 154-25 105-45 169-31 112-32 174-15 92-35 160-20 111-19 183-3v145H410Z"
        fill="var(--landscape-near, #92a7a4)"
        opacity=".15"
      />
      <path
        d="M0 358c280-32 370 38 650-2s425 12 790-24v48H0Z"
        fill="var(--paper)"
        opacity=".8"
      />
      {architectural && (
        <g
          stroke="var(--landscape-structure, #54716e)"
          strokeWidth="3"
          opacity=".58"
        >
          <path d="M1286 330V113l94-29v246M1294 330V119l94-28v239M1303 330V126l94-28v232M1312 330V133l94-28v225" />
          <path
            d="M1176 335v-76h88v76m-80 0v-69h88v69m-80 0v-62h88v62"
            strokeWidth="2"
            opacity=".7"
          />
        </g>
      )}
      <path
        d="M0 377h1440"
        stroke="var(--landscape-near, #92a7a4)"
        opacity=".2"
      />
    </svg>
  );
}
