export function PlatformIcon({
  platform,
  className = "h-4 w-4 text-slate-900",
}) {
  const p = String(platform || "").toLowerCase();
  const common = { className, viewBox: "0 0 24 24", "aria-hidden": true };

  if (p === "instagram") {
    return (
      <svg {...common}>
        <path
          fill="currentColor"
          d="M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9A5.5 5.5 0 0 1 16.5 22h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2Zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9A3.5 3.5 0 0 0 20 16.5v-9A3.5 3.5 0 0 0 16.5 4h-9Zm10.25 1.75a1 1 0 1 1 0 2 1 1 0 0 1 0-2ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"
        />
      </svg>
    );
  }

  if (p === "youtube") {
    return (
      <svg {...common}>
        <path
          fill="currentColor"
          d="M21.6 7.2a3 3 0 0 0-2.1-2.1C17.8 4.7 12 4.7 12 4.7s-5.8 0-7.5.4A3 3 0 0 0 2 12c0 1.6.1 3.2.4 4.8a3 3 0 0 0 2.1 2.1c1.7.4 7.5.4 7.5.4s5.8 0 7.5-.4a3 3 0 0 0 2.1-2.1c.3-1.6.4-3.2.4-4.8s-.1-3.2-.4-4.8ZM10 15.5v-7l6 3.5-6 3.5Z"
        />
      </svg>
    );
  }

  if (p === "x" || p === "twitter") {
    return (
      <svg {...common}>
        <path
          fill="currentColor"
          d="M18.9 2H22l-7.2 8.2L23 22h-6.6l-5.2-6.8L5.2 22H2l7.8-8.9L1 2h6.8l4.7 6.1L18.9 2Zm-1.2 18h1.7L6.2 3.9H4.4L17.7 20Z"
        />
      </svg>
    );
  }

  if (p === "tiktok") {
    return (
      <svg {...common}>
        <path
          fill="currentColor"
          d="M14 3h2.2c.2 2 1.6 3.8 3.5 4.4V9.6c-1.5-.1-2.8-.6-3.7-1.4v6.2a6.1 6.1 0 1 1-6.1-6.1c.4 0 .9 0 1.3.1v2.2c-.4-.1-.8-.2-1.3-.2a3.7 3.7 0 1 0 3.7 3.7V3Z"
        />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="4" fill="currentColor" />
    </svg>
  );
}
