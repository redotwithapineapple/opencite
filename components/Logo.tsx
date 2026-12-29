import { useId } from "react";
import { cn } from "@/lib/format";

interface LogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

export default function Logo({ size = "md", className }: LogoProps) {
  const rawId = useId();
  const gid = `ocg-${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <span className={cn("brand", `brand-${size}`, className)} aria-label="OpenCite">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id={gid} x1="6" y1="6" x2="34" y2="34" gradientUnits="userSpaceOnUse">
              <stop stopColor="#B9ACFF" />
              <stop offset="0.5" stopColor="#6FD6FF" />
              <stop offset="1" stopColor="#7CE8C5" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="14.5" stroke={`url(#${gid})`} strokeOpacity="0.32" strokeWidth="1.2" />
          <path
            d="M11.5 25.5L17 14.8L23.4 21.2L28.8 10.8"
            stroke={`url(#${gid})`}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="11.5" cy="25.5" r="2.7" fill="#F4F2FF" />
          <circle cx="17" cy="14.8" r="2.4" fill="#7CE8C5" />
          <circle cx="23.4" cy="21.2" r="2.4" fill="#6FD6FF" />
          <circle cx="28.8" cy="10.8" r="3" fill="#FFC97A" />
        </svg>
      </span>
      {size !== "sm" && (
        <span className="brand-word">
          Open<span>Cite</span>
        </span>
      )}
    </span>
  );
}
