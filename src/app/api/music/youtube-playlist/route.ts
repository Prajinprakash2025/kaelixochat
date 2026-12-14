import { NextResponse } from "next/server";
import { MusicTrack } from "@/types";

function extractPlaylistId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/[?&]list=([a-zA-Z0-9_-]+)/i);
  if (match && match[1]) return match[1];
  if (/^(PL|OLAK|UU|RD|LL)[a-zA-Z0-9_-]{8,}$/i.test(trimmed)) return trimmed;
  return null;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rawUrl = String(body?.url || "").trim();
    const listId = extractPlaylistId(rawUrl);

    if (!listId) {
      return NextResponse.json(
        { success: false, error: "Invalid YouTube playlist URL." },
        { status: 400 }
      );
    }

    const videoParamMatch = rawUrl.match(/[?&]v=([a-zA-Z0-9_-]{11})/i);
    const rdVideoId = listId.startsWith("RD") && listId.length >= 13 ? listId.slice(2, 13) : null;
    const targetVideoId = videoParamMatch?.[1] || rdVideoId;

    const targetUrl =
      listId.startsWith("RD") && targetVideoId
        ? `https://www.youtube.com/watch?v=${encodeURIComponent(targetVideoId)}&list=${encodeURIComponent(listId)}&hl=en`
        : `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}&hl=en`;

    const res = await fetch(targetUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: "Could not load YouTube playlist. Make sure it is Public or Unlisted." },
        { status: 404 }
      );
    }

    const html = await res.text();
    const marker = "var ytInitialData = ";
    const idx = html.indexOf(marker);
    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Could not read YouTube playlist data." },
        { status: 422 }
      );
    }

    const start = idx + marker.length;
    const end = html.indexOf(";</script>", start);
    const data = JSON.parse(html.slice(start, end));

    const playlistName: string =
      data?.metadata?.playlistMetadataRenderer?.title ||
      data?.header?.playlistHeaderRenderer?.title?.simpleText ||
      data?.contents?.twoColumnWatchNextResults?.playlist?.playlist?.title ||
      "YouTube Playlist";

    const tracks: MusicTrack[] = [];
    const seenIds = new Set<string>();

    const walk = (obj: any) => {
      if (!obj || typeof obj !== "object" || tracks.length >= 40) return;

      if (obj.playlistPanelVideoRenderer?.videoId) {
        const v = obj.playlistPanelVideoRenderer;
        const videoId = String(v.videoId);
        if (/^[a-zA-Z0-9_-]{11}$/.test(videoId) && !seenIds.has(videoId)) {
          seenIds.add(videoId);
          const title = v.title?.simpleText || v.title?.runs?.[0]?.text || "YouTube Audio";
          const artist = v.shortBylineText?.runs?.[0]?.text || "YouTube";
          const thumbs = v.thumbnail?.thumbnails;
          const thumb =
            (Array.isArray(thumbs) && thumbs[thumbs.length - 1]?.url) ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

          tracks.push({
            id: videoId,
            title,
            artist,
            duration: 210,
            durationFormatted: v.lengthText?.simpleText || "3:30",
            thumbnail: thumb,
            url: `https://www.youtube.com/watch?v=${videoId}`,
            source: "youtube",
          });
        }
        return;
      }

      if (obj.lockupViewModel?.contentId) {
        const videoId = String(obj.lockupViewModel.contentId);
        if (/^[a-zA-Z0-9_-]{11}$/.test(videoId) && !seenIds.has(videoId)) {
          seenIds.add(videoId);
          const meta = obj.lockupViewModel.metadata?.lockupMetadataViewModel;
          const title = meta?.title?.content || "YouTube Audio";
          const artist =
            meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content ||
            "YouTube";
          const sources = obj.lockupViewModel.contentImage?.thumbnailViewModel?.image?.sources;
          const thumb =
            (Array.isArray(sources) && sources[sources.length - 1]?.url) ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

          tracks.push({
            id: videoId,
            title,
            artist,
            duration: 210,
            durationFormatted: "3:30",
            thumbnail: thumb,
            url: `https://www.youtube.com/watch?v=${videoId}`,
            source: "youtube",
          });
        }
        return;
      }

      if (obj.playlistVideoRenderer?.videoId) {
        const v = obj.playlistVideoRenderer;
        const videoId = String(v.videoId);
        if (/^[a-zA-Z0-9_-]{11}$/.test(videoId) && !seenIds.has(videoId)) {
          seenIds.add(videoId);
          const title = v.title?.runs?.[0]?.text || v.title?.simpleText || "YouTube Audio";
          const artist = v.shortBylineText?.runs?.[0]?.text || "YouTube";
          const thumb =
            v.thumbnail?.thumbnails?.[v.thumbnail.thumbnails.length - 1]?.url ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
          const sec = v.lengthSeconds ? parseInt(v.lengthSeconds, 10) : 210;

          tracks.push({
            id: videoId,
            title,
            artist,
            duration: sec || 210,
            durationFormatted: v.lengthText?.simpleText || "3:30",
            thumbnail: thumb,
            url: `https://www.youtube.com/watch?v=${videoId}`,
            source: "youtube",
          });
        }
        return;
      }

      for (const val of Object.values(obj)) {
        walk(val);
      }
    };

    walk(data);

    if (tracks.length === 0) {
      return NextResponse.json(
        { success: false, error: "No playable videos found in this YouTube playlist. Make sure it is Public or Unlisted." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      playlistName,
      coverUrl: tracks[0]?.thumbnail,
      importedCount: tracks.length,
      tracks,
    });
  } catch (err) {
    console.error("YouTube playlist import error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to import YouTube playlist." },
      { status: 500 }
    );
  }
}
