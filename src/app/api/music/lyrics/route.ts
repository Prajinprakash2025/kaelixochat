import { NextResponse } from "next/server";
import { cleanRawTitle, cleanRawArtist } from "@/utils/music-recommendations";

interface LyricLine {
  time: number;
  text: string;
}

function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const rawLine of lrc.split(/\r?\n/)) {
    const match = rawLine.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
    if (!match) continue;
    const min = parseInt(match[1], 10);
    const sec = parseInt(match[2], 10);
    const msStr = match[3] || "0";
    const ms = parseInt(msStr.padEnd(3, "0").slice(0, 3), 10);
    const time = min * 60 + sec + ms / 1000;
    const text = (match[4] || "").trim();
    if (text) {
      lines.push({ time, text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

function sanitizeSearchTitle(raw: string): string {
  return cleanRawTitle(raw)
    .replace(/\|.*$/, "")
    .replace(/\b(lyrical|video\s*song|audio\s*song|full\s*song|official\s*audio|4k|hd)\b/gi, "")
    .replace(/[#@]\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function queryLrclib(q: string) {
  if (!q.trim()) return [];
  const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q.trim())}`, {
    headers: { "User-Agent": "MayaChat-Music/1.0" },
    next: { revalidate: 3600 },
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawTitle = searchParams.get("title") || "";
    const rawArtist = searchParams.get("artist") || "";

    const title = sanitizeSearchTitle(rawTitle);
    const artist = cleanRawArtist(rawArtist).replace(/- Topic$/i, "").trim();

    if (!title) {
      return NextResponse.json({ success: false, lines: [], plainLyrics: "" }, { status: 400 });
    }

    let results = await queryLrclib(`${title} ${artist}`);
    if (results.length === 0) {
      results = await queryLrclib(title);
    }

    const bestSynced = results.find((r: any) => typeof r?.syncedLyrics === "string" && r.syncedLyrics.trim().length > 0);
    const bestPlain = results.find((r: any) => typeof r?.plainLyrics === "string" && r.plainLyrics.trim().length > 0);
    const chosen = bestSynced || bestPlain;

    if (!chosen) {
      return NextResponse.json({
        success: false,
        synced: false,
        lines: [],
        plainLyrics: "",
      });
    }

    const lines = chosen.syncedLyrics ? parseLrc(chosen.syncedLyrics) : [];
    const plainLyrics =
      chosen.plainLyrics ||
      lines.map((l) => l.text).join("\n");

    return NextResponse.json({
      success: true,
      synced: lines.length > 0,
      lines,
      plainLyrics,
      trackName: chosen.trackName || title,
      artistName: chosen.artistName || artist,
    });
  } catch (err) {
    console.warn("Lyrics fetch error:", err);
    return NextResponse.json({ success: false, lines: [], plainLyrics: "" }, { status: 500 });
  }
}
