// Joins class names and skips falsy values (the small stand-in for shadcn's clsx + tailwind-merge helper).
export function cn(...classes) {
  return classes.filter(Boolean).join(" ");
}
