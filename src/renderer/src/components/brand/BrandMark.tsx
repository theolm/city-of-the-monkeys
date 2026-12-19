import { cn } from '@/lib/cn'

type BrandMarkProps = {
  className?: string
  framed?: boolean
  title?: string
}

/**
 * Theme-adaptive vector brand mark for City of the Monkeys.
 * Colors resolve dynamically via `--brand-*` CSS custom properties so the mark
 * stays harmonized across Light/Dark modes and all user-selectable color schemes.
 */
export function BrandMark({
  className,
  framed = true,
  title = 'City of the Monkeys'
}: BrandMarkProps): React.JSX.Element {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      role="img"
      aria-label={title}
      className={cn('shrink-0 select-none', framed && 'rounded-[22.6%]', className)}
    >
      {framed && (
        <>
          <rect width="128" height="128" rx="29" fill="var(--brand-bg)" />
          <rect
            x="2"
            y="2"
            width="124"
            height="124"
            rx="27"
            fill="none"
            stroke="var(--brand-border)"
            strokeWidth="4"
          />
        </>
      )}
      <path
        fill="var(--brand-crown)"
        d="M31 46 40 33 54 26 H74 L88 33 97 46 93 50 64 59 35 50 Z"
      />
      <path
        fill="var(--brand-edge)"
        d="M31 46 20 43 14 52 18 68 29 72 35 50 Z"
      />
      <path
        fill="var(--brand-edge)"
        d="M97 46 108 43 114 52 110 68 99 72 93 50 Z"
      />
      <path
        fill="var(--brand-cheek-l)"
        d="M35 50 29 72 37 93 53 103 51 91 47 83 54 70 44 67 Z"
      />
      <path
        fill="var(--brand-cheek-r)"
        d="M93 50 99 72 91 93 75 103 77 91 81 83 74 70 84 67 Z"
      />
      <path fill="var(--brand-edge)" d="M53 103 H75 L77 91 H51 Z" />
      <path
        fill="var(--brand-eyes)"
        d="M50 62 60 65 57 70 51 68ZM78 62 68 65 71 70 77 68Z"
      />
    </svg>
  )
}
