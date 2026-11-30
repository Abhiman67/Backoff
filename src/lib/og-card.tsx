import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";
export const OG_ALT = "VidyaSarthi — Your personal AI team for college";

const AGENT_BADGES = [
  { label: "Study Coach", bg: "#f4d35e" },
  { label: "Project Guide", bg: "#9bd8e5" },
  { label: "Career Scout", bg: "#b7dcb2" },
  { label: "Writing Lab", bg: "#ead9f2" },
  { label: "Code Mentor", bg: "#ffd2b4" },
  { label: "Interview Prep", bg: "#d6d4f7" },
];

export function createSocialImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#f7f5f0",
          padding: "56px 64px",
          fontFamily: "sans-serif",
          color: "#17202a",
        }}
      >
        {/* Top brand bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <svg width="64" height="64" viewBox="0 0 64 64">
              <path
                d="M14 2 H50 Q62 2 62 14 V46 L50 62 H14 Q2 62 2 50 V14 Q2 2 14 2 Z"
                fill="#06402B"
              />
              <path
                d="M14 22 H23 L32 43 L41 22 H50 L35.5 52 H28.5 Z"
                fill="#FFFDF9"
              />
              <circle cx="43" cy="16" r="3.2" fill="#FFD34D" />
            </svg>
            <span
              style={{
                fontSize: 34,
                fontWeight: 800,
                letterSpacing: "-0.04em",
                color: "#17202a",
              }}
            >
              VidyaSarthi
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              backgroundColor: "#06402b",
              color: "#fffdf9",
              padding: "10px 20px",
              borderRadius: 999,
              fontSize: 18,
              fontWeight: 700,
            }}
          >
            <div
              style={{
                width: 10,
                height: 10,
                borderRadius: 999,
                backgroundColor: "#ffd34d",
              }}
            />
            <span>Personal AI Team for Students</span>
          </div>
        </div>

        {/* Main headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 64,
              fontWeight: 800,
              lineHeight: 1.05,
              letterSpacing: "-0.04em",
            }}
          >
            <span>Your goals in.</span>
            <span style={{ color: "#06402b" }}>Momentum out.</span>
          </div>
          <div
            style={{
              fontSize: 26,
              color: "#6f777f",
              lineHeight: 1.4,
              maxWidth: 920,
            }}
          >
            Six specialized student agents sharing your notes, projects, and deadlines — with human approval built in.
          </div>
        </div>

        {/* Agent pills */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {AGENT_BADGES.map((badge) => (
            <div
              key={badge.label}
              style={{
                display: "flex",
                alignItems: "center",
                backgroundColor: badge.bg,
                color: "#17202a",
                padding: "10px 20px",
                borderRadius: 14,
                fontSize: 18,
                fontWeight: 700,
                border: "1px solid #e6e1d7",
              }}
            >
              {badge.label}
            </div>
          ))}
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
