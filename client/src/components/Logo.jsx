// The app mark: an emerald tile with a gold check. Same colours in light and dark.
export default function Logo({ size = 36 }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center shadow-md"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: "linear-gradient(135deg, #0f6b60 0%, #0a3631 100%)",
        boxShadow: "inset 0 0 0 1px rgba(217,178,90,0.35), 0 4px 10px -4px rgba(10,54,49,0.5)",
      }}
    >
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" stroke="#e2bd63" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}
