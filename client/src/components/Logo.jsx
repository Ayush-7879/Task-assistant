// The app mark: a navy tile with a gold check. Same colours in light and dark.
export default function Logo({ size = 36 }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center shadow-md"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: "linear-gradient(135deg, #2a3f6b 0%, #0b1428 100%)",
        boxShadow: "inset 0 0 0 1px rgba(252,163,17,0.4), 0 4px 10px -4px rgba(11,20,40,0.5)",
      }}
    >
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" stroke="#fca311" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}
