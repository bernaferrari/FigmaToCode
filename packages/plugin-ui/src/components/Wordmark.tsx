import { useId } from "react";

// The README lettering with a tighter crop and theme-aware ink.
export function Wordmark({ className = "wordmark" }: { className?: string }) {
  const prefix = useId();
  return (
    <svg viewBox="62 87 1156 283" aria-hidden="true" className={className}>
      <defs>
        <rect
          id={prefix + "-handle"}
          width="14"
          height="14"
          x="-7"
          y="-7"
          fill="#fff"
          stroke="var(--blue)"
          strokeWidth="3"
        />
        <path
          id={prefix + "-cursor"}
          d="M0 0 9 70 25 52 41 79 56 70 40 44 65 40Z"
        />
        <path
          id={prefix + "-word-burst"}
          d="M0 -103 16 -81 39 -95 46 -69 73 -73 69 -46 95 -39 81 -16 103 0 81 16 95 39 69 46 73 73 46 69 39 95 16 81 0 103 -16 81 -39 95 -46 69 -73 73 -69 46 -95 39 -81 16 -103 0 -81 -16 -95 -39 -69 -46 -73 -73 -46 -69 -39 -95 -16 -81Z"
        />
      </defs>

      <g transform="translate(77 105)">
        <rect
          width="504"
          height="198"
          fill="var(--paper)"
          stroke="var(--blue)"
          strokeWidth="3"
        />
        <use href={"#" + prefix + "-handle"} />
        <use href={"#" + prefix + "-handle"} x="504" />
        <use href={"#" + prefix + "-handle"} y="198" />
        <use href={"#" + prefix + "-handle"} x="504" y="198" />
        <text
          x="252"
          y="233"
          textAnchor="middle"
          fontFamily="Menlo, monospace"
          fontSize="19"
          fontWeight="bold"
          fill="var(--blue)"
        >
          504 × 198
        </text>
        <g
          fill="currentColor"
          transform="translate(20 18) scale(.965 1)"
          fillRule="evenodd"
        >
          <path d="M0 4H87V30H30V56H80V82H30V128H0Z" />
          <circle cx="112" cy="16" r="16" />
          <path d="M98 39H126V128H98Z" />
          <path d="M205 39H233V123C233 153 214 170 183 170Q143 170 137 139H165Q169 149 184 149Q205 149 205 127V115Q196 128 177 128C153 128 135 110 135 82S153 36 177 36Q196 36 205 50ZM185 60C172 60 164 69 164 82S172 104 185 104 206 95 206 82 198 60 185 60Z" />
          <path
            d="M245 39H273V51Q282 36 301 36Q320 36 328 53Q340 36 360 36C380 36 393 49 393 72V128H365V78Q365 61 350 61T334 79V128H306V78Q306 61 291 61T273 79V128H245Z"
            transform="translate(16 0) scale(.93 1)"
          />
          <path
            d="M392 67C394 46 410 36 435 36Q477 36 477 73V128H450V117Q440 131 421 131C401 131 389 120 389 104Q389 78 424 75L449 72V70Q449 57 434 57Q421 57 419 67ZM449 89 430 92Q417 94 417 102Q417 111 430 111Q449 111 449 92Z"
            transform="translate(1 0)"
          />
        </g>
        <g
          transform="translate(43 167) rotate(-9)"
          stroke="#171814"
          strokeWidth="5"
          strokeLinejoin="round"
        >
          <use href={"#" + prefix + "-cursor"} y="6" fill="#171814" />
          <use href={"#" + prefix + "-cursor"} fill="white" />
        </g>
      </g>

      <g transform="translate(662 201) rotate(-12) scale(.87)">
        <use href={"#" + prefix + "-word-burst"} x="3" y="7" fill="#171814" />
        <use
          href={"#" + prefix + "-word-burst"}
          fill="#ff532d"
          stroke="#171814"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <g fill="#171814" fillRule="evenodd">
          <path d="M-23 -40 -7 -44 -14 -22H2L-1 -14H-17L-28 17Q-32 31 -12 13L-9 17C-24 37 -52 40 -45 18L-34 -14H-45L-43 -20Q-30 -23 -23 -40Z" />
          <path d="M24 -24C42 -24 49 -14 45 3C41 19 27 32 10 32S-14 21 -10 5C-6 -12 8 -24 24 -24ZM26 -18C16 -18 2 26 11 26 21 26 36 -18 26 -18Z" />
        </g>
      </g>

      <g
        transform="translate(767 125) scale(12)"
        fill="currentColor"
        fillRule="evenodd"
      >
        <path d="M2 0H6V1H7V2H8V3H6V2H2V9H6V8H8V9H7V10H6V11H2V10H1V9H0V2H1V1H2Z" />
        <path d="M10 3H15V4H16V10H15V11H10V10H9V4H10ZM11 5V9H14V5Z" />
        <path d="M22 0H24V11H18V10H17V4H18V3H22ZM19 5V9H22V5Z" />
        <path d="M26 3H31V4H32V8H27V9H32V10H31V11H26V10H25V4H26ZM27 5V6H30V5Z" />
        <path fill="var(--caret)" d="M33 0H36V11H33Z" />
      </g>
    </svg>
  );
}
