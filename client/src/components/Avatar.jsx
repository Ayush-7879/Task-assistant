// The user's display picture, or their initials on a gold circle when there is none.
export const initialsOf = (name) =>
  (name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

export default function Avatar({ user, className = "h-10 w-10 text-sm" }) {
  if (user?.avatar) {
    return <img src={user.avatar} alt="" className={`${className} shrink-0 rounded-full object-cover shadow-sm ring-1 ring-black/5`} />;
  }
  return (
    <span
      aria-hidden="true"
      className={`${className} flex shrink-0 items-center justify-center rounded-full bg-linear-to-br from-gold to-brand font-semibold text-on-brand shadow-sm ring-1 ring-black/5`}
    >
      {initialsOf(user?.name)}
    </span>
  );
}
