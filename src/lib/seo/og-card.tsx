import { ImageResponse } from "next/og";

export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;

export interface SignOffOgCardProps {
  heading: string;
  subtitle: string;
  footerLeft: string;
  footerRight: string;
  dotColor?: string;
  badgeText?: string;
}

/**
 * Shared 1200x630 Ink-on-Paper OpenGraph card used for both the public landing preview
 * and per-project WhatsApp `/r/[token]` link previews.
 */
export function buildSignOffOgImageResponse({
  heading,
  subtitle,
  footerLeft,
  footerRight,
  dotColor = "#10B981",
  badgeText,
}: SignOffOgCardProps): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#F3F3EF",
        color: "#141414",
        padding: "56px 64px",
        borderBottom: "12px solid #141414",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <svg width="48" height="48" viewBox="0 0 64 64">
            <circle cx="14" cy="14" r="10" fill="#141414" />
            <path d="M19 19L37 37" stroke="#141414" strokeWidth="6" />
            <rect x="34" y="34" width="26" height="26" fill="#141414" />
          </svg>
          <span style={{ fontSize: "34px", fontWeight: 700, letterSpacing: "-0.02em" }}>
            SignOff
          </span>
        </div>

        {badgeText ? (
          <span
            style={{
              border: "2px solid #141414",
              padding: "8px 18px",
              fontSize: "20px",
              fontWeight: 600,
            }}
          >
            {badgeText}
          </span>
        ) : null}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "980px" }}>
        <div
          style={{
            fontSize: heading.length > 44 ? "54px" : "64px",
            fontWeight: 700,
            lineHeight: 1.06,
            letterSpacing: "-0.03em",
          }}
        >
          {heading}
        </div>
        <div style={{ fontSize: "26px", color: "#52524E", lineHeight: 1.4 }}>{subtitle}</div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          backgroundColor: "#141414",
          color: "#F3F3EF",
          padding: "18px 26px",
          fontSize: "20px",
        }}
      >
        <span>{footerLeft}</span>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span
            style={{
              width: "12px",
              height: "12px",
              borderRadius: "9999px",
              backgroundColor: dotColor,
            }}
          />
          <span style={{ color: dotColor, fontWeight: 700 }}>{footerRight}</span>
        </div>
      </div>
    </div>,
    { ...OG_IMAGE_SIZE }
  );
}
