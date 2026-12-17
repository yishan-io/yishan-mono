type YishanMarkProps = {
  size: number;
  /** Names the mark for screen readers; without one it is decorative. */
  label?: string;
};

/**
 * The Yishan agent's line icon, drawn from the two-peak logo: the near peak in front, the far peak
 * behind it at half strength. It uses the text color and the line-icon stroke, so it sits among them.
 */
export function YishanMark({ size, label }: YishanMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ flexShrink: 0 }}
    >
      <path d="M2 18C4.8 14.6 7.4 10.4 9.6 7.2C10.2 6.4 10.8 6.4 11.4 7.2L14.6 11.2" opacity={0.5} />
      <path d="M8.5 18L15.4 10.4C16 9.8 16.6 9.8 17.2 10.4L22 18" />
    </svg>
  );
}
