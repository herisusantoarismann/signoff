import { ImageResponse } from "next/og";

export const alt = "SignOff — Review Desain & ACC Klien Tanpa Drama";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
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

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "900px" }}>
          <div style={{ fontSize: "66px", fontWeight: 700, lineHeight: 1.04, letterSpacing: "-0.03em" }}>
            Revisi terarah. ACC jelas. Bebas drama.
          </div>
          <div style={{ fontSize: "26px", color: "#52524E", lineHeight: 1.4 }}>
            Pin feedback langsung di desain, bandingkan v1 vs v2, dan kunci persetujuan klien lewat satu link WhatsApp tanpa login.
          </div>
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
          <span>ACC · v2 · Disetujui lewat link review</span>
          <span style={{ color: "#10B981", fontWeight: 700 }}>VERSI FINAL TERKUNCI</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
