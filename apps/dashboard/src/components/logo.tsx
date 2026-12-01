export function Logo({ className = '', withWordmark = true }: { className?: string; withWordmark?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="8" className="fill-accent" />
        <path d="M21.5 11.2A7 7 0 1 0 21.5 20.8" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="22" cy="16" r="2.2" fill="#fff" />
      </svg>
      {withWordmark && <span className="text-[15px] font-semibold tracking-tight">CommerceOS</span>}
    </span>
  );
}
