import { NextResponse } from "next/server";
import { MusicTrack } from "@/types";
import { isMusicSongTrack } from "@/utils/music-recommendations";

interface SpotifyRawTrack {
  title?: string;
  subtitle?: string;
  duration?: number;
}

function parseSpotifyUrl(rawUrl: string): { type: "playlist" | "album" | "track"; id: string } | null {
  const trimmed = rawUrl.trim();
  const webMatch = trimmed.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album|track)\/([a-zA-Z0-9]+)/i);
  if (webMatch && webMatch[1] && webMatch[2]) {
    return {
      type: webMatch[1].toLowerCase() as "playlist" | "album" | "track",
      id: webMatch[2],
    };
  }
  const uriMatch = trimmed.match(/spotify:(playlist|album|track):([a-zA-Z0-9]+)/i);
  if (uriMatch && uriMatch[1] && uriMatch[2]) {
    return {
      type: uriMatch[1].toLowerCase() as "playlist" | "album" | "track",
      id: uriMatch[2],
    };
  }
  return null;
}

function parseDurationToSeconds(durationText: string): number {
  if (!durationText) return 210;
  const parts = durationText.split(":").map(Number);
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 210;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

async function resolveTrackOnYouTube(title: string, artist: string, fallbackDurationMs?: number): Promise<MusicTrack | null> {
  const query = `${title} ${artist} audio`.trim();
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=IN`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match || !match[1]) return null;

    const data = JSON.parse(match[1]);
    const contents =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

    for (const section of contents) {
      const items = section?.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const v = item?.videoRenderer;
        if (!v || !v.videoId) continue;

        const ytTitle = v.title?.runs?.[0]?.text || title;
        const durationStr = v.lengthText?.simpleText || "";
        const sec = durationStr
          ? parseDurationToSeconds(durationStr)
          : fallbackDurationMs
          ? Math.round(fallbackDurationMs / 1000)
          : 210;

        if (sec > 720) continue; // Skip long mixes / full movies
        const ytArtist = v.ownerText?.runs?.[0]?.text || artist || "";
        if (!isMusicSongTrack(ytTitle, ytArtist, sec, false)) continue;

        const thumb =
          v.thumbnail?.thumbnails?.[v.thumbnail.thumbnails.length - 1]?.url ||
          `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;

        return {
          id: v.videoId,
          title,
          artist: artist || v.ownerText?.runs?.[0]?.text || "Spotify Import",
          duration: sec,
          durationFormatted: durationStr || formatDuration(sec),
          thumbnail: thumb,
          url: `https://www.youtube.com/watch?v=${v.videoId}`,
          source: "youtube",
        };
      }
    }
  } catch (err) {
    console.warn("YouTube resolve error for Spotify track:", query, err);
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rawUrl = String(body?.url || "").trim();
    if (!rawUrl) {
      return NextResponse.json({ success: false, error: "Please provide a Spotify URL." }, { status: 400 });
    }

    const parsed = parseSpotifyUrl(rawUrl);
    if (!parsed) {
      return NextResponse.json(
        { success: false, error: "Invalid Spotify URL. Paste a public Spotify playlist, album, or track link." },
        { status: 400 }
      );
    }

    const embedUrl = `https://open.spotify.com/embed/${parsed.type}/${parsed.id}`;
    const res = await fetch(embedUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: "Could not access that Spotify link. Make sure the playlist is Public." },
        { status: 404 }
      );
    }

    const html = await res.text();
    const idx = html.indexOf("__NEXT_DATA__");
    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Could not read playlist data. Make sure the Spotify playlist is Public." },
        { status: 422 }
      );
    }

    const start = html.indexOf(">", idx) + 1;
    const end = html.indexOf("</script>", start);
    const nextData = JSON.parse(html.slice(start, end));
    const entity = nextData?.props?.pageProps?.state?.data?.entity;

    if (!entity) {
      return NextResponse.json(
        { success: false, error: "Playlist not found or is private." },
        { status: 404 }
      );
    }

    const playlistName: string = entity.name || entity.title || "Spotify Playlist";
    const coverUrl: string | undefined =
      entity.coverArt?.sources?.[0]?.url ||
      entity.visualIdentity?.image?.[0]?.url ||
      undefined;

    const rawTracks: SpotifyRawTrack[] =
      parsed.type === "track"
        ? [{ title: entity.name || entity.title, subtitle: entity.subtitle, duration: entity.duration }]
        : Array.isArray(entity.trackList)
        ? entity.trackList
        : [];

    if (rawTracks.length === 0) {
      return NextResponse.json(
        { success: false, error: "No tracks found in this Spotify playlist." },
        { status: 404 }
      );
    }

    // Cap at 25 tracks per import so serverless execution stays fast and reliable
    const targetTracks = rawTracks.slice(0, 25);
    const resolvedTracks: MusicTrack[] = [];

    const batchSize = 5;
    for (let i = 0; i < targetTracks.length; i += batchSize) {
      const batch = targetTracks.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map((t) =>
          resolveTrackOnYouTube(t.title || "", t.subtitle || "", t.duration)
        )
      );
      for (const track of batchResults) {
        if (track && !resolvedTracks.some((existing) => existing.id === track.id)) {
          resolvedTracks.push(track);
        }
      }
    }

    if (resolvedTracks.length === 0) {
      return NextResponse.json(
        { success: false, error: "Could not match playable audio for these tracks." },
        { status: 422 }
      );
    }

    return NextResponse.json({
      success: true,
      type: parsed.type,
      playlistName,
      coverUrl: coverUrl || resolvedTracks[0]?.thumbnail,
      totalFound: rawTracks.length,
      importedCount: resolvedTracks.length,
      tracks: resolvedTracks,
    });
  } catch (err) {
    console.error("Spotify import error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to import Spotify playlist. Please try again." },
      { status: 500 }
    );
  }
}
