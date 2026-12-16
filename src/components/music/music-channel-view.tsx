"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Search,
  Play,
  Pause,
  ListPlus,
  Flame,
  Check,
  Disc3,
  Loader2,
  Sparkles,
  Volume2,
  VolumeX,
  ChevronDown,
  X,
  Plus,
  Shuffle,
  RotateCcw,
  Tag,
  Film,
  Radio,
  Heart,
  Home,
  Music,
  FolderPlus,
  FolderCheck,
  Compass,
  Download,
  SkipForward,
  SkipBack,
  Repeat,
  Headphones,
  Mic2,
  Library,
  Clock,
  ExternalLink,
  ChevronRight,
  ChevronLeft,
  Share2,
  Maximize2,
  MoreVertical,
  Trash2,
  ArrowLeft,
  Pencil,
  Camera,
  Image as ImageIcon,
  Mic,
  AlignLeft,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { MusicTrack, WorkspaceMember, Message, Channel } from "@/types";
import { SyncedMusicPlayer } from "./synced-music-player";
import { MusicReelsView } from "./music-reels-view";
import { ShareSongModal } from "./share-song-modal";
import { EditPlaylistModal } from "./edit-playlist-modal";
import { useMusic } from "@/context/music-context";
import { usePreferences } from "@/context/preferences-context";
import { createClient } from "@/lib/supabase/client";
import {
  isMusicSongTrack,
  deduplicateTracksByTitle,
  loadUserTaste,
  recordTasteSignal,
  getTopTasteForUser,
  UserMusicTaste,
} from "@/utils/music-recommendations";

// Helper to determine optimal text color (dark vs white) for high contrast on any theme accent color
export function getContrastTextColor(hexColor?: string): string {
  if (!hexColor) return "#ffffff";
  const hex = hexColor.replace("#", "");
  if (hex.length === 6) {
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    return yiq >= 150 ? "#0f172a" : "#ffffff";
  }
  return "#ffffff";
}

// Global dispatcher to stage any music track into chat composer or message feed
export function stageTrackToChat(track: MusicTrack) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("kaelixo:stage-music-track", { detail: track })
    );
  }
}

// Helper to create a sleek compact 32px drag preview chip instead of dragging the massive full-size card
export function createCompactDragGhost(e: React.DragEvent, track: MusicTrack) {
  if (typeof document === "undefined") return;

  const ghost = document.createElement("div");
  ghost.style.position = "fixed";
  ghost.style.top = "-9999px";
  ghost.style.left = "-9999px";
  ghost.style.display = "flex";
  ghost.style.alignItems = "center";
  ghost.style.gap = "8px";
  ghost.style.width = "220px";
  ghost.style.maxWidth = "240px";
  ghost.style.padding = "5px 8px";
  ghost.style.background = "#18181b";
  ghost.style.border = "1.5px solid #10b981";
  ghost.style.borderRadius = "12px";
  ghost.style.boxShadow = "0 10px 25px -3px rgba(0, 0, 0, 0.7), 0 4px 6px -2px rgba(0, 0, 0, 0.5)";
  ghost.style.color = "#ffffff";
  ghost.style.zIndex = "999999";
  ghost.style.pointerEvents = "none";
  ghost.style.fontFamily = "system-ui, -apple-system, sans-serif";

  const img = document.createElement("img");
  img.src =
    track.thumbnail ||
    "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=120&q=80";
  img.style.width = "30px";
  img.style.height = "30px";
  img.style.borderRadius = "6px";
  img.style.objectFit = "cover";
  img.style.flexShrink = "0";
  ghost.appendChild(img);

  const textWrap = document.createElement("div");
  textWrap.style.flex = "1";
  textWrap.style.minWidth = "0";
  textWrap.style.overflow = "hidden";

  const titleEl = document.createElement("div");
  titleEl.innerText = cleanSongTitle(track.title);
  titleEl.style.fontSize = "11px";
  titleEl.style.fontWeight = "700";
  titleEl.style.color = "#ffffff";
  titleEl.style.whiteSpace = "nowrap";
  titleEl.style.overflow = "hidden";
  titleEl.style.textOverflow = "ellipsis";
  titleEl.style.lineHeight = "1.2";
  textWrap.appendChild(titleEl);

  const subEl = document.createElement("div");
  subEl.innerText = "🎵 Drop to Share";
  subEl.style.fontSize = "9px";
  subEl.style.fontWeight = "600";
  subEl.style.color = "#34d399";
  subEl.style.whiteSpace = "nowrap";
  subEl.style.overflow = "hidden";
  subEl.style.textOverflow = "ellipsis";
  textWrap.appendChild(subEl);

  ghost.appendChild(textWrap);
  document.body.appendChild(ghost);

  e.dataTransfer.setDragImage(ghost, 20, 20);

  setTimeout(() => {
    if (ghost.parentNode) {
      ghost.parentNode.removeChild(ghost);
    }
  }, 0);
}

interface MusicChannelViewProps {
  currentUser: WorkspaceMember;
  messages: Message[];
  onSendMessage: (content: string) => void;
  channels?: Channel[];
  members?: WorkspaceMember[];
  onSelectChannel?: (channelId: string) => void;
  onSelectDirectMessage?: (member: WorkspaceMember) => void;
  onSendMessageToTarget?: (targetChannelId: string, content: string) => Promise<void> | void;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  songCount: number;
  icon?: string;
  thumbnail?: string;
  gradient?: string;
  isCustom?: boolean;
}

export interface MusicCategory {
  id: string;
  name: string;
  icon: string;
  group?: "language" | "artist" | "mood" | "custom";
}

// Clean YouTube song titles to remove ugly SEO clutter
export function cleanSongTitle(title: string): string {
  if (!title) return "";
  let clean = title;
  if (clean.includes("|")) {
    clean = clean.split("|")[0].trim();
  }
  clean = clean
    .replace(/\s*-\s*(official\s*)?(video|audio|lyric(s)?|music\s*video|visualizer|teaser|trailer|song).*$/gi, "")
    .replace(/\s*[\(\[](official\s*)?(music\s*)?(video|audio|lyric(s)?|4k|hd|remastered|full\s*song|visualizer|special\s*edition).*?[\)\]]/gi, "")
    .replace(/\s*[\(\[](from\s+["'].*?["']|from\s+.*?|soundtrack)[\)\]]/gi, "")
    .replace(/\s*[\(\[](feat\.|ft\.).*?[\)\]]/gi, "")
    .replace(/^@/, "")
    .trim();
  return clean.length >= 2 ? clean : title.split("|")[0].trim() || title;
}

export function cleanArtistName(artist: string): string {
  if (!artist) return "Artist";
  return artist
    .replace(/\s*-\s*topic/gi, "")
    .replace(/\s*official/gi, "")
    .trim() || artist;
}

// Curated Initial Trending Tracks (matching screenshot)
const INITIAL_TRENDING_TRACKS: MusicTrack[] = [
  {
    id: "a3Ue-LN5B9U",
    title: "Aavesham (From Aavesham)",
    artist: "Sushin Shyam",
    thumbnail: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80",
    duration: 220,
    durationFormatted: "03:40",
    url: "https://www.youtube.com/watch?v=a3Ue-LN5B9U",
    source: "youtube",
  },
  {
    id: "tOM-nWPcR4U",
    title: "Illuminati",
    artist: "Dabzee",
    thumbnail: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=800&q=80",
    duration: 198,
    durationFormatted: "03:18",
    url: "https://www.youtube.com/watch?v=tOM-nWPcR4U",
    source: "youtube",
  },
  {
    id: "B9rx8j9Qh-A",
    title: "Manjummel Boys",
    artist: "Sushin Shyam",
    thumbnail: "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=800&q=80",
    duration: 235,
    durationFormatted: "03:55",
    url: "https://www.youtube.com/watch?v=B9rx8j9Qh-A",
    source: "youtube",
  },
  {
    id: "eH3GzNx56UQ",
    title: "Premalu",
    artist: "Vishnu Vijay",
    thumbnail: "https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?auto=format&fit=crop&w=800&q=80",
    duration: 210,
    durationFormatted: "03:30",
    url: "https://www.youtube.com/watch?v=eH3GzNx56UQ",
    source: "youtube",
  },
  {
    id: "l4Z8a-XmY4Q",
    title: "Kadha Thudarunnu",
    artist: "Sushin Shyam",
    thumbnail: "https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=800&q=80",
    duration: 245,
    durationFormatted: "04:05",
    url: "https://www.youtube.com/watch?v=l4Z8a-XmY4Q",
    source: "youtube",
  },
];

// Curated 1-3 Hour Long Mixes, Non-Stop DJ Sets & All-Songs Jukeboxes (Segregated from regular songs)
export const INITIAL_LONG_MIXES: MusicTrack[] = [
  {
    id: "malayalam-2h-jukebox",
    title: "Malayalam Evergreen Non-Stop Super Hits | 2 Hours Jukebox",
    artist: "KJ Yesudas, Chithra, Sushin Shyam",
    duration: 7200,
    durationFormatted: "2:00:00",
    thumbnail: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80",
    url: "https://www.youtube.com/watch?v=epAFDEJImrU",
    source: "youtube",
  },
  {
    id: "tamil-2h-jukebox",
    title: "Tamil Golden Melody & Fast Beats | 2 Hours Non-Stop Hits",
    artist: "Anirudh, AR Rahman, Yuvan",
    duration: 7560,
    durationFormatted: "2:06:00",
    thumbnail: "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&w=800&q=80",
    url: "https://www.youtube.com/watch?v=1F3hm6MfR1k",
    source: "youtube",
  },
  {
    id: "bollywood-2h-romantic",
    title: "Bollywood Romantic & Soulful Hits | 2.5 Hours Non-Stop Jukebox",
    artist: "Arijit Singh, Shreya Ghoshal, Atif Aslam",
    duration: 9000,
    durationFormatted: "2:30:00",
    thumbnail: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=800&q=80",
    url: "https://www.youtube.com/watch?v=BddP6PYo2gs",
    source: "youtube",
  },
  {
    id: "lofi-2h-study",
    title: "Lo-Fi Deep Focus & Chill Beats | 2 Hours Continuous Study Session",
    artist: "Lofi Girl Studio",
    duration: 7200,
    durationFormatted: "2:00:00",
    thumbnail: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=80",
    url: "https://www.youtube.com/watch?v=4xDzrJKXOOY",
    source: "youtube",
  },
  {
    id: "global-top-hits-2026",
    title: "Top Hits 2026 Playlist ~ Trending Music & Deep House 2.5 Hr Mix",
    artist: "Dynamic Deep House",
    duration: 9177,
    durationFormatted: "2:32:57",
    thumbnail: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=800&q=80",
    url: "https://www.youtube.com/watch?v=4NRXx6U8ABQ",
    source: "youtube",
  },
  {
    id: "gym-high-bass-mix",
    title: "Gym & High Bass Workout Motivation | 2 Hours Non-Stop EDM & Trap",
    artist: "Bass Nation",
    duration: 7320,
    durationFormatted: "2:02:00",
    thumbnail: "https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=800&q=80",
    url: "https://www.youtube.com/watch?v=34Na4j8AVgA",
    source: "youtube",
  },
  {
    id: "punjabi-2h-dj-mix",
    title: "Punjabi Super Hits & Bhangra DJ Mix | 2 Hours Non-Stop Party",
    artist: "Diljit Dosanjh, Karan Aujla, AP Dhillon",
    duration: 7200,
    durationFormatted: "2:00:00",
    thumbnail: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=800&q=80",
    url: "https://www.youtube.com/watch?v=KUN5Uf9mObQ",
    source: "youtube",
  },
  {
    id: "ar-rahman-2h-classics",
    title: "A.R. Rahman Pure Magical 90s & 2000s Hits | 2 Hours Jukebox",
    artist: "A.R. Rahman",
    duration: 7800,
    durationFormatted: "2:10:00",
    thumbnail: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=800&q=80",
    url: "https://www.youtube.com/watch?v=epAFDEJImrU",
    source: "youtube",
  },
];

// Curated Playlists
const INITIAL_PLAYLISTS: Playlist[] = [
  {
    id: "liked",
    name: "Liked Songs",
    description: "Your favorite saved tracks",
    songCount: 128,
    icon: "❤️",
    gradient: "from-rose-500 to-pink-600",
  },
  {
    id: "malayalam-hits",
    name: "Malayalam Hits",
    description: "Top viral Malayalam tracks & cinema soundtracks",
    songCount: 5,
    thumbnail: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=400&q=80",
    gradient: "from-amber-500 to-orange-600",
  },
  {
    id: "workout-mix",
    name: "Workout Mix",
    description: "High bass, gym phonk & beast mode energy",
    songCount: 4,
    thumbnail: "https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=400&q=80",
    gradient: "from-purple-600 to-indigo-700",
  },
  {
    id: "chill-vibes",
    name: "Chill Vibes",
    description: "Sunset acoustic, calm melody & study beats",
    songCount: 3,
    thumbnail: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=400&q=80",
    gradient: "from-blue-500 to-cyan-600",
  },
  {
    id: "coding-flow",
    name: "Coding Flow",
    description: "Deep focus synthwave & chiptune for developers",
    songCount: 2,
    thumbnail: "https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=400&q=80",
    gradient: "from-emerald-500 to-teal-700",
  },
];

// Initial Curated Tracks per Playlist
const DEFAULT_PLAYLIST_TRACKS: Record<string, MusicTrack[]> = {
  "malayalam-hits": INITIAL_TRENDING_TRACKS,
  "workout-mix": [
    {
      id: "7wtfhZwyrcc",
      title: "Badass (From Leo)",
      artist: "Anirudh Ravichander",
      thumbnail: "https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=800&q=80",
      duration: 230,
      durationFormatted: "03:50",
      url: "https://www.youtube.com/watch?v=7wtfhZwyrcc",
      source: "youtube",
    },
    {
      id: "tOM-nWPcR4U",
      title: "Illuminati (Bass Boosted)",
      artist: "Dabzee",
      thumbnail: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=800&q=80",
      duration: 198,
      durationFormatted: "03:18",
      url: "https://www.youtube.com/watch?v=tOM-nWPcR4U",
      source: "youtube",
    },
    {
      id: "fn3K-K3n28E",
      title: "Hukum - Thalaivar Alappara",
      artist: "Anirudh Ravichander",
      thumbnail: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=800&q=80",
      duration: 215,
      durationFormatted: "03:35",
      url: "https://www.youtube.com/watch?v=fn3K-K3n28E",
      source: "youtube",
    },
    {
      id: "a3Ue-LN5B9U",
      title: "Aavesham High Bass",
      artist: "Sushin Shyam",
      thumbnail: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80",
      duration: 220,
      durationFormatted: "03:40",
      url: "https://www.youtube.com/watch?v=a3Ue-LN5B9U",
      source: "youtube",
    },
  ],
  "chill-vibes": [
    {
      id: "eH3GzNx56UQ",
      title: "Premalu Chill Acoustic",
      artist: "Vishnu Vijay",
      thumbnail: "https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?auto=format&fit=crop&w=800&q=80",
      duration: 210,
      durationFormatted: "03:30",
      url: "https://www.youtube.com/watch?v=eH3GzNx56UQ",
      source: "youtube",
    },
    {
      id: "B9rx8j9Qh-A",
      title: "Manjummel Boys Acoustic Sunset",
      artist: "Sushin Shyam",
      thumbnail: "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=800&q=80",
      duration: 235,
      durationFormatted: "03:55",
      url: "https://www.youtube.com/watch?v=B9rx8j9Qh-A",
      source: "youtube",
    },
    {
      id: "l4Z8a-XmY4Q",
      title: "Kadha Thudarunnu (Lo-Fi)",
      artist: "Sushin Shyam",
      thumbnail: "https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=800&q=80",
      duration: 245,
      durationFormatted: "04:05",
      url: "https://www.youtube.com/watch?v=l4Z8a-XmY4Q",
      source: "youtube",
    },
  ],
  "coding-flow": [
    {
      id: "jfKfPfyJRdk",
      title: "Lofi Hip Hop - Beats to Relax/Study to",
      artist: "Lofi Girl",
      thumbnail: "https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=800&q=80",
      duration: 3600,
      durationFormatted: "60:00",
      url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
      source: "youtube",
    },
    {
      id: "4xDzrJKXOOY",
      title: "Synthwave Radio - Chill Synth / Cyber beats",
      artist: "Lofi Girl Synth",
      thumbnail: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=80",
      duration: 3600,
      durationFormatted: "60:00",
      url: "https://www.youtube.com/watch?v=4xDzrJKXOOY",
      source: "youtube",
    },
  ],
};

// Rich Categories & Radios
const PRESET_CATEGORIES: MusicCategory[] = [
  { id: "for-you", name: "For You", icon: "✨", group: "mood" },
  { id: "trending", name: "Trending Now", icon: "🔥", group: "language" },
  { id: "malayalam", name: "Malayalam (Kerala)", icon: "🌴", group: "language" },
  { id: "tamil", name: "Tamil Viral", icon: "⚡", group: "language" },
  { id: "hindi", name: "Hindi (Bollywood)", icon: "🌙", group: "language" },
  { id: "english", name: "English Pop", icon: "🌍", group: "language" },
  { id: "korean", name: "Korean (K-Pop)", icon: "🌸", group: "language" },
  { id: "punjabi", name: "Punjabi Hits", icon: "🔥", group: "language" },
  { id: "long-mixes", name: "1-3 Hr Mixes", icon: "📻", group: "mood" },
  { id: "sushin shyam", name: "Sushin Shyam", icon: "🎧", group: "artist" },
  { id: "anirudh", name: "Anirudh", icon: "🎸", group: "artist" },
  { id: "ar rahman", name: "A.R. Rahman", icon: "🎹", group: "artist" },
  { id: "arijit singh", name: "Arijit Singh", icon: "🎙️", group: "artist" },
  { id: "lofi", name: "Lo-Fi & Study", icon: "☕", group: "mood" },
  { id: "gym", name: "Gym & High Bass", icon: "⚡", group: "mood" },
  { id: "nostalgia", name: "90s Evergreen", icon: "📻", group: "mood" },
];

export interface FeaturedArtist {
  id: string;
  name: string;
  tag: string;
  category: "malayalam" | "tamil" | "hindi" | "punjabi" | "global" | "kpop" | "legends";
  query: string;
  image: string;
  monthlyListeners: string;
}

export const FEATURED_ARTISTS: FeaturedArtist[] = [
  // ================= 🌴 MALAYALAM =================
  {
    id: "sushin-shyam",
    name: "Sushin Shyam",
    tag: "Aavesham • Manjummel Boys • Kumbalangi",
    category: "malayalam",
    query: "Sushin Shyam hit songs",
    image: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "4.8M listeners",
  },
  {
    id: "vineeth-sreenivasan",
    name: "Vineeth Sreenivasan",
    tag: "Hridayam • Thattathin Marayathu",
    category: "malayalam",
    query: "Vineeth Sreenivasan hit songs",
    image: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "5.2M listeners",
  },
  {
    id: "shaan-rahman",
    name: "Shaan Rahman",
    tag: "Jimikki Kammal • Om Shanti Oshana",
    category: "malayalam",
    query: "Shaan Rahman songs",
    image: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "3.6M listeners",
  },
  {
    id: "hesham-abdul-wahab",
    name: "Hesham Abdul Wahab",
    tag: "Hridayam • Kushi • Hi Nanna",
    category: "malayalam",
    query: "Hesham Abdul Wahab songs",
    image: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "4.1M listeners",
  },
  {
    id: "dabzee",
    name: "Dabzee",
    tag: "Illuminati • Manavaalan Thug • Vatteppam",
    category: "malayalam",
    query: "Dabzee songs",
    image: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "3.2M listeners",
  },
  {
    id: "vishnu-vijay",
    name: "Vishnu Vijay",
    tag: "Premalu • Thallumaala • Nayattu",
    category: "malayalam",
    query: "Vishnu Vijay songs",
    image: "https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "2.9M listeners",
  },
  {
    id: "gopi-sundar",
    name: "Gopi Sundar",
    tag: "Bangalore Days • Charlie • Pulimurugan",
    category: "malayalam",
    query: "Gopi Sundar hit songs",
    image: "https://images.unsplash.com/photo-1520523839898-50712825e3a7?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "4.5M listeners",
  },
  {
    id: "jassie-gift",
    name: "Jassie Gift",
    tag: "Lajjavathiye • 4 The People • Rain Rain",
    category: "malayalam",
    query: "Jassie Gift Malayalam songs",
    image: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "2.1M listeners",
  },
  {
    id: "deepak-dev",
    name: "Deepak Dev",
    tag: "Urumi • Christian Brothers • Lucifer",
    category: "malayalam",
    query: "Deepak Dev songs",
    image: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "2.7M listeners",
  },
  {
    id: "bijibal",
    name: "Bijibal",
    tag: "Maheshinte Prathikaaram • Vellimoonga",
    category: "malayalam",
    query: "Bijibal songs",
    image: "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "2.4M listeners",
  },
  {
    id: "vedan",
    name: "Vedan",
    tag: "Kuthanthram • Voice of the Voiceless",
    category: "malayalam",
    query: "Vedan Malayalam songs",
    image: "https://images.unsplash.com/photo-1533174072545-7a4b6ad7a6c3?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "1.8M listeners",
  },
  {
    id: "hanumankind",
    name: "Hanumankind",
    tag: "Big Dawgs • The Last Dance • Go To Sleep",
    category: "malayalam",
    query: "Hanumankind songs",
    image: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "18.5M listeners",
  },
  {
    id: "thaikkudam-bridge",
    name: "Thaikkudam Bridge",
    tag: "Navarasam • Fish Rock • Nostalgia",
    category: "malayalam",
    query: "Thaikkudam Bridge songs",
    image: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "2.3M listeners",
  },
  {
    id: "sithara-krishnakumar",
    name: "Sithara Krishnakumar",
    tag: "Cherathukal • Enundodi • Vaanavil",
    category: "malayalam",
    query: "Sithara Krishnakumar songs",
    image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "3.1M listeners",
  },
  {
    id: "job-kurian",
    name: "Job Kurian",
    tag: "Enthavo • Parudeesa • Thaalam",
    category: "malayalam",
    query: "Job Kurian songs",
    image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "1.4M listeners",
  },
  {
    id: "sooraj-santhosh",
    name: "Sooraj Santhosh",
    tag: "Aalolam • Theerame • Maayanadhi",
    category: "malayalam",
    query: "Sooraj Santhosh songs",
    image: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "1.9M listeners",
  },
  {
    id: "rex-vijayan",
    name: "Rex Vijayan",
    tag: "Avial • Neelakasham • Mayanadhi",
    category: "malayalam",
    query: "Rex Vijayan songs",
    image: "https://images.unsplash.com/photo-1465847899084-d164df4dedc6?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "1.6M listeners",
  },
  {
    id: "ks-harisankar",
    name: "K.S. Harisankar",
    tag: "Pavizha Mazha • Jeevamshamayi",
    category: "malayalam",
    query: "KS Harisankar songs",
    image: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "3.8M listeners",
  },
  {
    id: "vijay-yesudas",
    name: "Vijay Yesudas",
    tag: "Malare • Mazhaye • Ee Puzhayum",
    category: "malayalam",
    query: "Vijay Yesudas songs",
    image: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "3.4M listeners",
  },

  // ================= ⚡ TAMIL =================
  {
    id: "anirudh",
    name: "Anirudh Ravichander",
    tag: "Leo • Jailer • Master • Vikram",
    category: "tamil",
    query: "Anirudh Ravichander songs",
    image: "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "16.8M listeners",
  },
  {
    id: "ar-rahman",
    name: "A.R. Rahman",
    tag: "Rockstar • Dil Se • Ponniyin Selvan",
    category: "tamil",
    query: "AR Rahman songs",
    image: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "24.5M listeners",
  },
  {
    id: "yuvan-shankar-raja",
    name: "Yuvan Shankar Raja",
    tag: "Mankatha • Pudhupettai • GOAT",
    category: "tamil",
    query: "Yuvan Shankar Raja songs",
    image: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "9.8M listeners",
  },
  {
    id: "harris-jayaraj",
    name: "Harris Jayaraj",
    tag: "Vaaranam Aayiram • Minnale • Ghajini",
    category: "tamil",
    query: "Harris Jayaraj hit songs",
    image: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "8.2M listeners",
  },
  {
    id: "sid-sriram",
    name: "Sid Sriram",
    tag: "Ennodu Nee Irundhaal • Inkem Inkem",
    category: "tamil",
    query: "Sid Sriram songs",
    image: "https://images.unsplash.com/photo-1465847899084-d164df4dedc6?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "9.5M listeners",
  },
  {
    id: "santhosh-narayanan",
    name: "Santhosh Narayanan",
    tag: "Kabali • Kaala • Sarpatta • Jigarthanda",
    category: "tamil",
    query: "Santhosh Narayanan songs",
    image: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "5.4M listeners",
  },
  {
    id: "sai-abhyankkar",
    name: "Sai Abhyankkar",
    tag: "Katchi Sera • Aasa Kooda",
    category: "tamil",
    query: "Sai Abhyankkar songs",
    image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "4.2M listeners",
  },
  {
    id: "gv-prakash",
    name: "G.V. Prakash Kumar",
    tag: "Aadukalam • Asuran • Soorarai Pottru",
    category: "tamil",
    query: "GV Prakash Kumar songs",
    image: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "6.1M listeners",
  },
  {
    id: "sean-roldan",
    name: "Sean Roldan",
    tag: "Mehandi Circus • Joker • VIP 2",
    category: "tamil",
    query: "Sean Roldan songs",
    image: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "2.3M listeners",
  },
  {
    id: "d-imman",
    name: "D. Imman",
    tag: "Viswasam • Kumki • Kadaikutty Singam",
    category: "tamil",
    query: "D Imman songs",
    image: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "4.9M listeners",
  },
  {
    id: "hiphop-tamizha",
    name: "Hiphop Tamizha",
    tag: "Aambala • Thani Oruvan • Meesaya Murukku",
    category: "tamil",
    query: "Hiphop Tamizha songs",
    image: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "5.6M listeners",
  },

  // ================= 🎬 BOLLYWOOD / HINDI =================
  {
    id: "arijit-singh",
    name: "Arijit Singh",
    tag: "Kesariya • Tum Hi Ho • Channa Mereya",
    category: "hindi",
    query: "Arijit Singh songs",
    image: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "42.1M listeners",
  },
  {
    id: "shreya-ghoshal",
    name: "Shreya Ghoshal",
    tag: "Melody Queen • Deewani Mastani",
    category: "hindi",
    query: "Shreya Ghoshal songs",
    image: "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "28.3M listeners",
  },
  {
    id: "atif-aslam",
    name: "Atif Aslam",
    tag: "Jeene Laga Hoon • Tere Sang Yaara",
    category: "hindi",
    query: "Atif Aslam romantic songs",
    image: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "21.4M listeners",
  },
  {
    id: "pritam",
    name: "Pritam",
    tag: "YJHD • Brahmastra • Ae Dil Hai Mushkil",
    category: "hindi",
    query: "Pritam Bollywood songs",
    image: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "32.0M listeners",
  },
  {
    id: "badshah",
    name: "Badshah",
    tag: "Genda Phool • Jugnu • Kala Chashma",
    category: "hindi",
    query: "Badshah songs",
    image: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "19.2M listeners",
  },
  {
    id: "neha-kakkar",
    name: "Neha Kakkar",
    tag: "Dilbar • O Saki Saki • Mile Ho Tum",
    category: "hindi",
    query: "Neha Kakkar songs",
    image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "23.5M listeners",
  },
  {
    id: "jubin-nautiyal",
    name: "Jubin Nautiyal",
    tag: "Raataan Lambiyan • Lut Gaye • Humnava",
    category: "hindi",
    query: "Jubin Nautiyal songs",
    image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "17.8M listeners",
  },
  {
    id: "vishal-shekhar",
    name: "Vishal-Shekhar",
    tag: "Pathaan • War • Om Shanti Om",
    category: "hindi",
    query: "Vishal-Shekhar songs",
    image: "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "18.1M listeners",
  },

  // ================= 🔥 PUNJABI =================
  {
    id: "diljit-dosanjh",
    name: "Diljit Dosanjh",
    tag: "GOAT • Lover • Born to Shine • Lemonade",
    category: "punjabi",
    query: "Diljit Dosanjh songs",
    image: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "20.4M listeners",
  },
  {
    id: "karan-aujla",
    name: "Karan Aujla",
    tag: "Tauba Tauba • Softly • Winning Speech",
    category: "punjabi",
    query: "Karan Aujla songs",
    image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "17.9M listeners",
  },
  {
    id: "ap-dhillon",
    name: "AP Dhillon",
    tag: "Brown Munde • Excuses • With You",
    category: "punjabi",
    query: "AP Dhillon songs",
    image: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "12.6M listeners",
  },
  {
    id: "shubh",
    name: "Shubh",
    tag: "Cheques • Baller • No Love • Elevated",
    category: "punjabi",
    query: "Shubh songs",
    image: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "14.1M listeners",
  },
  {
    id: "sidhu-moose-wala",
    name: "Sidhu Moose Wala",
    tag: "295 • The Last Ride • So High • Legend",
    category: "punjabi",
    query: "Sidhu Moose Wala songs",
    image: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "16.5M listeners",
  },
  {
    id: "yo-yo-honey-singh",
    name: "Yo Yo Honey Singh",
    tag: "Brown Rang • Blue Eyes • Dope Shope",
    category: "punjabi",
    query: "Yo Yo Honey Singh songs",
    image: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "13.8M listeners",
  },

  // ================= 🌍 POP & GLOBAL =================
  {
    id: "the-weeknd",
    name: "The Weeknd",
    tag: "Blinding Lights • Starboy • After Hours",
    category: "global",
    query: "The Weeknd hits",
    image: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "114M listeners",
  },
  {
    id: "taylor-swift",
    name: "Taylor Swift",
    tag: "Cruel Summer • 1989 • Midnights • Anti-Hero",
    category: "global",
    query: "Taylor Swift hits",
    image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "108M listeners",
  },
  {
    id: "drake",
    name: "Drake",
    tag: "God's Plan • One Dance • Hotline Bling",
    category: "global",
    query: "Drake hits",
    image: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "82M listeners",
  },
  {
    id: "ed-sheeran",
    name: "Ed Sheeran",
    tag: "Shape of You • Perfect • Bad Habits",
    category: "global",
    query: "Ed Sheeran hits",
    image: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "78M listeners",
  },
  {
    id: "billie-eilish",
    name: "Billie Eilish",
    tag: "Birds of a Feather • Bad Guy • Ocean Eyes",
    category: "global",
    query: "Billie Eilish songs",
    image: "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "96M listeners",
  },
  {
    id: "bruno-mars",
    name: "Bruno Mars",
    tag: "Die With A Smile • Uptown Funk • 24K Magic",
    category: "global",
    query: "Bruno Mars songs",
    image: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "102M listeners",
  },
  {
    id: "coldplay",
    name: "Coldplay",
    tag: "Yellow • Viva La Vida • Hymn for the Weekend",
    category: "global",
    query: "Coldplay hits",
    image: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "86M listeners",
  },
  {
    id: "justin-bieber",
    name: "Justin Bieber",
    tag: "Peaches • Stay • Ghost • Baby",
    category: "global",
    query: "Justin Bieber hits",
    image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "74M listeners",
  },
  {
    id: "dua-lipa",
    name: "Dua Lipa",
    tag: "Levitating • Don't Start Now • Houdini",
    category: "global",
    query: "Dua Lipa songs",
    image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "68M listeners",
  },
  {
    id: "eminem",
    name: "Eminem",
    tag: "Lose Yourself • Without Me • The Real Slim Shady",
    category: "global",
    query: "Eminem hits",
    image: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "71M listeners",
  },
  {
    id: "post-malone",
    name: "Post Malone",
    tag: "Sunflower • Circles • I Had Some Help",
    category: "global",
    query: "Post Malone hits",
    image: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "79M listeners",
  },
  {
    id: "alan-walker",
    name: "Alan Walker",
    tag: "Faded • Alone • The Spectre • Darkside",
    category: "global",
    query: "Alan Walker songs",
    image: "https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "36M listeners",
  },

  // ================= 🌸 K-POP =================
  {
    id: "bts",
    name: "BTS",
    tag: "Dynamite • Butter • Boy With Luv",
    category: "kpop",
    query: "BTS songs",
    image: "https://images.unsplash.com/photo-1533174072545-7a4b6ad7a6c3?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "31M listeners",
  },
  {
    id: "blackpink",
    name: "BLACKPINK",
    tag: "How You Like That • Pink Venom • Kill This Love",
    category: "kpop",
    query: "BLACKPINK songs",
    image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "24M listeners",
  },
  {
    id: "newjeans",
    name: "NewJeans",
    tag: "Super Shy • OMG • Hype Boy • Ditto",
    category: "kpop",
    query: "NewJeans songs",
    image: "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "16M listeners",
  },

  // ================= 📻 LEGENDS =================
  {
    id: "kj-yesudas",
    name: "K.J. Yesudas",
    tag: "Gaanagandharvan • Evergreen 50+ Years Classics",
    category: "legends",
    query: "KJ Yesudas Malayalam evergreen hits",
    image: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "6.2M listeners",
  },
  {
    id: "ks-chithra",
    name: "K.S. Chithra",
    tag: "Vanambadi of Kerala • Padakali • Karmukil",
    category: "legends",
    query: "KS Chithra Malayalam hit songs",
    image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "7.1M listeners",
  },
  {
    id: "mg-sreekumar",
    name: "M.G. Sreekumar",
    tag: "Kilukkam • Spadikam • Devasuram",
    category: "legends",
    query: "MG Sreekumar hit songs",
    image: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "3.9M listeners",
  },
  {
    id: "vidyasagar",
    name: "Vidyasagar",
    tag: "Mele Vaanil • Chandranudikkunna Dikkil",
    category: "legends",
    query: "Vidyasagar Malayalam super hits",
    image: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "4.6M listeners",
  },
  {
    id: "raveendran-master",
    name: "Raveendran Master",
    tag: "Devaasuram • His Highness Abdullah • Bharatham",
    category: "legends",
    query: "Raveendran Master Malayalam songs",
    image: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "2.8M listeners",
  },
  {
    id: "johnson-master",
    name: "Johnson Master",
    tag: "Namukku Parkkan • Thoovanathumbikal • Kireedam",
    category: "legends",
    query: "Johnson Master Malayalam hits",
    image: "https://images.unsplash.com/photo-1465847899084-d164df4dedc6?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "2.5M listeners",
  },
  {
    id: "ilaiyaraaja",
    name: "Ilaiyaraaja",
    tag: "Isaignani • 1000+ Film Classics",
    category: "legends",
    query: "Ilaiyaraaja evergreen Tamil hits",
    image: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "8.7M listeners",
  },
  {
    id: "sonu-nigam",
    name: "Sonu Nigam",
    tag: "Kal Ho Naa Ho • Abhi Mujh Mein Kahin",
    category: "legends",
    query: "Sonu Nigam hit songs",
    image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "15.6M listeners",
  },
  {
    id: "kishore-kumar",
    name: "Kishore Kumar",
    tag: "Roop Tera Mastana • Mere Sapno Ki Rani",
    category: "legends",
    query: "Kishore Kumar evergreen hits",
    image: "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "14.2M listeners",
  },
  {
    id: "mohammed-rafi",
    name: "Mohammed Rafi",
    tag: "Gulabi Aankhen • Likhe Jo Khat Tujhe",
    category: "legends",
    query: "Mohammed Rafi evergreen hits",
    image: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80",
    monthlyListeners: "11.7M listeners",
  },
];

export const FEATURED_ALBUMS = [
  {
    id: "album-aavesham",
    title: "Aavesham",
    artist: "Sushin Shyam",
    year: "2024",
    tracksCount: 8,
    image: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=600&q=80",
    query: "Aavesham full album songs",
  },
  {
    id: "album-manjummel-boys",
    title: "Manjummel Boys",
    artist: "Sushin Shyam",
    year: "2024",
    tracksCount: 6,
    image: "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=600&q=80",
    query: "Manjummel Boys full album songs",
  },
  {
    id: "album-premalu",
    title: "Premalu",
    artist: "Vishnu Vijay",
    year: "2024",
    tracksCount: 6,
    image: "https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?auto=format&fit=crop&w=600&q=80",
    query: "Premalu full album songs",
  },
  {
    id: "album-leo",
    title: "Leo",
    artist: "Anirudh Ravichander",
    year: "2023",
    tracksCount: 7,
    image: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=600&q=80",
    query: "Leo songs Anirudh",
  },
  {
    id: "album-jailer",
    title: "Jailer",
    artist: "Anirudh Ravichander",
    year: "2023",
    tracksCount: 8,
    image: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=600&q=80",
    query: "Jailer songs Anirudh",
  },
  {
    id: "album-animal",
    title: "Animal",
    artist: "Pritam & Harshavardhan",
    year: "2023",
    tracksCount: 10,
    image: "https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=600&q=80",
    query: "Animal songs Pritam",
  },
  {
    id: "album-rockstar",
    title: "Rockstar",
    artist: "A.R. Rahman",
    year: "2011",
    tracksCount: 14,
    image: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=600&q=80",
    query: "Rockstar AR Rahman songs",
  },
  {
    id: "album-starboy",
    title: "Starboy",
    artist: "The Weeknd",
    year: "2016",
    tracksCount: 18,
    image: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80",
    query: "Starboy The Weeknd album",
  },
  {
    id: "album-1989",
    title: "1989 (Taylor's Version)",
    artist: "Taylor Swift",
    year: "2023",
    tracksCount: 21,
    image: "https://images.unsplash.com/photo-1520523839898-50712825e3a7?auto=format&fit=crop&w=600&q=80",
    query: "Taylor Swift 1989 album",
  },
];

export const FEATURED_GENRES = [
  {
    id: "malayalam-viral",
    name: "Malayalam Viral",
    query: "malayalam trending songs",
    icon: "🌴",
    gradient: "from-emerald-600 via-teal-600 to-cyan-700",
    description: "Aavesham, Premalu, Dabzee, Sushin Shyam hits",
  },
  {
    id: "tamil-hits",
    name: "Tamil Hits",
    query: "tamil trending viral songs",
    icon: "⚡",
    gradient: "from-amber-600 via-orange-600 to-red-700",
    description: "Anirudh, AR Rahman, Yuvan, Harris hits",
  },
  {
    id: "bollywood-melodies",
    name: "Bollywood Melodies",
    query: "hindi bollywood hit songs",
    icon: "🌙",
    gradient: "from-purple-600 via-fuchsia-600 to-pink-700",
    description: "Arijit Singh, Pritam, Shreya, romantic classics",
  },
  {
    id: "global-pop",
    name: "Global Pop",
    query: "top global pop hits billboard",
    icon: "🌍",
    gradient: "from-blue-600 via-indigo-600 to-violet-700",
    description: "Taylor Swift, The Weeknd, Dua Lipa, Bruno Mars",
  },
  {
    id: "lofi-chill",
    name: "Lo-Fi & Study",
    query: "lofi hip hop chill beats study relax",
    icon: "☕",
    gradient: "from-indigo-700 via-purple-700 to-rose-700",
    description: "Peaceful instrumental beats for focus and code",
  },
  {
    id: "gym-bass",
    name: "Gym & High Bass",
    query: "workout high bass edm workout mix",
    icon: "🏋️",
    gradient: "from-red-600 via-rose-600 to-orange-700",
    description: "Heavy bass, trap, and phonk for maximum workout",
  },
  {
    id: "indie-vibes",
    name: "Indie & Acoustic",
    query: "indie acoustic songs",
    icon: "🎸",
    gradient: "from-teal-600 via-emerald-600 to-lime-700",
    description: "Raw acoustic guitar, indie folk, and chill melodies",
  },
  {
    id: "90s-nostalgia",
    name: "90s Evergreen",
    query: "90s evergreen hits songs",
    icon: "📻",
    gradient: "from-orange-600 via-amber-600 to-yellow-600",
    description: "Golden 90s nostalgia across Malayalam, Tamil & Hindi",
  },
  {
    id: "k-pop-fever",
    name: "K-Pop Fever",
    query: "kpop viral songs bts blackpink",
    icon: "🌸",
    gradient: "from-pink-500 via-rose-500 to-fuchsia-600",
    description: "BTS, BLACKPINK, NewJeans, Stray Kids hype",
  },
  {
    id: "hiphop-rap",
    name: "Hip-Hop & Rap",
    query: "hip hop rap trending songs",
    icon: "🔥",
    gradient: "from-violet-800 via-purple-900 to-zinc-900",
    description: "Hard-hitting lyrical beats, rap & drill anthems",
  },
];

// Sub-nav Pills
const NAV_TABS = [
  { id: "home", label: "Home", icon: Home },
  { id: "songs", label: "Songs", icon: Music },
  { id: "playlists", label: "Playlists", icon: Library },
  { id: "artists", label: "Artists", icon: Mic2 },
  { id: "albums", label: "Albums", icon: Disc3 },
  { id: "genres", label: "Genres", icon: Tag },
  { id: "mixes", label: "1-3 Hr Mixes", icon: Radio },
  { id: "liked", label: "Liked", icon: Heart },
  { id: "recent", label: "Recently Played", icon: Clock },
];

// ================= YOUTUBE-STYLE 16:9 CARD COMPONENT (1:1 Parity) =================
interface YouTubeSongCardProps {
  track: MusicTrack;
  isThisPlaying: boolean;
  isLiked: boolean;
  onPlay: () => void;
  onToggleLike: (e: React.MouseEvent) => void;
  onAddToPlaylist: (e: React.MouseEvent) => void;
  onAddToQueue: (e: React.MouseEvent) => void;
  onHide?: (e: React.MouseEvent) => void;
  onShareToChat?: (e: React.MouseEvent) => void;
}

export function YouTubeSongCard({
  track,
  isThisPlaying,
  isLiked,
  onPlay,
  onToggleLike,
  onAddToPlaylist,
  onAddToQueue,
  onHide,
  onShareToChat,
}: YouTubeSongCardProps) {
  const { currentTheme, resolvedMode } = usePreferences();
  const isDark = resolvedMode === "dark";
  const accent = currentTheme?.accentColor || "#84cc16";
  const contrastText = getContrastTextColor(accent);

  const cleanTitle = cleanSongTitle(track.title);
  const cleanArtist = cleanArtistName(track.artist);
  const artistInitial = cleanArtist ? cleanArtist.charAt(0).toUpperCase() : "🎵";

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData("application/x-kaelixo-track", JSON.stringify(track));
    const shareUrl = track.url || `https://www.youtube.com/watch?v=${track.id}`;
    e.dataTransfer.setData("text/plain", `🎶 **${cleanTitle}** - ${cleanArtist}\n${shareUrl}`);
    e.dataTransfer.setData("text/uri-list", shareUrl);
    e.dataTransfer.effectAllowed = "copy";
    createCompactDragGhost(e, track);
  };

  const handleShareClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onShareToChat) {
      onShareToChat(e);
    } else {
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("kaelixo:open-share-song-modal", { detail: track })
        );
      }
    }
  };

  return (
    <div
      onClick={onPlay}
      draggable={true}
      onDragStart={handleDragStart}
      className={`group cursor-pointer select-none flex flex-col space-y-2.5 transition-all duration-200 ${
        isThisPlaying ? "scale-[1.01]" : ""
      }`}
      title={`${cleanTitle} — ${cleanArtist} (Drag to chat to share)`}
    >
      {/* 16:9 Thumbnail Container */}
      <div
        className="relative aspect-video w-full rounded-2xl overflow-hidden bg-neutral-100 dark:bg-neutral-900 shadow-xs border border-neutral-200/80 dark:border-neutral-800 transition-all duration-300"
        style={isThisPlaying ? { borderColor: `${accent}99`, boxShadow: `0 0 0 2px ${accent}40` } : undefined}
      >
        <img
          src={track.thumbnail}
          alt={track.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).src =
              "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80";
          }}
        />

        {/* Hover Overlay matching Card 3 (Ole Melody) in Screenshot */}
        <div
          className={`absolute inset-0 bg-black/60 backdrop-blur-[1.5px] transition-opacity duration-200 flex flex-col justify-between p-2.5 z-10 ${
            isThisPlaying ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          {/* Top Bar: Drag Hint on Left + Quick Actions on Right */}
          <div className="flex items-center justify-between w-full">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/75 backdrop-blur-md text-white/95 shadow-md border border-white/20 flex items-center space-x-1">
              <span>⋮⋮ Drag to chat</span>
            </span>

            <div className="flex items-center space-x-1.5">
              <button
                type="button"
                onClick={handleShareClick}
                className="w-6 h-6 rounded-full bg-black/70 hover:bg-sky-600 text-white flex items-center justify-center transition shadow-md cursor-pointer"
                title="Share to chat"
              >
                <Share2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleLike(e);
                }}
                className={`w-6 h-6 rounded-full flex items-center justify-center transition shadow-md cursor-pointer ${
                  isLiked ? "bg-rose-600 text-white" : "bg-black/70 hover:bg-rose-600 text-white"
                }`}
                title={isLiked ? "Unlike" : "Like Song"}
              >
                <Heart className={`w-3 h-3 ${isLiked ? "fill-white text-white" : ""}`} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToPlaylist(e);
                }}
                className="w-6 h-6 rounded-full bg-black/70 hover:bg-emerald-600 text-white flex items-center justify-center transition shadow-md cursor-pointer"
                title="Add to Playlist"
              >
                <FolderPlus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToQueue(e);
                }}
                className="w-6 h-6 rounded-full bg-black/70 hover:bg-amber-600 text-white flex items-center justify-center transition shadow-md cursor-pointer"
                title="Add to Queue"
              >
                <ListPlus className="w-3 h-3" />
              </button>
              {onHide && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onHide(e);
                  }}
                  className="w-6 h-6 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center transition shadow-md cursor-pointer"
                  title="Hide from recommendations"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Center: Play Circle or Playing Soundwave */}
          <div className="flex items-center justify-center">
            {isThisPlaying ? (
              <div
                className="flex items-center space-x-1 bg-black/85 backdrop-blur-md px-3.5 py-1.5 rounded-full border shadow-2xl"
                style={{ borderColor: `${accent}80` }}
              >
                <span className="w-1.5 h-3.5 rounded-full animate-bounce" style={{ backgroundColor: accent }} />
                <span className="w-1.5 h-5.5 rounded-full animate-[bounce_1s_infinite_200ms]" style={{ backgroundColor: accent }} />
                <span className="w-1.5 h-2.5 rounded-full animate-[bounce_1s_infinite_400ms]" style={{ backgroundColor: accent }} />
                <span className="w-1.5 h-4.5 rounded-full animate-[bounce_1s_infinite_100ms]" style={{ backgroundColor: accent }} />
                <span className="text-[11px] font-bold ml-1.5" style={{ color: accent }}>Playing</span>
              </div>
            ) : (
              <div className="w-11 h-11 rounded-full bg-white/20 hover:bg-white/35 backdrop-blur-md border border-white/30 flex items-center justify-center text-white shadow-2xl transition-transform hover:scale-110 cursor-pointer">
                <Play className="w-5 h-5 fill-white ml-0.5" />
              </div>
            )}
          </div>

          {/* Bottom spacer for layout balance */}
          <div className="h-2" />
        </div>

        {/* YouTube Duration Badge on Bottom Right */}
        <div className="absolute bottom-2.5 right-2.5 bg-black/80 backdrop-blur-xs text-white text-[11px] font-mono font-bold px-2 py-0.5 rounded-md shadow-md border border-white/10 z-20 pointer-events-none">
          <span>{track.durationFormatted || "3:30"}</span>
        </div>
      </div>

      {/* Row 2: Avatar + Title & Artist Info matching Screenshot */}
      <div className="flex items-center space-x-2.5 px-0.5 min-w-0">
        {/* Artist Avatar Circle (e.g. S, D, V, T) */}
        <div
          className="w-8 h-8 rounded-full bg-[#8e95a5] dark:bg-neutral-600 text-white font-bold text-xs flex items-center justify-center flex-shrink-0 shadow-2xs"
          style={isThisPlaying ? { backgroundColor: accent, color: contrastText } : undefined}
        >
          {isThisPlaying ? (
            <Disc3 className="w-4 h-4 animate-spin duration-3000" />
          ) : (
            <span>{artistInitial}</span>
          )}
        </div>

        {/* Stacked Title & Artist */}
        <div className="min-w-0 flex-1">
          <h4
            className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-neutral-100 truncate leading-tight group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors"
            style={isThisPlaying ? { color: accent } : undefined}
            title={track.title}
          >
            {cleanTitle}
          </h4>
          <div className="flex items-center space-x-1 text-[11px] sm:text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            <span className="truncate">{cleanArtist}</span>
            <span
              className="w-3.5 h-3.5 rounded-full bg-neutral-200 dark:bg-neutral-700/80 text-neutral-500 dark:text-neutral-400 text-[8px] flex items-center justify-center flex-shrink-0 font-bold"
              title="Verified Artist"
            >
              ✓
            </span>
          </div>
        </div>
      </div>

      {/* Row 3: Bottom Action Bar (Live Jam Pill + 3 Icon Buttons) matching Screenshot */}
      <div className="flex items-center justify-between pt-0.5 px-0.5">
        {/* Left: ((•)) Live Jam button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#5c5f8a] hover:bg-[#4d5077] dark:bg-[#6366f1] dark:hover:bg-[#4f46e5] text-white font-bold text-xs shadow-xs transition active:scale-95 cursor-pointer flex-shrink-0"
          title="Play Live in Jam"
        >
          <Radio className="w-3.5 h-3.5" />
          <span>Live Jam</span>
        </button>

        {/* Right: 3 Icon Actions: Share, Queue, Like */}
        <div className="flex items-center space-x-1.5 flex-shrink-0">
          {/* Share */}
          <button
            type="button"
            onClick={handleShareClick}
            className="w-7 h-7 rounded-xl border border-neutral-200 dark:border-neutral-700/80 bg-white dark:bg-neutral-800/80 text-neutral-500 dark:text-neutral-400 hover:text-sky-500 dark:hover:text-sky-400 hover:border-sky-300 dark:hover:border-sky-700/60 flex items-center justify-center shadow-2xs transition active:scale-95 cursor-pointer"
            title="Share song to chat or colleague"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>

          {/* Queue */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddToQueue(e);
            }}
            className="w-7 h-7 rounded-xl border border-neutral-200 dark:border-neutral-700/80 bg-white dark:bg-neutral-800/80 text-neutral-500 dark:text-neutral-400 hover:text-emerald-500 dark:hover:text-emerald-400 hover:border-emerald-300 dark:hover:border-emerald-700/60 flex items-center justify-center shadow-2xs transition active:scale-95 cursor-pointer"
            title="Add to Queue"
          >
            <ListPlus className="w-3.5 h-3.5" />
          </button>

          {/* Like */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleLike(e);
            }}
            className={`w-7 h-7 rounded-xl border shadow-2xs flex items-center justify-center transition active:scale-95 cursor-pointer ${
              isLiked
                ? "border-rose-300 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400"
                : "border-neutral-200 dark:border-neutral-700/80 bg-white dark:bg-neutral-800/80 text-neutral-500 dark:text-neutral-400 hover:text-rose-500 hover:border-rose-300 dark:hover:border-rose-700"
            }`}
            title={isLiked ? "Unlike" : "Like Song"}
          >
            <Heart className={`w-3.5 h-3.5 ${isLiked ? "fill-rose-500 text-rose-500" : ""}`} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function MusicChannelView({
  currentUser,
  messages,
  onSendMessage,
  channels = [],
  members = [],
  onSelectChannel,
  onSelectDirectMessage,
  onSendMessageToTarget,
}: MusicChannelViewProps) {
  const { currentTheme, resolvedMode } = usePreferences();
  const isDark = resolvedMode === "dark";
  const themeAccent = currentTheme?.accentColor || "#84cc16";
  const themeTextColor = getContrastTextColor(themeAccent);

  // Forward / Share Song Modal State (WhatsApp / Slack Parity)
  const [shareModalTrack, setShareModalTrack] = useState<MusicTrack | null>(null);

  useEffect(() => {
    const handleOpenShare = (e: CustomEvent<MusicTrack>) => {
      if (e.detail) {
        setShareModalTrack(e.detail);
      }
    };
    window.addEventListener("kaelixo:open-share-song-modal", handleOpenShare as EventListener);
    return () => {
      window.removeEventListener("kaelixo:open-share-song-modal", handleOpenShare as EventListener);
    };
  }, []);

  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    playTrack,
    togglePlay,
    seekTo,
    toggleMute,
    playNext,
    playPrevious,
    addToQueue,
    setPlaylist,
    hiddenTrackIds,
    hideTrack,
    unlockMobileAudio,
    hasJoinedJam,
    joinJam,
    leaveJam,
    queue,
  } = useMusic();

  // Navigation & View Mode
  const [activeTab, setActiveTab] = useState<string>("home");
  const [viewMode, setViewMode] = useState<"jam" | "reels">("jam");
  const [reelsInitialIndex, setReelsInitialIndex] = useState(0);
  const [reelsCategory, setReelsCategory] = useState<string>("reels");

  // Dynamic Content & Playlists
  const [trendingTracks, setTrendingTracks] = useState<MusicTrack[]>(INITIAL_TRENDING_TRACKS);
  const [playlists, setPlaylists] = useState<Playlist[]>(INITIAL_PLAYLISTS);
  const [activeCategory, setActiveCategory] = useState<string>("for-you");
  const [userTaste, setUserTaste] = useState<UserMusicTaste>(() =>
    loadUserTaste(currentUser?.id || "guest")
  );
  const [catalogTracks, setCatalogTracks] = useState<MusicTrack[]>(INITIAL_TRENDING_TRACKS);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(true);

  // Categories & Filters
  const [customCategories, setCustomCategories] = useState<MusicCategory[]>([]);
  const [isAddingCategory, setIsAddingCategory] = useState<boolean>(false);
  const [newCategoryName, setNewCategoryName] = useState<string>("");
  const [selectedGroup, setSelectedGroup] = useState<string>("all");

  // Playlist Tracks Map: Stores tracks per playlist ID
  const [playlistTracksMap, setPlaylistTracksMap] = useState<Record<string, MusicTrack[]>>(DEFAULT_PLAYLIST_TRACKS);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);

  // Modal 1: Add a song to a playlist
  const [songToAddToPlaylist, setSongToAddToPlaylist] = useState<MusicTrack | null>(null);

  // Modal 2: Create new playlist
  const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState<boolean>(false);
  const [newPlaylistName, setNewPlaylistName] = useState<string>("");
  const [newPlaylistDesc, setNewPlaylistDesc] = useState<string>("");
  const [newPlaylistIcon, setNewPlaylistIcon] = useState<string>("🎵");
  const [newPlaylistColor, setNewPlaylistColor] = useState<string>("from-purple-600 to-pink-600");

  // Modal: Edit existing playlist details & cover
  const [playlistToEdit, setPlaylistToEdit] = useState<Playlist | null>(null);

  // Modal 3: Import from YouTube
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [importUrl, setImportUrl] = useState<string>("");
  const [isImporting, setIsImporting] = useState<boolean>(false);

  // Likes & History
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [likedTracks, setLikedTracks] = useState<MusicTrack[]>([]);
  const [recentTracks, setRecentTracks] = useState<MusicTrack[]>([]);

  // Search
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<MusicTrack[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [activeSearchTitle, setActiveSearchTitle] = useState<string | null>(null);
  const [lyricsLines, setLyricsLines] = useState<{ time: number; text: string }[]>([]);
  const [plainLyrics, setPlainLyrics] = useState<string>("");
  const [isLyricsLoading, setIsLyricsLoading] = useState<boolean>(false);
  const [isFullLyricsOpen, setIsFullLyricsOpen] = useState<boolean>(false);
  const [lyricsOffset, setLyricsOffset] = useState<number>(0);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Artist View State (Search & Filters)
  const [artistSearchQuery, setArtistSearchQuery] = useState<string>("");
  const [artistCategoryFilter, setArtistCategoryFilter] = useState<string>("all");

  // Long Mixes View State (Search & Filters)
  const [mixSearchQuery, setMixSearchQuery] = useState<string>("");
  const [mixCategoryFilter, setMixCategoryFilter] = useState<string>("all");

  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const observerTargetRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef<boolean>(false);
  const hasHydratedCloudLibraryRef = useRef<boolean>(false);

  // Load custom playlists, playlist tracks map, and liked songs from localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const savedPlaylists = localStorage.getItem("kaelixo_custom_playlists");
        if (savedPlaylists) {
          const parsed = JSON.parse(savedPlaylists);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setPlaylists([...INITIAL_PLAYLISTS, ...parsed]);
          }
        }

        const savedTracksMap = localStorage.getItem("kaelixo_playlist_tracks_map");
        if (savedTracksMap) {
          const parsedMap = JSON.parse(savedTracksMap);
          setPlaylistTracksMap((prev) => ({ ...prev, ...parsedMap }));
        }

        const savedLikes = localStorage.getItem("kaelixo_liked_songs");
        if (savedLikes) {
          const parsedLikes = JSON.parse(savedLikes);
          if (Array.isArray(parsedLikes)) {
            setLikedTracks(parsedLikes);
            const map: Record<string, boolean> = {};
            parsedLikes.forEach((t) => {
              if (t?.id) map[t.id] = true;
            });
            setLikedMap(map);
          }
        }

        const savedRecent = localStorage.getItem("kaelixo_recently_played_tracks");
        if (savedRecent) {
          setRecentTracks(JSON.parse(savedRecent));
        }

        const savedCustomCats = localStorage.getItem("kaelixo_custom_music_tags");
        if (savedCustomCats) {
          setCustomCategories(JSON.parse(savedCustomCats));
        }
      } catch (err) {
        console.warn("Error reading localStorage:", err);
      }
    }
  }, []);

  // Two-way Supabase Sync: load & merge user's cloud playlists/likes on login, and save changes
  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid || typeof window === "undefined") return;
    let cancelled = false;

    const loadCloudLibrary = async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from("user_music_library")
          .select("*")
          .eq("user_id", uid)
          .maybeSingle();

        if (cancelled) return;
        if (data) {
          const remotePlaylists: Playlist[] = Array.isArray(data.playlists) ? data.playlists : [];
          const remoteMap: Record<string, MusicTrack[]> =
            data.playlist_tracks_map && typeof data.playlist_tracks_map === "object"
              ? data.playlist_tracks_map
              : {};
          const remoteLikes: MusicTrack[] = Array.isArray(data.liked_tracks) ? data.liked_tracks : [];
          const remoteRecent: MusicTrack[] = Array.isArray(data.recent_tracks) ? data.recent_tracks : [];

          if (remotePlaylists.length > 0) {
            setPlaylists((prev) => {
              const seen = new Set(prev.map((p) => p.id));
              const merged = [...prev];
              for (const rp of remotePlaylists) {
                if (rp?.id && !seen.has(rp.id)) {
                  seen.add(rp.id);
                  merged.push(rp);
                }
              }
              return merged;
            });
          }

          if (Object.keys(remoteMap).length > 0) {
            setPlaylistTracksMap((prev) => {
              const next = { ...prev };
              for (const [plId, tracks] of Object.entries(remoteMap)) {
                if (!Array.isArray(tracks)) continue;
                const existing = next[plId] || [];
                const seen = new Set(existing.map((t) => t.id));
                next[plId] = [...existing, ...tracks.filter((t) => t?.id && !seen.has(t.id))];
              }
              return next;
            });
          }

          if (remoteLikes.length > 0) {
            setLikedTracks((prev) => {
              const seen = new Set(prev.map((t) => t.id));
              const merged = [...prev, ...remoteLikes.filter((t) => t?.id && !seen.has(t.id))];
              const map: Record<string, boolean> = {};
              merged.forEach((t) => {
                if (t?.id) map[t.id] = true;
              });
              setLikedMap(map);
              return merged;
            });
          }

          if (remoteRecent.length > 0) {
            setRecentTracks((prev) => {
              const seen = new Set(prev.map((t) => t.id));
              return [...prev, ...remoteRecent.filter((t) => t?.id && !seen.has(t.id))].slice(0, 30);
            });
          }
        }
      } catch (err) {
        console.warn("Cloud music library load skipped:", err);
      } finally {
        if (!cancelled) {
          hasHydratedCloudLibraryRef.current = true;
        }
      }
    };

    loadCloudLibrary();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id]);

  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid || !hasHydratedCloudLibraryRef.current) return;
    const timer = setTimeout(async () => {
      try {
        const supabase = createClient();
        const customOnly = playlists.filter((p) => !INITIAL_PLAYLISTS.some((b) => b.id === p.id));
        await supabase.from("user_music_library").upsert({
          user_id: uid,
          playlists: customOnly,
          playlist_tracks_map: playlistTracksMap,
          liked_tracks: likedTracks,
          recent_tracks: recentTracks.slice(0, 30),
          updated_at: new Date().toISOString(),
        });
      } catch {}
    }, 700);
    return () => clearTimeout(timer);
  }, [currentUser?.id, playlists, playlistTracksMap, likedTracks, recentTracks]);

  // Sync Recently Played when currentTrack changes
  useEffect(() => {
    if (currentTrack) {
      setRecentTracks((prev) => {
        const filtered = prev.filter((t) => t.id !== currentTrack.id);
        const updated = [currentTrack, ...filtered].slice(0, 30);
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem("kaelixo_recently_played_tracks", JSON.stringify(updated));
          } catch {}
        }
        return updated;
      });
    }
  }, [currentTrack]);

  // Combined Categories
  const allCategories = [...customCategories, ...PRESET_CATEGORIES];
  const filteredCategories =
    selectedGroup === "all"
      ? allCategories
      : allCategories.filter(
          (c) => c.group === selectedGroup || (selectedGroup === "custom" && c.group === "custom")
        );

  // Sync taste profile when user switches account
  useEffect(() => {
    setUserTaste(loadUserTaste(currentUser?.id || "guest"));
    if (activeCategory === "for-you") {
      setPage(1);
      setHasMore(true);
    }
  }, [currentUser?.id]);

  // Fetch Tracks from YouTube API for active category (with personalized For You taste)
  const fetchCategoryTracks = useCallback(
    async (cat: string, pageNum: number, append: boolean = false) => {
      if (loadingMoreRef.current && append) return;
      loadingMoreRef.current = true;
      setIsLoading(true);
      try {
        const tasteInfo = getTopTasteForUser(loadUserTaste(currentUser?.id || "guest"));
        let apiUrl = `/api/music/search?category=${encodeURIComponent(cat)}&page=${pageNum}&seed=${Date.now()}`;
        if (cat === "for-you") {
          apiUrl = `/api/music/search?category=${encodeURIComponent(tasteInfo.category)}&page=${pageNum}&seed=${Date.now()}`;
        }

        const res = await fetch(apiUrl);
        const data = await res.json();
        if (data.tracks && data.tracks.length > 0) {
          const isMixCat = cat === "long-mixes" || cat === "mixes";
          const validated = data.tracks.filter((t: MusicTrack) =>
            isMusicSongTrack(t.title, t.artist, t.duration || 0, isMixCat)
          );
          if (append) {
            setCatalogTracks((prev) => {
              const seen = new Set(prev.map((t) => t.id));
              const fresh = validated.filter((t: MusicTrack) => !seen.has(t.id));
              return [...prev, ...fresh];
            });
          } else {
            setCatalogTracks(validated);
            if (cat === "trending" || cat === "for-you") {
              setTrendingTracks(validated.slice(0, 5));
            }
          }
          setHasMore(data.hasMore !== false);
        }
      } catch (err) {
        console.warn("Failed to fetch tracks:", err);
      } finally {
        setIsLoading(false);
        loadingMoreRef.current = false;
      }
    },
    [currentUser?.id]
  );

  // Reset and load when category changes
  useEffect(() => {
    setPage(1);
    setHasMore(true);
    fetchCategoryTracks(activeCategory, 1, false);
  }, [activeCategory, fetchCategoryTracks]);

  // Automatic Infinite Scroll on Sentinel Intersection (Endless stream of songs!)
  useEffect(() => {
    const target = observerTargetRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isLoading && hasMore) {
          setPage((prevPage) => {
            const nextPage = prevPage + 1;
            fetchCategoryTracks(activeCategory, nextPage, true);
            return nextPage;
          });
        }
      },
      { threshold: 0.1, rootMargin: "350px" }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [activeCategory, isLoading, hasMore, fetchCategoryTracks]);

  // Search handler with instant local fallback + AbortController
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    // Immediate local catalog match so user sees results right away
    const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    const localPool = [...catalogTracks, ...INITIAL_TRENDING_TRACKS];
    const localMatches: MusicTrack[] = [];
    const seenLocal = new Set<string>();
    for (const t of localPool) {
      if (seenLocal.has(t.id)) continue;
      const hay = `${t.title} ${t.artist}`.toLowerCase();
      if (tokens.some((tok) => hay.includes(tok))) {
        seenLocal.add(t.id);
        localMatches.push(t);
      }
    }
    if (localMatches.length > 0) {
      setSearchResults(localMatches.slice(0, 12));
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setUserTaste(recordTasteSignal(currentUser?.id || "guest", { query: trimmed, weight: 2 }));
      setIsSearching(true);
      fetch(`/api/music/search?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      })
        .then((res) => res.json())
        .then((data) => {
          if (data.tracks && Array.isArray(data.tracks)) {
            const filtered = data.tracks.filter((t: MusicTrack) =>
              isMusicSongTrack(t.title, t.artist, t.duration || 0)
            );
            setSearchResults(filtered.length > 0 ? filtered : localMatches.slice(0, 12));
          }
        })
        .catch((err) => {
          if (err?.name !== "AbortError") {
            console.warn("Search error:", err);
          }
        })
        .finally(() => setIsSearching(false));
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const handleSearchSubmit = async (overrideQuery?: string) => {
    const q = (overrideQuery !== undefined ? overrideQuery : searchQuery).trim();
    if (!q) return;

    setUserTaste(recordTasteSignal(currentUser?.id || "guest", { query: q, weight: 2 }));
    setIsSearching(true);
    setSearchResults([]);
    setActiveSearchTitle(q);
    setHasMore(false);

    try {
      const res = await fetch(`/api/music/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      const apiTracks: MusicTrack[] = Array.isArray(data?.tracks)
        ? data.tracks.filter((t: MusicTrack) => isMusicSongTrack(t.title, t.artist, t.duration || 0))
        : [];

      const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
      const localMatches = [...catalogTracks, ...INITIAL_TRENDING_TRACKS].filter((t) => {
        const hay = `${t.title} ${t.artist}`.toLowerCase();
        return tokens.some((tok) => hay.includes(tok));
      });

      const seen = new Set(apiTracks.map((t) => t.id));
      const merged = [...apiTracks];
      for (const lm of localMatches) {
        if (!seen.has(lm.id)) {
          seen.add(lm.id);
          merged.push(lm);
        }
      }

      const deduped = deduplicateTracksByTitle(merged);
      setCatalogTracks(deduped);
      if (deduped.length > 0) {
        showToast(`Found ${deduped.length} songs for "${q}"`);
      } else {
        showToast(`No songs found for "${q}"`);
      }
    } catch (err) {
      console.warn("Full search error:", err);
      showToast("Search failed. Please try again.");
    } finally {
      setIsSearching(false);
    }
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setSearchResults([]);
    setActiveSearchTitle(null);
    setPage(1);
    setHasMore(true);
    fetchCategoryTracks(activeCategory, 1, false);
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Listen to Autoplay and Up Next notifications
  useEffect(() => {
    const handleMusicToast = (e: any) => {
      if (e.detail) {
        showToast(e.detail);
      }
    };
    window.addEventListener("kaelixo:music-toast", handleMusicToast);
    return () => window.removeEventListener("kaelixo:music-toast", handleMusicToast);
  }, []);

  // Play Track Handler
  const handlePlaySong = (track: MusicTrack, playlistPool?: MusicTrack[]) => {
    unlockMobileAudio();
    setUserTaste(recordTasteSignal(currentUser?.id || "guest", { track, weight: 3 }));
    if (currentTrack?.id === track.id) {
      togglePlay();
    } else {
      const pool = playlistPool || catalogTracks;
      playTrack(track, 0, pool);
      showToast(`Now Playing "${cleanSongTitle(track.title)}"`);
    }
  };

  // Like Song Toggle
  const toggleLike = (track: MusicTrack) => {
    const isLiked = !likedMap[track.id];
    const newMap = { ...likedMap, [track.id]: isLiked };
    setLikedMap(newMap);

    let newLikedTracks: MusicTrack[];
    if (isLiked) {
      setUserTaste(recordTasteSignal(currentUser?.id || "guest", { track, weight: 5 }));
      newLikedTracks = [track, ...likedTracks.filter((t) => t.id !== track.id)];
      showToast(`❤️ Saved to Liked Songs`);
    } else {
      newLikedTracks = likedTracks.filter((t) => t.id !== track.id);
      showToast(`Removed from Liked Songs`);
    }
    setLikedTracks(newLikedTracks);

    setPlaylists((prev) =>
      prev.map((p) => (p.id === "liked" ? { ...p, songCount: newLikedTracks.length } : p))
    );

    setPlaylistTracksMap((prev) => ({
      ...prev,
      liked: newLikedTracks,
    }));

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("kaelixo_liked_songs", JSON.stringify(newLikedTracks));
      } catch {}
    }
  };

  // ================= PLAYLIST ADD / REMOVE LOGIC =================
  const handleToggleSongInPlaylist = (playlistId: string, track: MusicTrack) => {
    if (playlistId === "liked") {
      toggleLike(track);
      return;
    }

    setPlaylistTracksMap((prev) => {
      const currentList = prev[playlistId] || [];
      const exists = currentList.some((t) => t.id === track.id);
      let updated: MusicTrack[];

      if (exists) {
        updated = currentList.filter((t) => t.id !== track.id);
        showToast(`Removed from playlist`);
      } else {
        updated = [track, ...currentList];
        const targetPl = playlists.find((p) => p.id === playlistId);
        showToast(`✨ Added "${cleanSongTitle(track.title)}" to "${targetPl?.name || "playlist"}"!`);
      }

      setPlaylists((pls) =>
        pls.map((p) => (p.id === playlistId ? { ...p, songCount: updated.length } : p))
      );

      const nextMap = { ...prev, [playlistId]: updated };
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("kaelixo_playlist_tracks_map", JSON.stringify(nextMap));
        } catch {}
      }
      return nextMap;
    });
  };

  // Remove song specifically from playlist view
  const handleRemoveFromPlaylist = (playlistId: string, trackId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (playlistId === "liked") {
      const target = likedTracks.find((t) => t.id === trackId);
      if (target) toggleLike(target);
      return;
    }

    setPlaylistTracksMap((prev) => {
      const currentList = prev[playlistId] || [];
      const updated = currentList.filter((t) => t.id !== trackId);
      setPlaylists((pls) =>
        pls.map((p) => (p.id === playlistId ? { ...p, songCount: updated.length } : p))
      );
      const nextMap = { ...prev, [playlistId]: updated };
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("kaelixo_playlist_tracks_map", JSON.stringify(nextMap));
        } catch {}
      }
      showToast("Removed song from playlist");
      return nextMap;
    });
  };

  // Create Playlist Action
  const handleCreatePlaylist = () => {
    const name = newPlaylistName.trim();
    if (!name) return;
    const newId = `pl-${Date.now()}`;
    const initialList = songToAddToPlaylist ? [songToAddToPlaylist] : [];

    const newPl: Playlist = {
      id: newId,
      name,
      description: newPlaylistDesc.trim() || "Custom Team Playlist",
      songCount: initialList.length,
      icon: newPlaylistIcon,
      gradient: newPlaylistColor,
      isCustom: true,
    };

    const updatedPlaylists = [...playlists, newPl];
    setPlaylists(updatedPlaylists);

    if (initialList.length > 0) {
      setPlaylistTracksMap((prev) => {
        const nextMap = { ...prev, [newId]: initialList };
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem("kaelixo_playlist_tracks_map", JSON.stringify(nextMap));
          } catch {}
        }
        return nextMap;
      });
    }

    if (typeof window !== "undefined") {
      try {
        const customOnly = updatedPlaylists.filter((p) => p.isCustom);
        localStorage.setItem("kaelixo_custom_playlists", JSON.stringify(customOnly));
      } catch {}
    }

    setIsCreatePlaylistOpen(false);
    setNewPlaylistName("");
    setNewPlaylistDesc("");
    showToast(`✨ Created playlist "${name}"!`);

    if (songToAddToPlaylist) {
      setSongToAddToPlaylist(null);
    }
  };

  // Update Custom Playlist Details (Name, Image, Icon, Gradient, Description)
  const handleUpdatePlaylist = (updated: Playlist) => {
    setPlaylists((prev) => {
      const nextList = prev.map((p) => (p.id === updated.id ? updated : p));
      if (typeof window !== "undefined") {
        try {
          const customOnly = nextList.filter((p) => p.isCustom);
          localStorage.setItem("kaelixo_custom_playlists", JSON.stringify(customOnly));
        } catch {}
      }
      return nextList;
    });
    showToast(`✨ Updated playlist "${updated.name}"!`);
    setPlaylistToEdit(null);
  };

  // Delete Custom Playlist
  const handleDeletePlaylist = (playlistId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const target = playlists.find((p) => p.id === playlistId);
    if (!target?.isCustom) return;

    if (!confirm(`Are you sure you want to delete playlist "${target.name}"?`)) return;

    const updated = playlists.filter((p) => p.id !== playlistId);
    setPlaylists(updated);

    setPlaylistTracksMap((prev) => {
      const copy = { ...prev };
      delete copy[playlistId];
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("kaelixo_playlist_tracks_map", JSON.stringify(copy));
        } catch {}
      }
      return copy;
    });

    if (typeof window !== "undefined") {
      try {
        const customOnly = updated.filter((p) => p.isCustom);
        localStorage.setItem("kaelixo_custom_playlists", JSON.stringify(customOnly));
      } catch {}
    }

    if (selectedPlaylistId === playlistId) {
      setSelectedPlaylistId(null);
    }
    showToast(`Deleted playlist "${target.name}"`);
  };

  // Discover Action (picks surprise track & plays)
  const handleDiscover = () => {
    unlockMobileAudio();
    const pool = catalogTracks.length > 0 ? catalogTracks : trendingTracks;
    if (pool.length === 0) return;
    const randomTrack = pool[Math.floor(Math.random() * pool.length)];
    playTrack(randomTrack, 0, pool);
    showToast(`🔮 Discovered: "${cleanSongTitle(randomTrack.title)}"`);
  };

  // Shuffle Play Action
  const handleShufflePlay = (customPool?: MusicTrack[]) => {
    unlockMobileAudio();
    const pool = customPool && customPool.length > 0 ? [...customPool] : [...catalogTracks];
    if (pool.length === 0) return;
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    playTrack(pool[0], 0, pool);
    showToast(`🔀 Shuffled & playing ${pool.length} tracks!`);
  };

  // Clear Recently Played History
  const handleClearRecent = () => {
    setRecentTracks([]);
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("kaelixo_recently_played_tracks");
      } catch {}
    }
    showToast("Cleared recently played history");
  };

  // Play All tracks in a view
  const handlePlayAllInView = (tracks: MusicTrack[]) => {
    if (tracks.length === 0) return;
    unlockMobileAudio();
    handlePlaySong(tracks[0], tracks);
    showToast(`Playing all ${tracks.length} tracks!`);
  };

  // Shuffle All tracks in a view
  const handleShuffleAllInView = (tracks: MusicTrack[]) => {
    if (tracks.length === 0) return;
    unlockMobileAudio();
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    handlePlaySong(shuffled[0], shuffled);
    showToast(`Shuffled & playing ${shuffled.length} tracks!`);
  };

  // Play Artist Top Tracks
  const handlePlayArtist = async (artist: (typeof FEATURED_ARTISTS)[0]) => {
    unlockMobileAudio();
    showToast(`Loading hits by ${artist.name}...`);
    try {
      setIsSearching(true);
      const res = await fetch(`/api/music/search?q=${encodeURIComponent(artist.query)}`);
      const data = await res.json();
      if (data.tracks && data.tracks.length > 0) {
        handlePlaySong(data.tracks[0], data.tracks);
        setCatalogTracks(data.tracks);
        setActiveTab("songs");
        showToast(`Now playing top tracks by ${artist.name}`);
      } else {
        showToast(`Could not load tracks for ${artist.name}`);
      }
    } catch {
      showToast(`Error playing ${artist.name}`);
    } finally {
      setIsSearching(false);
    }
  };

  // Play Album Tracks
  const handlePlayAlbum = async (album: (typeof FEATURED_ALBUMS)[0]) => {
    unlockMobileAudio();
    showToast(`Loading album "${album.title}"...`);
    try {
      setIsSearching(true);
      const res = await fetch(`/api/music/search?q=${encodeURIComponent(album.query)}`);
      const data = await res.json();
      if (data.tracks && data.tracks.length > 0) {
        handlePlaySong(data.tracks[0], data.tracks);
        setCatalogTracks(data.tracks);
        setActiveTab("songs");
        showToast(`Playing album "${album.title}"`);
      } else {
        showToast(`Could not load album "${album.title}"`);
      }
    } catch {
      showToast(`Error loading album "${album.title}"`);
    } finally {
      setIsSearching(false);
    }
  };

  // Play Genre Radio
  const handlePlayGenre = async (genre: (typeof FEATURED_GENRES)[0]) => {
    unlockMobileAudio();
    showToast(`Starting ${genre.name} Radio...`);
    setActiveSearchTitle(null);

    const genreCategoryMap: Record<string, string> = {
      "malayalam-viral": "malayalam",
      "tamil-hits": "tamil",
      "bollywood-melodies": "hindi",
      "global-pop": "english",
      "lofi-chill": "lofi",
      "gym-bass": "gym",
      "90s-nostalgia": "nostalgia",
      "k-pop-fever": "korean",
    };

    const mappedCategory = genreCategoryMap[genre.id];
    setActiveTab("home");

    if (mappedCategory) {
      setActiveCategory(mappedCategory);
      setPage(1);
      setHasMore(true);
      try {
        const res = await fetch(
          `/api/music/search?category=${encodeURIComponent(mappedCategory)}&page=1&seed=${Date.now()}`
        );
        const data = await res.json();
        if (Array.isArray(data?.tracks) && data.tracks.length > 0) {
          const validated = data.tracks.filter((t: MusicTrack) =>
            isMusicSongTrack(t.title, t.artist, t.duration || 0, false)
          );
          if (validated.length > 0) {
            setCatalogTracks(validated);
            playTrack(validated[0], 0, validated);
          }
        }
      } catch {}
    } else {
      setIsLoading(true);
      setActiveSearchTitle(genre.name);
      setHasMore(false);
      try {
        const res = await fetch(`/api/music/search?q=${encodeURIComponent(genre.query)}`);
        const data = await res.json();
        if (Array.isArray(data?.tracks) && data.tracks.length > 0) {
          const validated = data.tracks.filter((t: MusicTrack) =>
            isMusicSongTrack(t.title, t.artist, t.duration || 0, false)
          );
          if (validated.length > 0) {
            setCatalogTracks(validated);
            playTrack(validated[0], 0, validated);
          }
        }
      } catch {} finally {
        setIsLoading(false);
      }
    }
  };

  // ================= DEDICATED TAB VIEW RENDERERS =================
  const renderSongsView = () => (
    <div className="px-4 sm:px-6 py-4 space-y-5 animate-in fade-in duration-200">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 backdrop-blur-md shadow-xs dark:shadow-md">
        <div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setActiveTab("home")}
              className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 -ml-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
              title="Back to Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: `${themeAccent}20`, color: themeAccent }}
            >
              <Music className="w-4 h-4" />
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white">All Songs Catalog</h2>
            <span
              className="text-xs font-bold px-2.5 py-0.5 rounded-full border"
              style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
            >
              {catalogTracks.length} tracks
            </span>
          </div>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
            Browse, search and stream from your team music library & YouTube recommendations
          </p>
        </div>

        {/* Action Buttons: Play All & Shuffle */}
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => handlePlayAllInView(catalogTracks)}
            style={{
              backgroundColor: themeAccent,
              color: themeTextColor,
              boxShadow: `0 4px 14px ${themeAccent}40`,
            }}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition cursor-pointer hover:brightness-110"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Play All</span>
          </button>
          <button
            type="button"
            onClick={() => handleShuffleAllInView(catalogTracks)}
            className="px-3.5 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-neutral-200 text-xs font-semibold border border-neutral-300 dark:border-neutral-700 flex items-center space-x-1.5 transition cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>Shuffle</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search any song, artist, film or paste YouTube link..."
            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-neutral-900/90 border border-neutral-300 dark:border-neutral-800 rounded-xl text-xs sm:text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-1 shadow-inner"
          />
        </div>
      </div>

      {/* Grid of Songs (YouTube 1:1 Parity) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
        {catalogTracks.map((t, idx) => {
          const isThisPlaying = currentTrack?.id === t.id && isPlaying;
          return (
            <YouTubeSongCard
              key={`${t.id}-${idx}`}
              track={t}
              isThisPlaying={isThisPlaying}
              isLiked={!!likedMap[t.id]}
              onPlay={() => handlePlaySong(t, catalogTracks)}
              onToggleLike={(e) => {
                e.stopPropagation();
                toggleLike(t);
              }}
              onAddToPlaylist={(e) => {
                e.stopPropagation();
                setSongToAddToPlaylist(t);
              }}
              onAddToQueue={(e) => {
                e.stopPropagation();
                addToQueue(t);
                showToast("Added to queue");
              }}
              onShareToChat={() => setShareModalTrack(t)}
            />
          );
        })}
      </div>

      {/* Endless Sentinel */}
      <div ref={observerTargetRef} className="pt-6 pb-12 flex items-center justify-center">
        {isLoading && (
          <div
            className="flex items-center space-x-2 text-xs font-semibold py-3 animate-pulse"
            style={{ color: themeAccent }}
          >
            <Loader2 className="w-4 h-4 animate-spin" style={{ color: themeAccent }} />
            <span>Loading more songs endlessly from YouTube...</span>
          </div>
        )}
      </div>
    </div>
  );

  const renderPlaylistsView = () => (
    <div className="px-4 sm:px-6 py-4 space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 backdrop-blur-md shadow-xs dark:shadow-md">
        <div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setActiveTab("home")}
              className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 -ml-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
              title="Back to Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: `${themeAccent}20`, color: themeAccent }}
            >
              <Library className="w-4 h-4" />
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white">Your Playlists & Mixes</h2>
            <span
              className="text-xs font-bold px-2.5 py-0.5 rounded-full border"
              style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
            >
              {playlists.length} playlists
            </span>
          </div>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
            Curated team vibes, study mixes, workout energy, and custom collections
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreatePlaylistOpen(true)}
          style={{
            backgroundColor: themeAccent,
            color: themeTextColor,
            boxShadow: `0 4px 14px ${themeAccent}40`,
          }}
          className="px-4 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition cursor-pointer self-start sm:self-auto hover:brightness-110"
        >
          <Plus className="w-4 h-4" />
          <span>Create Playlist</span>
        </button>
      </div>

      {/* Grid of Playlists */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
        {playlists.map((pl) => {
          const count = pl.id === "liked" ? likedTracks.length : (playlistTracksMap[pl.id]?.length ?? pl.songCount);
          return (
            <div
              key={pl.id}
              onClick={() => setSelectedPlaylistId(pl.id)}
              className="group p-3 rounded-2xl bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-800/80 transition duration-200 cursor-pointer flex flex-col justify-between shadow-xs dark:shadow-lg"
            >
              <div className="relative aspect-square rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-950 mb-3 shadow-md">
                {pl.thumbnail ? (
                  <img
                    src={pl.thumbnail}
                    alt={pl.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${
                      pl.gradient || "from-purple-600 to-pink-600"
                    } flex items-center justify-center text-4xl`}
                  >
                    {pl.icon || "🎵"}
                  </div>
                )}
                {/* Play hover button */}
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                  <div className="w-10 h-10 rounded-full bg-white text-neutral-950 flex items-center justify-center shadow-xl">
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </div>
                </div>

                {/* Edit hover button */}
                {pl.isCustom && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPlaylistToEdit(pl);
                    }}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/75 hover:bg-black text-white/90 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition shadow-md z-10 cursor-pointer"
                    title="Edit playlist"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div>
                <p className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white truncate transition">
                  {pl.name}
                </p>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
                  {pl.description || `${count} songs`}
                </p>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-800/60 text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold">
                  <span>{count} songs</span>
                  <span style={{ color: themeAccent }} className="font-bold group-hover:underline">Open →</span>
                </div>
              </div>
            </div>
          );
        })}

        {/* + Create New Playlist Card */}
        <div
          onClick={() => setIsCreatePlaylistOpen(true)}
          style={{
            borderColor: isDark ? `${themeAccent}60` : `${themeAccent}80`,
            backgroundColor: isDark ? `${themeAccent}08` : `${themeAccent}12`,
          }}
          className="p-4 rounded-2xl border-2 border-dashed transition cursor-pointer flex flex-col items-center justify-center text-center group min-h-[200px] hover:brightness-105"
        >
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center transition mb-3 shadow-md"
            style={{ backgroundColor: `${themeAccent}25`, color: themeAccent }}
          >
            <Plus className="w-6 h-6" />
          </div>
          <p className="text-xs sm:text-sm font-bold text-neutral-800 dark:text-neutral-300 group-hover:text-neutral-900 dark:group-hover:text-white">
            Create Playlist
          </p>
          <p className="text-[10px] text-neutral-500 mt-1 max-w-[120px]">
            Make custom team mix or mood collection
          </p>
        </div>
      </div>
    </div>
  );

  const renderArtistsView = () => {
    const ARTIST_CATEGORIES = [
      { id: "all", label: `All (${FEATURED_ARTISTS.length})` },
      { id: "malayalam", label: "🌴 Malayalam" },
      { id: "tamil", label: "⚡ Tamil" },
      { id: "hindi", label: "🎬 Bollywood" },
      { id: "punjabi", label: "🔥 Punjabi" },
      { id: "global", label: "🌍 Pop & Global" },
      { id: "kpop", label: "🌸 K-Pop" },
      { id: "legends", label: "📻 Legends" },
    ];

    const filteredArtists = FEATURED_ARTISTS.filter((artist) => {
      const matchesCategory =
        artistCategoryFilter === "all" || artist.category === artistCategoryFilter;
      if (!matchesCategory) return false;
      if (!artistSearchQuery.trim()) return true;
      const q = artistSearchQuery.toLowerCase().trim();
      return (
        artist.name.toLowerCase().includes(q) ||
        artist.tag.toLowerCase().includes(q) ||
        artist.query.toLowerCase().includes(q)
      );
    });

    return (
      <div className="px-4 sm:px-6 py-4 space-y-6 animate-in fade-in duration-200">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 backdrop-blur-md shadow-xs dark:shadow-md">
          <div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => setActiveTab("home")}
                className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 -ml-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
                title="Back to Home"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center"
                style={{ backgroundColor: `${themeAccent}20`, color: themeAccent }}
              >
                <Mic2 className="w-4 h-4" />
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white">Top Artists & Composers</h2>
              <span
                className="text-xs font-bold px-2.5 py-0.5 rounded-full border"
                style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
              >
                {filteredArtists.length} of {FEATURED_ARTISTS.length} Artists
              </span>
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
              Tap any artist to start streaming their top tracks or view full discography
            </p>
          </div>
        </div>

        {/* Search Bar for Artists */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
          <input
            type="text"
            value={artistSearchQuery}
            onChange={(e) => setArtistSearchQuery(e.target.value)}
            placeholder="Search artists by name, movie, language (e.g. Sushin, Rahman, Taylor, Yesudas)..."
            className="w-full pl-10 pr-10 py-2.5 text-xs sm:text-sm bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-hidden focus:ring-2 transition shadow-xs"
            style={{ "--tw-ring-color": themeAccent } as React.CSSProperties}
          />
          {artistSearchQuery && (
            <button
              type="button"
              onClick={() => setArtistSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 p-1"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center space-x-2 overflow-x-auto pb-1 scrollbar-none">
          {ARTIST_CATEGORIES.map((cat) => {
            const isSelected = artistCategoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setArtistCategoryFilter(cat.id)}
                style={
                  isSelected
                    ? {
                        backgroundColor: themeAccent,
                        color: themeTextColor,
                        borderColor: themeAccent,
                      }
                    : undefined
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex-shrink-0 cursor-pointer border ${
                  isSelected
                    ? "shadow-sm scale-102"
                    : "bg-white hover:bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-800"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Grid of Artists */}
        {filteredArtists.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
            {filteredArtists.map((artist) => (
              <div
                key={artist.id}
                onClick={() => handlePlayArtist(artist)}
                className="group p-3.5 rounded-2xl bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-800/80 transition duration-200 cursor-pointer flex flex-col items-center text-center shadow-xs dark:shadow-lg"
              >
                {/* Resilient Avatar with Gradient & Initials Fallback */}
                <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-gradient-to-br from-neutral-700 to-neutral-900 mb-3 shadow-xl ring-2 ring-transparent group-hover:ring-neutral-400 dark:group-hover:ring-neutral-700 transition flex items-center justify-center">
                  <span className="absolute text-lg font-black tracking-widest text-white/50 select-none">
                    {artist.name
                      .split(" ")
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()}
                  </span>
                  <img
                    src={artist.image}
                    alt={artist.name}
                    loading="lazy"
                    onError={(e) => {
                      (e.currentTarget as HTMLElement).style.opacity = "0";
                    }}
                    className="relative z-10 w-full h-full object-cover group-hover:scale-110 transition duration-500"
                  />
                  <div className="absolute inset-0 z-20 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center shadow-lg"
                      style={{ backgroundColor: themeAccent, color: themeTextColor }}
                    >
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </div>
                  </div>
                </div>

                <p className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white truncate max-w-full transition">
                  {artist.name}
                </p>
                <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-0.5 line-clamp-1">
                  {artist.tag}
                </p>
                <span
                  className="text-[9px] font-mono mt-1 font-semibold"
                  style={{ color: themeAccent }}
                >
                  {artist.monthlyListeners}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePlayArtist(artist);
                  }}
                  style={{
                    backgroundColor: `${themeAccent}15`,
                    color: themeAccent,
                    borderColor: `${themeAccent}30`,
                  }}
                  className="mt-3 w-full py-1.5 rounded-xl border text-[11px] font-bold transition flex items-center justify-center space-x-1 hover:brightness-110"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Play Hits</span>
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-16 text-center space-y-3 bg-white dark:bg-neutral-900/40 rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <Mic2 className="w-8 h-8 mx-auto text-neutral-400" />
            <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">
              No artists found matching &quot;{artistSearchQuery}&quot;
            </p>
            <button
              type="button"
              onClick={() => {
                setArtistSearchQuery("");
                setArtistCategoryFilter("all");
              }}
              style={{ color: themeAccent }}
              className="text-xs font-semibold hover:underline"
            >
              Reset Search & Filters
            </button>
          </div>
        )}
      </div>
    );
  };

  // Dedicated Long Mixes & Non-Stop Jukebox View (Segregated from regular songs)
  const renderLongMixesView = () => {
    const MIX_CATEGORY_PILLS = [
      { id: "all", label: "All Non-Stop Mixes" },
      { id: "malayalam", label: "🌴 Malayalam (2 Hr)", query: "malayalam hit songs 2 hours jukebox non stop" },
      { id: "tamil", label: "⚡ Tamil (2 Hr)", query: "tamil hit songs 2 hours non stop jukebox" },
      { id: "hindi", label: "🎬 Bollywood (2.5 Hr)", query: "bollywood romantic songs 2 hours jukebox" },
      { id: "lofi", label: "☕ Study Lo-Fi (2 Hr)", query: "lofi hip hop 2 hours chill beats study relax" },
      { id: "gym", label: "⚡ Gym High Bass (2 Hr)", query: "gym workout music 2 hours mix non stop" },
      { id: "punjabi", label: "🔥 Punjabi DJ Mix (2 Hr)", query: "punjabi hit songs 2 hours non stop dj mix" },
      { id: "global", label: "🌍 Global Top Hits (2.5 Hr)", query: "top viral hits 2 hours non stop dj mix" },
    ];

    const currentPool = activeCategory === "long-mixes" && catalogTracks.length > 0
      ? catalogTracks
      : INITIAL_LONG_MIXES;

    const filteredMixes = currentPool.filter((track) => {
      if (!mixSearchQuery.trim()) return true;
      const q = mixSearchQuery.toLowerCase().trim();
      return (
        track.title.toLowerCase().includes(q) ||
        track.artist.toLowerCase().includes(q)
      );
    });

    return (
      <div className="px-4 sm:px-6 py-4 space-y-6 animate-in fade-in duration-200">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 backdrop-blur-md shadow-xs dark:shadow-md">
          <div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => setActiveTab("home")}
                className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 -ml-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
                title="Back to Home"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center"
                style={{ backgroundColor: `${themeAccent}20`, color: themeAccent }}
              >
                <Radio className="w-4 h-4" />
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white">
                1-3 Hour Mixes & Non-Stop Jukebox
              </h2>
              <span
                className="text-xs font-bold px-2.5 py-0.5 rounded-full border"
                style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
              >
                Dedicated Section
              </span>
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
              Continuous 1 to 3 hour playlists, full album jukeboxes and DJ sets — segregated so they don&apos;t clutter single songs
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              fetchCategoryTracks("long-mixes", 1, false);
              showToast("Refreshing long mixes from YouTube...");
            }}
            style={{
              backgroundColor: `${themeAccent}15`,
              color: themeAccent,
              borderColor: `${themeAccent}30`,
            }}
            className="px-3.5 py-2 rounded-xl border text-xs font-bold transition flex items-center space-x-1.5 self-start sm:self-auto hover:brightness-110"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Load More 2-Hour Mixes</span>
          </button>
        </div>

        {/* Search Bar for Long Mixes */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
          <input
            type="text"
            value={mixSearchQuery}
            onChange={(e) => setMixSearchQuery(e.target.value)}
            placeholder="Search 1-3 hour mixes (e.g. Malayalam Jukebox, Lo-Fi 2 Hours, Bollywood Romantic, Gym EDM)..."
            className="w-full pl-10 pr-10 py-2.5 text-xs sm:text-sm bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-hidden focus:ring-2 transition shadow-xs"
            style={{ "--tw-ring-color": themeAccent } as React.CSSProperties}
          />
          {mixSearchQuery && (
            <button
              type="button"
              onClick={() => setMixSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 p-1"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Mix Category Quick Chips */}
        <div className="flex items-center space-x-2 overflow-x-auto pb-1 scrollbar-none">
          {MIX_CATEGORY_PILLS.map((pill) => {
            const isSelected = mixCategoryFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => {
                  setMixCategoryFilter(pill.id);
                  if (pill.query) {
                    setIsSearching(true);
                    fetch(`/api/music/search?q=${encodeURIComponent(pill.query)}`)
                      .then((res) => res.json())
                      .then((data) => {
                        if (data.tracks && data.tracks.length > 0) {
                          setCatalogTracks(data.tracks);
                          showToast(`Loaded ${pill.label}`);
                        }
                      })
                      .catch(() => showToast(`Failed to load ${pill.label}`))
                      .finally(() => setIsSearching(false));
                  } else {
                    setCatalogTracks(INITIAL_LONG_MIXES);
                  }
                }}
                style={
                  isSelected
                    ? {
                        backgroundColor: themeAccent,
                        color: themeTextColor,
                        borderColor: themeAccent,
                      }
                    : undefined
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex-shrink-0 cursor-pointer border ${
                  isSelected
                    ? "shadow-sm scale-102"
                    : "bg-white hover:bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-800"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {/* 16:9 Card Grid for Long Mixes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredMixes.map((mix, idx) => {
            const isThisPlaying = currentTrack?.id === mix.id && isPlaying;
            return (
              <div
                key={`${mix.id}-${idx}`}
                onClick={() => handlePlaySong(mix, filteredMixes)}
                className="group rounded-2xl bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-800/80 p-3 transition duration-200 cursor-pointer flex flex-col justify-between shadow-xs dark:shadow-md hover:shadow-lg"
              >
                <div className="space-y-2.5">
                  <div className="relative aspect-video rounded-xl overflow-hidden bg-neutral-950 shadow-md">
                    <img
                      src={mix.thumbnail}
                      alt={mix.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                    />
                    <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[10px] font-bold text-amber-400 flex items-center space-x-1 border border-amber-500/30">
                      <Radio className="w-3 h-3" />
                      <span>Non-Stop Set</span>
                    </div>
                    <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-md text-[10px] font-mono font-bold text-white flex items-center space-x-1">
                      <Clock className="w-3 h-3 text-neutral-400" />
                      <span>{mix.durationFormatted}</span>
                    </div>
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center shadow-xl"
                        style={{ backgroundColor: themeAccent, color: themeTextColor }}
                      >
                        {isThisPlaying ? (
                          <Pause className="w-5 h-5 fill-current" />
                        ) : (
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white line-clamp-2 group-hover:underline">
                      {mix.title}
                    </h4>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
                      {mix.artist}
                    </p>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-neutral-100 dark:border-neutral-800/60 flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-neutral-400 flex items-center space-x-1">
                    <span>⏱️ Multi-hour mix</span>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlaySong(mix, filteredMixes);
                    }}
                    style={{
                      backgroundColor: `${themeAccent}15`,
                      color: themeAccent,
                      borderColor: `${themeAccent}30`,
                    }}
                    className="px-3 py-1 rounded-xl border text-[11px] font-bold transition flex items-center space-x-1 hover:brightness-110"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>Play Mix</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderAlbumsView = () => (
    <div className="px-4 sm:px-6 py-4 space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 backdrop-blur-md shadow-xs dark:shadow-md">
        <div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setActiveTab("home")}
              className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 -ml-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
              title="Back to Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: `${themeAccent}20`, color: themeAccent }}
            >
              <Disc3 className="w-4 h-4" />
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white">Soundtracks & Studio Albums</h2>
            <span
              className="text-xs font-bold px-2.5 py-0.5 rounded-full border"
              style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
            >
              {FEATURED_ALBUMS.length} Albums
            </span>
          </div>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
            Stream whole album soundtracks and superhit movie collections in HD audio
          </p>
        </div>
      </div>

      {/* Grid of Albums */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
        {FEATURED_ALBUMS.map((album) => (
          <div
            key={album.id}
            onClick={() => handlePlayAlbum(album)}
            className="group p-3 rounded-2xl bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-800/80 transition duration-200 cursor-pointer flex flex-col justify-between shadow-xs dark:shadow-lg"
          >
            <div className="relative aspect-square rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-950 mb-3 shadow-md">
              <img
                src={album.image}
                alt={album.title}
                className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
              />
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center shadow-xl"
                  style={{ backgroundColor: themeAccent, color: themeTextColor }}
                >
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </div>
              </div>
              <span className="absolute bottom-2 right-2 text-[10px] font-bold bg-black/70 backdrop-blur-md px-1.5 py-0.5 rounded text-white">
                {album.tracksCount} tracks
              </span>
            </div>

            <div>
              <p className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white truncate transition">
                {album.title}
              </p>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                {album.artist}
              </p>
              <div className="flex items-center justify-between mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-800/60 text-[10px] text-neutral-500 font-semibold">
                <span>{album.year} • Soundtrack</span>
                <span style={{ color: themeAccent }} className="font-bold group-hover:underline">Play →</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderGenresView = () => (
    <div className="px-4 sm:px-6 py-4 space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 backdrop-blur-md shadow-xs dark:shadow-md">
        <div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setActiveTab("home")}
              className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 -ml-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
              title="Back to Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: `${themeAccent}20`, color: themeAccent }}
            >
              <Tag className="w-4 h-4" />
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white">Browse All Genres & Moods</h2>
            <span
              className="text-xs font-bold px-2.5 py-0.5 rounded-full border"
              style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
            >
              {FEATURED_GENRES.length} Radios
            </span>
          </div>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
            Pick any vibe or language to start endless live radio recommendations
          </p>
        </div>
      </div>

      {/* Grid of Genres */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {FEATURED_GENRES.map((genre) => (
          <div
            key={genre.id}
            onClick={() => handlePlayGenre(genre)}
            className={`group p-5 rounded-2xl bg-gradient-to-br ${genre.gradient} border border-white/10 hover:border-white/30 transition duration-200 cursor-pointer flex flex-col justify-between shadow-xl relative overflow-hidden min-h-[140px] hover:brightness-105`}
          >
            <div className="flex items-start justify-between">
              <span className="text-3xl sm:text-4xl filter drop-shadow-md group-hover:scale-110 transition duration-300">
                {genre.icon}
              </span>
              <div className="w-8 h-8 rounded-full bg-white/20 group-hover:bg-white text-white group-hover:text-neutral-950 flex items-center justify-center transition shadow-md">
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              </div>
            </div>

            <div className="mt-4">
              <h3 className="text-base sm:text-lg font-black text-white tracking-tight drop-shadow-sm">
                {genre.name}
              </h3>
              <p className="text-xs text-white/80 line-clamp-1 mt-0.5">
                {genre.description}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderLikedView = () => (
    <div className="px-4 sm:px-6 py-4 space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 backdrop-blur-md shadow-xs dark:shadow-md">
        <div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setActiveTab("home")}
              className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 -ml-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
              title="Back to Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
              <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white">Liked Songs</h2>
            <span className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 px-2.5 py-0.5 rounded-full border border-rose-500/20">
              {likedTracks.length} tracks
            </span>
          </div>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
            All your favorite tracks saved across live Jam sessions
          </p>
        </div>

        {likedTracks.length > 0 && (
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => handlePlayAllInView(likedTracks)}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-900/30 flex items-center space-x-1.5 transition cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play All</span>
            </button>
            <button
              type="button"
              onClick={() => handleShuffleAllInView(likedTracks)}
              className="px-3.5 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-neutral-200 text-xs font-semibold border border-neutral-300 dark:border-neutral-700 flex items-center space-x-1.5 transition cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle</span>
            </button>
          </div>
        )}
      </div>

      {likedTracks.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
            <Heart className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-neutral-900 dark:text-white">No liked songs yet</h3>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 max-w-sm mx-auto">
            Click the heart icon on any track while listening or browsing to save it to your Liked collection.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab("home")}
            style={{ backgroundColor: themeAccent, color: themeTextColor }}
            className="mt-2 px-4 py-2 rounded-xl text-xs font-bold transition shadow-xs hover:brightness-110"
          >
            Explore Songs
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
          {likedTracks.map((t, idx) => {
            const isThisPlaying = currentTrack?.id === t.id && isPlaying;
            return (
              <YouTubeSongCard
                key={`${t.id}-${idx}`}
                track={t}
                isThisPlaying={isThisPlaying}
                isLiked={true}
                onPlay={() => handlePlaySong(t, likedTracks)}
                onToggleLike={(e) => {
                  e.stopPropagation();
                  toggleLike(t);
                }}
                onAddToPlaylist={(e) => {
                  e.stopPropagation();
                  setSongToAddToPlaylist(t);
                }}
                onAddToQueue={(e) => {
                  e.stopPropagation();
                  addToQueue(t);
                  showToast("Added to queue");
                }}
                onShareToChat={() => setShareModalTrack(t)}
              />
            );
          })}
        </div>
      )}
    </div>
  );

  const renderRecentView = () => (
    <div className="px-4 sm:px-6 py-4 space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 backdrop-blur-md shadow-xs dark:shadow-md">
        <div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setActiveTab("home")}
              className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 -ml-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
              title="Back to Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: `${themeAccent}20`, color: themeAccent }}
            >
              <Clock className="w-4 h-4" />
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white">Recently Played</h2>
            <span
              className="text-xs font-bold px-2.5 py-0.5 rounded-full border"
              style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
            >
              {recentTracks.length} tracks
            </span>
          </div>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
            Tracks you recently enjoyed during your live team Jam sessions
          </p>
        </div>

        {recentTracks.length > 0 && (
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => handlePlayAllInView(recentTracks)}
              style={{
                backgroundColor: themeAccent,
                color: themeTextColor,
                boxShadow: `0 4px 14px ${themeAccent}40`,
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition cursor-pointer hover:brightness-110"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play All</span>
            </button>
            <button
              type="button"
              onClick={handleClearRecent}
              className="px-3.5 py-2 rounded-xl bg-neutral-100 hover:bg-rose-50 text-neutral-700 hover:text-rose-600 dark:bg-neutral-800 dark:hover:bg-rose-950/40 dark:text-neutral-300 dark:hover:text-rose-300 text-xs font-semibold border border-neutral-300 dark:border-neutral-700 hover:border-rose-300 dark:hover:border-rose-500/40 flex items-center space-x-1.5 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          </div>
        )}
      </div>

      {recentTracks.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 flex items-center justify-center mx-auto">
            <Clock className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-neutral-900 dark:text-white">No recently played tracks</h3>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 max-w-sm mx-auto">
            Songs you play will automatically appear here for quick replay and queuing.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab("home")}
            style={{ backgroundColor: themeAccent, color: themeTextColor }}
            className="mt-2 px-4 py-2 rounded-xl text-xs font-bold transition shadow-xs hover:brightness-110"
          >
            Start Listening
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
          {recentTracks.map((t, idx) => {
            const isThisPlaying = currentTrack?.id === t.id && isPlaying;
            return (
              <YouTubeSongCard
                key={`${t.id}-${idx}`}
                track={t}
                isThisPlaying={isThisPlaying}
                isLiked={!!likedMap[t.id]}
                onPlay={() => handlePlaySong(t, recentTracks)}
                onToggleLike={(e) => {
                  e.stopPropagation();
                  toggleLike(t);
                }}
                onAddToPlaylist={(e) => {
                  e.stopPropagation();
                  setSongToAddToPlaylist(t);
                }}
                onAddToQueue={(e) => {
                  e.stopPropagation();
                  addToQueue(t);
                  showToast("Added to queue");
                }}
                onShareToChat={() => setShareModalTrack(t)}
              />
            );
          })}
        </div>
      )}
    </div>
  );

  // Import from YouTube or Spotify Action
  const handleImportYouTube = async () => {
    const url = importUrl.trim();
    if (!url) return;
    setIsImporting(true);
    try {
      // 1. Spotify Playlist / Album / Track Import
      if (/open\.spotify\.com|spotify:(playlist|album|track):/i.test(url)) {
        const res = await fetch("/api/music/spotify-import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        const data = await res.json();
        if (!res.ok || !data.success || !Array.isArray(data.tracks) || data.tracks.length === 0) {
          showToast(data?.error || "Could not import Spotify link. Make sure it is a Public playlist.");
          return;
        }

        const importedTracks: MusicTrack[] = data.tracks;
        const playlistName: string = data.playlistName || "Spotify Import";

        if (data.type === "track" && importedTracks.length === 1) {
          handlePlaySong(importedTracks[0]);
          setIsImportModalOpen(false);
          setImportUrl("");
          showToast(`Imported & playing "${cleanSongTitle(importedTracks[0].title)}"!`);
          return;
        }

        const newId = `pl-spotify-${Date.now()}`;
        const newPl: Playlist = {
          id: newId,
          name: playlistName,
          description: `Imported from Spotify • ${importedTracks.length} songs`,
          songCount: importedTracks.length,
          icon: "🎧",
          thumbnail: data.coverUrl || importedTracks[0]?.thumbnail,
          gradient: "from-emerald-500 to-green-600",
          isCustom: true,
        };

        const updatedPlaylists = [newPl, ...playlists];
        setPlaylists(updatedPlaylists);

        setPlaylistTracksMap((prev) => {
          const nextMap = { ...prev, [newId]: importedTracks };
          try {
            localStorage.setItem("kaelixo_playlist_tracks_map", JSON.stringify(nextMap));
          } catch {}
          return nextMap;
        });

        try {
          const customOnly = updatedPlaylists.filter((p) => p.isCustom);
          localStorage.setItem("kaelixo_custom_playlists", JSON.stringify(customOnly));
        } catch {}

        setSelectedPlaylistId(newId);
        setActiveTab("playlists");
        handlePlaySong(importedTracks[0]);
        for (const extraTrack of importedTracks.slice(1, 10)) {
          addToQueue(extraTrack);
        }

        setIsImportModalOpen(false);
        setImportUrl("");
        showToast(`✨ Imported "${playlistName}" (${importedTracks.length} songs) from Spotify!`);
        return;
      }

      // 1b. YouTube Playlist Import (youtube.com/playlist?list=... or watch?v=...&list=...)
      if (/[?&]list=([a-zA-Z0-9_-]+)/i.test(url)) {
        const res = await fetch("/api/music/youtube-playlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        const data = await res.json();
        if (!res.ok || !data.success || !Array.isArray(data.tracks) || data.tracks.length === 0) {
          showToast(data?.error || "Could not import YouTube playlist. Make sure it is Public or Unlisted.");
          return;
        }

        const importedTracks: MusicTrack[] = data.tracks;
        const playlistName: string = data.playlistName || "YouTube Playlist";
        const newId = `pl-yt-${Date.now()}`;

        const newPl: Playlist = {
          id: newId,
          name: playlistName,
          description: `Imported from YouTube (${importedTracks.length} tracks)`,
          songCount: importedTracks.length,
          icon: "📺",
          thumbnail: data.coverUrl || importedTracks[0]?.thumbnail,
          gradient: "from-rose-500 to-red-600",
          isCustom: true,
        };

        const updatedPlaylists = [...playlists, newPl];
        setPlaylists(updatedPlaylists);

        setPlaylistTracksMap((prev) => {
          const nextMap = { ...prev, [newId]: importedTracks };
          try {
            localStorage.setItem("kaelixo_playlist_tracks_map", JSON.stringify(nextMap));
          } catch {}
          return nextMap;
        });

        try {
          const customOnly = updatedPlaylists.filter((p) => p.isCustom);
          localStorage.setItem("kaelixo_custom_playlists", JSON.stringify(customOnly));
        } catch {}

        setSelectedPlaylistId(newId);
        setActiveTab("playlists");
        handlePlaySong(importedTracks[0]);
        for (const extraTrack of importedTracks.slice(1, 10)) {
          addToQueue(extraTrack);
        }

        setIsImportModalOpen(false);
        setImportUrl("");
        showToast(`✨ Imported "${playlistName}" (${importedTracks.length} songs) from YouTube!`);
        return;
      }

      // 2. YouTube Video / Keyword Import
      let query = url;
      const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
      if (match && match[1]) {
        query = match[1];
      }
      const res = await fetch(`/api/music/search?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      if (data.tracks && data.tracks.length > 0) {
        const track = data.tracks[0];
        handlePlaySong(track);
        setIsImportModalOpen(false);
        setImportUrl("");
        showToast(`Imported & playing "${cleanSongTitle(track.title)}"!`);
      } else {
        showToast("Could not find video. Try search keyword instead.");
      }
    } catch (err) {
      showToast("Import failed. Check connection.");
    } finally {
      setIsImporting(false);
    }
  };

  // Scrubber Seek Handler
  const handleScrubberClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, clickX / rect.width));
    const effectiveDuration = duration || activeDisplayTrack.duration || 220;
    const targetSecond = Math.floor(percent * effectiveDuration);
    seekTo(targetSecond);
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  // Display track
  const activeDisplayTrack = currentTrack || trendingTracks[0] || INITIAL_TRENDING_TRACKS[0];

  // Fetch synced / plain lyrics whenever activeDisplayTrack changes
  useEffect(() => {
    if (!activeDisplayTrack?.title) {
      setLyricsLines([]);
      setPlainLyrics("");
      return;
    }
    let cancelled = false;
    setIsLyricsLoading(true);
    setLyricsLines([]);
    setPlainLyrics("");
    setLyricsOffset(0);
    fetch(
      `/api/music/lyrics?title=${encodeURIComponent(activeDisplayTrack.title)}&artist=${encodeURIComponent(
        activeDisplayTrack.artist || ""
      )}`
    )
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.success) {
          setLyricsLines(Array.isArray(data.lines) ? data.lines : []);
          setPlainLyrics(typeof data.plainLyrics === "string" ? data.plainLyrics : "");
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLyricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeDisplayTrack?.id]);

  const activeLyricIndex = useMemo(() => {
    if (!lyricsLines.length) return -1;
    const adjustedTime = currentTime + lyricsOffset;
    let idx = -1;
    for (let i = 0; i < lyricsLines.length; i++) {
      if (adjustedTime >= lyricsLines[i].time - 0.15) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyricsLines, currentTime, lyricsOffset]);

  useEffect(() => {
    if (isFullLyricsOpen && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeLyricIndex, isFullLyricsOpen]);
  const isDisplayLiked = activeDisplayTrack ? !!likedMap[activeDisplayTrack.id] : false;
  const effectiveDuration = duration || activeDisplayTrack?.duration || 220;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));

  // Current selected playlist object and track list
  const selectedPlaylist = selectedPlaylistId ? playlists.find((p) => p.id === selectedPlaylistId) : null;
  const selectedPlaylistTracks = selectedPlaylistId
    ? selectedPlaylistId === "liked"
      ? likedTracks
      : playlistTracksMap[selectedPlaylistId] || []
    : [];

  // If user opened 60s Music Reels (Instagram feed view)
  if (viewMode === "reels") {
    return (
      <MusicReelsView
        initialTracks={catalogTracks}
        initialIndex={reelsInitialIndex}
        initialCategory={reelsCategory}
        onPlayFullTrack={(track) => {
          handlePlaySong(track);
          setViewMode("jam");
        }}
        onAddToQueue={(track) => {
          addToQueue(track);
          showToast(`Added "${cleanSongTitle(track.title)}" to queue`);
        }}
        onBackToJam={() => setViewMode("jam")}
        currentUser={currentUser}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full w-full max-w-full bg-[#f8f9fa] dark:bg-[#0d0d12] text-neutral-900 dark:text-white select-none overflow-y-auto overflow-x-hidden scrollbar-thin relative pb-28">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 right-6 z-50 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md text-neutral-900 dark:text-white px-4 py-2.5 rounded-xl shadow-2xl border border-neutral-200 dark:border-neutral-700 flex items-center space-x-2 text-xs font-semibold animate-in slide-in-from-top-2">
          <Check className="w-4 h-4" style={{ color: themeAccent }} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* TOP BAR: Clean & Unified Channel Actions */}
      <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800/80 px-4 sm:px-6 py-2 bg-white/80 dark:bg-neutral-950/70 backdrop-blur-md flex-shrink-0">
        <div className="flex items-center space-x-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">#music • Live Jam Session</span>
          <span
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full hidden sm:inline border"
            style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
          >
            Zero Ads
          </span>
        </div>

        {/* Switch to Reels Studio button */}
        <button
          type="button"
          onClick={() => {
            setReelsCategory("reels");
            setReelsInitialIndex(0);
            setViewMode("reels");
          }}
          className="px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 border border-neutral-300 dark:border-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-300 transition flex items-center space-x-1.5 cursor-pointer shadow-xs group"
          title="Switch to 9:16 Video Reels View"
        >
          <Film className="w-3.5 h-3.5 text-pink-500" />
          <span>📱 Switch to Reels</span>
        </button>
      </div>

      {/* 2. HERO KAELIXO MUSIC HEADER WITH SOUNDWAVE GRAPHIC (Exact Screenshot) */}
      <div className="px-4 sm:px-6 pt-4 pb-2">
        <div
          className="flex flex-col md:flex-row md:items-center justify-between gap-4 border rounded-2xl p-5 relative overflow-hidden backdrop-blur-md shadow-sm dark:shadow-xl"
          style={{
            borderColor: `${themeAccent}30`,
            background: isDark
              ? `linear-gradient(90deg, ${themeAccent}18, rgba(23,23,23,0.6), ${themeAccent}10)`
              : `linear-gradient(90deg, ${themeAccent}12, rgba(255,255,255,0.95), ${themeAccent}08)`,
          }}
        >
          {/* Left Title & Subtitle */}
          <div className="flex items-center space-x-4 relative z-10">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg flex-shrink-0"
              style={{
                backgroundColor: themeAccent,
                color: themeTextColor,
                boxShadow: `0 8px 24px ${themeAccent}40`,
              }}
            >
              <Headphones className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white tracking-tight flex items-center space-x-2">
                <span>MayaChat Music</span>
              </h1>
              <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 mt-0.5 font-medium">
                Stream, organize and jam your favorite songs
              </p>
            </div>
          </div>

          {/* Right Glowing Soundwave Art Graphic */}
          <div className="hidden md:flex items-center space-x-3 opacity-90 pointer-events-none">
            <div className="flex items-center space-x-1 h-8">
              {[40, 70, 45, 90, 60, 30, 85, 100, 50, 75, 40, 65, 80, 55, 95, 35].map((h, i) => (
                <span
                  key={i}
                  className="w-1 rounded-full animate-pulse"
                  style={{
                    backgroundColor: themeAccent,
                    height: `${h}%`,
                    animationDelay: `${i * 80}ms`,
                  }}
                />
              ))}
            </div>
            <div
              className="w-10 h-10 rounded-full border flex items-center justify-center"
              style={{
                backgroundColor: `${themeAccent}20`,
                borderColor: `${themeAccent}50`,
                color: themeAccent,
              }}
            >
              <Disc3 className="w-6 h-6 animate-spin duration-3000" />
            </div>
          </div>
        </div>
      </div>

      {/* 3. SUB-NAVIGATION PILL BAR (Exact Screenshot: Home, Songs, Playlists, Artists, Albums, Genres, Liked, Recently Played) */}
      <div className="px-4 sm:px-6 py-2 flex items-center space-x-2 overflow-x-auto scrollbar-none flex-shrink-0">
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id && !selectedPlaylistId;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSelectedPlaylistId(null);
                setActiveTab(tab.id);
                if (tab.id === "liked") {
                  setCatalogTracks(likedTracks);
                } else if (tab.id === "recent") {
                  setCatalogTracks(recentTracks);
                } else if (tab.id === "home") {
                  fetchCategoryTracks("trending", 1, false);
                } else if (tab.id === "mixes") {
                  fetchCategoryTracks("long-mixes", 1, false);
                }
              }}
              style={
                isActive
                  ? {
                      backgroundColor: themeAccent,
                      color: themeTextColor,
                      borderColor: themeAccent,
                      boxShadow: `0 4px 14px ${themeAccent}40`,
                    }
                  : undefined
              }
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 flex-shrink-0 cursor-pointer shadow-xs border ${
                isActive
                  ? "scale-102"
                  : "bg-white hover:bg-neutral-100 text-neutral-700 hover:text-neutral-900 border-neutral-300 dark:bg-neutral-900/90 dark:hover:bg-neutral-800 dark:text-neutral-400 dark:hover:text-white dark:border-neutral-800"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.id === "liked" && likedTracks.length > 0 && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-rose-500/20 text-rose-600 dark:text-rose-300 font-extrabold">
                  {likedTracks.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ================= DEDICATED PLAYLIST DETAIL VIEW ================= */}
      {selectedPlaylistId && selectedPlaylist ? (
        <div className="px-4 sm:px-6 py-4 space-y-6">
          {/* Back button */}
          <button
            type="button"
            onClick={() => setSelectedPlaylistId(null)}
            className="flex items-center space-x-1.5 text-xs font-bold text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </button>

          {/* Playlist Header Banner */}
          <div className="flex flex-col sm:flex-row items-center gap-5 bg-white dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs dark:shadow-xl">
            {/* Square Cover with Click/Hover to Edit */}
            <div
              onClick={() => setPlaylistToEdit(selectedPlaylist)}
              className="relative w-36 h-36 rounded-2xl overflow-hidden bg-neutral-100 dark:bg-neutral-950 flex items-center justify-center flex-shrink-0 shadow-md group cursor-pointer border border-neutral-300 dark:border-neutral-700 hover:brightness-105 transition"
              title="Click to edit playlist cover image & details"
            >
              {selectedPlaylist.thumbnail ? (
                <img
                  src={selectedPlaylist.thumbnail}
                  alt={selectedPlaylist.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                />
              ) : (
                <div
                  className={`w-full h-full bg-gradient-to-br ${
                    selectedPlaylist.gradient || "from-purple-600 to-pink-600"
                  } flex items-center justify-center text-4xl group-hover:scale-105 transition duration-500`}
                >
                  {selectedPlaylist.icon || "🎵"}
                </div>
              )}

              {/* Hover Edit Overlay */}
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white space-y-1">
                <Camera className="w-6 h-6 text-white drop-shadow-md" />
                <span className="text-[11px] font-bold">Edit Cover</span>
              </div>
            </div>

            <div className="flex-1 text-center sm:text-left space-y-2">
              <span
                className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
                style={{ color: themeAccent, backgroundColor: `${themeAccent}15` }}
              >
                Playlist
              </span>
              <div className="flex items-center justify-center sm:justify-start space-x-2">
                <h2 className="text-2xl font-black text-neutral-900 dark:text-white truncate">
                  {selectedPlaylist.name}
                </h2>
                <button
                  type="button"
                  onClick={() => setPlaylistToEdit(selectedPlaylist)}
                  className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition cursor-pointer"
                  title="Edit playlist name & description"
                >
                  <Pencil className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">{selectedPlaylist.description || "Custom Team Mix"}</p>
              <div className="flex items-center justify-center sm:justify-start space-x-3 pt-1 text-xs text-neutral-600 dark:text-neutral-300">
                <span>{selectedPlaylistTracks.length} songs</span>
                <span>•</span>
                <span>Synced Jam Ready</span>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedPlaylistTracks.length > 0) {
                      handlePlaySong(selectedPlaylistTracks[0], selectedPlaylistTracks);
                    } else {
                      showToast("Playlist is empty. Add songs first!");
                    }
                  }}
                  style={{
                    backgroundColor: themeAccent,
                    color: themeTextColor,
                    boxShadow: `0 4px 14px ${themeAccent}40`,
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer hover:brightness-110"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play All</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleShufflePlay(selectedPlaylistTracks)}
                  className="px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-white rounded-xl text-xs font-bold border border-neutral-300 dark:border-neutral-700 transition flex items-center space-x-1.5 cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Shuffle</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPlaylistToEdit(selectedPlaylist)}
                  className="px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-white rounded-xl text-xs font-bold border border-neutral-300 dark:border-neutral-700 transition flex items-center space-x-1.5 cursor-pointer"
                  title="Edit playlist name, cover photo & description"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Playlist</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("home");
                    setSelectedPlaylistId(null);
                    showToast(`Browse songs below and click "+ Playlist" to add to "${selectedPlaylist.name}"!`);
                  }}
                  style={{
                    color: themeAccent,
                    borderColor: `${themeAccent}50`,
                    backgroundColor: `${themeAccent}15`,
                  }}
                  className="px-3.5 py-2 border rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer hover:brightness-125"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>+ Add Songs to Playlist</span>
                </button>

                {selectedPlaylist.isCustom && (
                  <button
                    type="button"
                    onClick={(e) => handleDeletePlaylist(selectedPlaylist.id, e)}
                    className="p-2 text-neutral-400 hover:text-rose-500 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                    title="Delete custom playlist"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Tracks List in this Playlist */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-2">
              Songs in this playlist ({selectedPlaylistTracks.length})
            </h3>

            {selectedPlaylistTracks.length > 0 ? (
              <div className="space-y-1.5">
                {selectedPlaylistTracks.map((track, idx) => {
                  const isThisPlaying = currentTrack?.id === track.id && isPlaying;
                  return (
                    <div
                      key={`${track.id}-${idx}`}
                      onClick={() => handlePlaySong(track, selectedPlaylistTracks)}
                      className="p-2.5 rounded-xl bg-white hover:bg-neutral-50 dark:bg-neutral-900/60 dark:hover:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-800/80 flex items-center justify-between transition cursor-pointer group shadow-2xs"
                    >
                      <div className="flex items-center space-x-3 min-w-0 flex-1">
                        <span className="text-xs font-mono text-neutral-400 dark:text-neutral-500 w-5 text-center">
                          {idx + 1}
                        </span>
                        <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-neutral-100 dark:bg-neutral-950 flex-shrink-0">
                          <img
                            src={track.thumbnail}
                            alt={track.title}
                            className="w-full h-full object-cover"
                          />
                          {isThisPlaying && (
                            <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                              <span
                                className="w-2 h-2 rounded-full animate-ping"
                                style={{ backgroundColor: themeAccent }}
                              />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-xs font-bold truncate text-neutral-900 dark:text-white"
                            style={isThisPlaying ? { color: themeAccent } : undefined}
                          >
                            {cleanSongTitle(track.title)}
                          </p>
                          <p className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                            {cleanArtistName(track.artist)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center space-x-3 text-xs text-neutral-500 dark:text-neutral-400 flex-shrink-0">
                        <span className="font-mono text-[11px]">{track.durationFormatted || "3:30"}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLike(track);
                          }}
                          className="p-1 hover:text-rose-500"
                        >
                          <Heart className={`w-3.5 h-3.5 ${likedMap[track.id] ? "fill-rose-500 text-rose-500" : ""}`} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleRemoveFromPlaylist(selectedPlaylist.id, track.id, e)}
                          className="p-1 hover:text-rose-500 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded transition"
                          title="Remove from playlist"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-8 text-center rounded-2xl bg-white dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 border-dashed space-y-3">
                <Music className="w-8 h-8 text-neutral-400 dark:text-neutral-600 mx-auto" />
                <p className="text-xs text-neutral-600 dark:text-neutral-400">This playlist has no songs yet.</p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("home");
                    setSelectedPlaylistId(null);
                  }}
                  style={{ backgroundColor: themeAccent, color: themeTextColor }}
                  className="px-4 py-1.5 rounded-xl text-xs font-bold transition shadow-xs hover:brightness-110"
                >
                  Browse Songs to Add
                </button>
              </div>
            )}
          </div>
        </div>
      ) : activeTab === "songs" ? (
        renderSongsView()
      ) : activeTab === "playlists" ? (
        renderPlaylistsView()
      ) : activeTab === "artists" ? (
        renderArtistsView()
      ) : activeTab === "albums" ? (
        renderAlbumsView()
      ) : activeTab === "genres" ? (
        renderGenresView()
      ) : activeTab === "mixes" ? (
        renderLongMixesView()
      ) : activeTab === "liked" ? (
        renderLikedView()
      ) : activeTab === "recent" ? (
        renderRecentView()
      ) : (
        /* 4. MAIN DASHBOARD CONTENT (When activeTab === "home") */
        <div className="px-4 sm:px-6 py-3 space-y-6">
          {/* ================= SECTION 0: 🔍 TOP PROMINENT SEARCH BAR & TRENDING TAGS ================= */}
          <div className="space-y-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSearchSubmit();
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1 flex items-center">
                <Search
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400"
                  style={{ color: searchQuery ? themeAccent : undefined }}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (!e.target.value.trim() && activeSearchTitle) {
                      handleClearSearch();
                    }
                  }}
                  placeholder="Search any song, artist, album... [Enter]"
                  className="w-full pl-10 pr-9 py-2.5 bg-white dark:bg-neutral-900/90 border border-neutral-200 dark:border-neutral-800 rounded-xl text-xs sm:text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 shadow-2xs transition"
                  style={{
                    borderColor: searchQuery ? themeAccent : undefined,
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("genres")}
                className="p-2.5 rounded-xl bg-white dark:bg-neutral-900/90 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition shadow-2xs cursor-pointer"
                title="Browse Genres & Filters"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                type="submit"
                disabled={!searchQuery.trim() || isSearching}
                className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-neutral-900/90 border border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-bold flex items-center space-x-1.5 shadow-2xs disabled:opacity-50 transition cursor-pointer"
                title="Search songs (Enter)"
              >
                {isSearching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                <span>Search</span>
              </button>
            </form>

            {/* Quick trending chips */}
            <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
              <span className="text-neutral-600 dark:text-neutral-400 text-[11px] font-semibold flex items-center space-x-1 flex-shrink-0">
                <Sparkles className="w-3 h-3" style={{ color: themeAccent }} />
                <span>Trending Tags:</span>
              </span>
              {["Aavesham", "Illuminati", "Manjummel Boys", "Anirudh", "Malayalam Viral", "K-Pop", "Lo-Fi", "Arijit Singh"].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setSearchQuery(tag);
                    handleSearchSubmit(tag);
                  }}
                  className="px-2.5 py-1 rounded-full bg-white dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white border border-neutral-200 dark:border-neutral-800 transition text-[11px] flex-shrink-0 cursor-pointer shadow-2xs"
                >
                  #{tag}
                </button>
              ))}
            </div>

            {/* Search Results Dropdown with "Add to Playlist" Option */}
            {searchQuery.trim() && (searchResults.length > 0 || isSearching) && (
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl p-2 divide-y divide-neutral-100 dark:divide-neutral-800/60 max-h-80 overflow-y-auto animate-in fade-in slide-in-from-top-1 z-30 relative">
                {isSearching && searchResults.length === 0 && (
                  <div className="p-4 flex items-center justify-center space-x-2 text-xs text-neutral-500 dark:text-neutral-400">
                    <Loader2 className="w-4 h-4 animate-spin" style={{ color: themeAccent }} />
                    <span>Searching songs for &quot;{searchQuery}&quot;...</span>
                  </div>
                )}
                {searchResults.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => handlePlaySong(t, searchResults)}
                    className="p-2 flex items-center justify-between hover:bg-neutral-100 dark:hover:bg-neutral-800/60 rounded-xl transition cursor-pointer group"
                  >
                    <div className="flex items-center space-x-3 min-w-0 flex-1">
                      <img
                        src={t.thumbnail}
                        alt={t.title}
                        className="w-10 h-10 rounded-lg object-cover bg-neutral-100 dark:bg-neutral-950 flex-shrink-0 shadow-xs"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">{cleanSongTitle(t.title)}</p>
                        <p className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">{cleanArtistName(t.artist)}</p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSongToAddToPlaylist(t);
                        }}
                        style={{ color: themeAccent, borderColor: `${themeAccent}50` }}
                        className="p-1.5 rounded-lg hover:brightness-125 text-xs border"
                        title="Add to Playlist"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          addToQueue(t);
                          showToast(`Added to queue`);
                        }}
                        className="p-1.5 rounded-lg text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs transition"
                        title="Add to queue"
                      >
                        <ListPlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePlaySong(t, searchResults);
                        }}
                        style={{ backgroundColor: themeAccent, color: themeTextColor }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold transition hover:brightness-110 shadow-xs flex items-center space-x-1"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Play</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ================= HERO TWO-PANEL SECTION: NOW PLAYING & QUICK ACTIONS ================= */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* LEFT CARD: NOW PLAYING CARD */}
            <div className="lg:col-span-7 bg-white dark:bg-neutral-900/70 border border-neutral-200/90 dark:border-neutral-800/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 backdrop-blur-md shadow-xs dark:shadow-xl relative">
              {/* Top Header: NOW PLAYING + • LIVE badge */}
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Now Playing
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold uppercase tracking-wide">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>LIVE</span>
                </span>
              </div>

              {/* Middle Row: Square Cover + Track Info + Controls */}
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div
                  draggable={true}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/x-kaelixo-track", JSON.stringify(activeDisplayTrack));
                    const shareUrl = activeDisplayTrack.url || `https://www.youtube.com/watch?v=${activeDisplayTrack.id}`;
                    e.dataTransfer.setData("text/plain", `🎶 **${cleanSongTitle(activeDisplayTrack.title)}** - ${cleanArtistName(activeDisplayTrack.artist)}\n${shareUrl}`);
                    e.dataTransfer.setData("text/uri-list", shareUrl);
                    e.dataTransfer.effectAllowed = "copy";
                    createCompactDragGhost(e, activeDisplayTrack);
                  }}
                  className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden shadow-md dark:shadow-2xl bg-neutral-100 dark:bg-neutral-950 flex-shrink-0 group cursor-grab active:cursor-grabbing"
                  title={`${cleanSongTitle(activeDisplayTrack.title)} - ${cleanArtistName(activeDisplayTrack.artist)} (Drag to chat)`}
                >
                  <img
                    src={activeDisplayTrack.thumbnail}
                    alt={activeDisplayTrack.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  />
                  <button
                    type="button"
                    onClick={() => toggleLike(activeDisplayTrack)}
                    className={`absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center transition shadow-md cursor-pointer backdrop-blur-md ${
                      isDisplayLiked
                        ? "bg-rose-600 text-white scale-105"
                        : "bg-black/55 hover:bg-black/75 text-white/90"
                    }`}
                    title="Like Song"
                  >
                    <Heart className={`w-3.5 h-3.5 ${isDisplayLiked ? "fill-white text-white" : ""}`} />
                  </button>
                </div>

                {/* Right Info & Controls */}
                <div className="flex-1 w-full min-w-0 flex flex-col justify-between gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-white truncate">
                        {cleanSongTitle(activeDisplayTrack.title)}
                      </h2>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium truncate mt-0.5">
                        {cleanArtistName(activeDisplayTrack.artist)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleLike(activeDisplayTrack)}
                        className="p-1.5 rounded-full text-neutral-400 hover:text-rose-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                        title="Like Song"
                      >
                        <Heart className={`w-4 h-4 ${isDisplayLiked ? "fill-rose-500 text-rose-500" : ""}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSongToAddToPlaylist(activeDisplayTrack)}
                        className="p-1.5 rounded-full text-neutral-400 hover:text-neutral-800 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                        title="Add to playlist"
                      >
                        <FolderPlus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShareModalTrack(activeDisplayTrack)}
                        className="p-1.5 rounded-full text-neutral-400 hover:text-sky-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                        title="Forward song to chat"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Playback Controls Row */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        onClick={playPrevious}
                        className="p-1.5 text-neutral-700 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                        title="Previous Track"
                      >
                        <SkipBack className="w-4 h-4 fill-current" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePlaySong(activeDisplayTrack)}
                        className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-md shadow-emerald-600/25 transition transform hover:scale-105 active:scale-95 cursor-pointer"
                        title={isPlaying ? "Pause" : "Play"}
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={playNext}
                        className="p-1.5 text-neutral-700 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                        title="Next Track"
                      >
                        <SkipForward className="w-4 h-4 fill-current" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleShufflePlay()}
                        className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                        title="Shuffle Library"
                      >
                        <Shuffle className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          seekTo(0);
                          showToast("Replaying track from beginning");
                        }}
                        className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                        title="Replay from start"
                      >
                        <Repeat className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={toggleMute}
                        className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                        title={isMuted ? "Unmute" : "Mute"}
                      >
                        {isMuted ? <VolumeX className="w-4 h-4 text-rose-500" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                    </div>

                    {/* Live Jam Sync Toggle Switch */}
                    <button
                      type="button"
                      onClick={() => (hasJoinedJam ? leaveJam() : joinJam())}
                      className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center cursor-pointer flex-shrink-0 ${
                        hasJoinedJam ? "bg-emerald-600" : "bg-neutral-300 dark:bg-neutral-700"
                      }`}
                      title={hasJoinedJam ? "Jam Synced (Click to leave)" : "Join Live Jam"}
                    >
                      <span
                        className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transform transition-transform ${
                          hasJoinedJam ? "translate-x-4.5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Progress Scrubber Bar + Timestamps */}
              <div className="space-y-1.5">
                <div
                  ref={progressBarRef}
                  onClick={handleScrubberClick}
                  className="w-full h-1.5 bg-neutral-200 dark:bg-neutral-800 rounded-full cursor-pointer relative group"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-rose-400 transition-all duration-200 relative"
                    style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
                  >
                    <span className="w-3 h-3 rounded-full bg-white border-2 border-rose-300 shadow-sm absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2" />
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(duration)}</span>
                </div>
              </div>

              {/* Live Synced Lyrics Strip */}
              <button
                type="button"
                onClick={() => setIsFullLyricsOpen(true)}
                className="w-full text-left px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800/60 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200/90 dark:border-neutral-700/60 transition cursor-pointer group"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-semibold flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
                    <Radio className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{lyricsLines.length > 0 ? "Live Synced Lyrics" : "Lyrics"}</span>
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-neutral-400 group-hover:text-neutral-600 dark:group-hover:text-neutral-200 transition" />
                </div>
                {isLyricsLoading ? (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">Loading lyrics...</p>
                ) : lyricsLines.length > 0 ? (
                  <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                    {activeLyricIndex >= 0 ? lyricsLines[activeLyricIndex].text : lyricsLines[0].text}
                  </p>
                ) : plainLyrics ? (
                  <p className="text-xs text-neutral-700 dark:text-neutral-300 truncate">
                    {plainLyrics.split(/\r?\n/).find((l) => l.trim()) || "Tap to view full lyrics"}
                  </p>
                ) : (
                  <p className="text-xs text-neutral-400 dark:text-neutral-500 truncate">
                    No synced lyrics available for this track
                  </p>
                )}
              </button>
            </div>

            {/* RIGHT CARD: QUICK ACTIONS (6-tile grid matching Screenshot 2) */}
            <div className="lg:col-span-5 bg-white dark:bg-neutral-900/70 border border-neutral-200/90 dark:border-neutral-800/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between backdrop-blur-md shadow-xs dark:shadow-xl">
              <div>
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white mb-3.5">
                  Quick Actions
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
                  {/* 1. Create Playlist */}
                  <button
                    type="button"
                    onClick={() => setIsCreatePlaylistOpen(true)}
                    className="p-3 bg-neutral-50/80 dark:bg-neutral-800/60 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700/60 rounded-xl flex flex-col items-center justify-center text-center gap-1.5 transition cursor-pointer group"
                  >
                    <Plus className="w-4 h-4 text-neutral-700 dark:text-neutral-200 group-hover:scale-110 transition" />
                    <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-100 leading-tight">
                      Create Playlist
                    </span>
                  </button>

                  {/* 2. Discover Hits */}
                  <button
                    type="button"
                    onClick={handleDiscover}
                    className="p-3 bg-neutral-50/80 dark:bg-neutral-800/60 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700/60 rounded-xl flex flex-col items-center justify-center text-center gap-1.5 transition cursor-pointer group"
                  >
                    <Sparkles className="w-4 h-4 text-neutral-700 dark:text-neutral-200 group-hover:scale-110 transition" />
                    <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-100 leading-tight">
                      Discover Hits
                    </span>
                  </button>

                  {/* 3. Import Playlist */}
                  <button
                    type="button"
                    onClick={() => setIsImportModalOpen(true)}
                    className="p-3 bg-neutral-50/80 dark:bg-neutral-800/60 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700/60 rounded-xl flex flex-col items-center justify-center text-center gap-1.5 transition cursor-pointer group"
                  >
                    <Download className="w-4 h-4 text-neutral-700 dark:text-neutral-200 group-hover:scale-110 transition" />
                    <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-100 leading-tight">
                      Import Playlist
                    </span>
                  </button>

                  {/* 4. Shuffle Play */}
                  <button
                    type="button"
                    onClick={() => handleShufflePlay()}
                    className="p-3 bg-neutral-50/80 dark:bg-neutral-800/60 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700/60 rounded-xl flex flex-col items-center justify-center text-center gap-1.5 transition cursor-pointer group"
                  >
                    <Shuffle className="w-4 h-4 text-neutral-700 dark:text-neutral-200 group-hover:scale-110 transition" />
                    <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-100 leading-tight">
                      Shuffle Play
                    </span>
                  </button>

                  {/* 5. AI Voice DJ */}
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== "undefined") {
                        window.dispatchEvent(new CustomEvent("kaelixo-open-ai-dj"));
                      }
                    }}
                    className="p-3 bg-neutral-50/80 dark:bg-neutral-800/60 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700/60 rounded-xl flex flex-col items-center justify-center text-center gap-1.5 transition cursor-pointer group"
                  >
                    <Mic className="w-4 h-4 text-neutral-700 dark:text-neutral-200 group-hover:scale-110 transition" />
                    <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-100 leading-tight">
                      AI Voice DJ
                    </span>
                  </button>

                  {/* 6. Group Jam */}
                  <button
                    type="button"
                    onClick={() => {
                      if (!hasJoinedJam) {
                        joinJam();
                        showToast("Joined Group Jam!");
                      } else {
                        showToast("Group Jam is active and 100% synced");
                      }
                    }}
                    className={`p-3 border rounded-xl flex flex-col items-center justify-center text-center gap-1.5 transition cursor-pointer group ${
                      hasJoinedJam
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                        : "bg-neutral-50/80 dark:bg-neutral-800/60 hover:bg-neutral-100 dark:hover:bg-neutral-800 border-neutral-200/80 dark:border-neutral-700/60 text-neutral-800 dark:text-neutral-100"
                    }`}
                  >
                    <Users className="w-4 h-4 group-hover:scale-110 transition" />
                    <span className="text-xs font-semibold leading-tight">
                      Group Jam
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* ================= SECTION 1: 🔥 TRENDING SONGS & UP NEXT QUEUE ================= */}
          <div className="bg-white dark:bg-neutral-900/70 border border-neutral-200/90 dark:border-neutral-800/80 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs dark:shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Flame className="w-4 h-4 text-rose-500" />
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white tracking-wide">
                  Trending Songs &amp; Up Next Queue
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("songs")}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 flex items-center space-x-1 cursor-pointer hover:underline"
              >
                <span>View All</span>
                <span>→</span>
              </button>
            </div>

            {/* 2-Column Compact Track Rows matching Screenshot 2 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {[...queue, ...trendingTracks]
                .filter((track, idx, arr) => arr.findIndex((t) => t.id === track.id) === idx)
                .slice(0, 6)
                .map((track) => {
                  const isPlayingThis = currentTrack?.id === track.id && isPlaying;
                  return (
                    <div
                      key={track.id}
                      draggable={true}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("application/x-kaelixo-track", JSON.stringify(track));
                        const shareUrl = track.url || `https://www.youtube.com/watch?v=${track.id}`;
                        e.dataTransfer.setData("text/plain", `🎶 **${cleanSongTitle(track.title)}** - ${cleanArtistName(track.artist)}\n${shareUrl}`);
                        e.dataTransfer.setData("text/uri-list", shareUrl);
                        e.dataTransfer.effectAllowed = "copy";
                        createCompactDragGhost(e, track);
                      }}
                      onClick={() => handlePlaySong(track, trendingTracks)}
                      className={`group flex items-center gap-3 p-2 rounded-xl border transition cursor-pointer ${
                        isPlayingThis
                          ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500/40"
                          : "bg-neutral-50/60 dark:bg-neutral-800/40 hover:bg-neutral-100 dark:hover:bg-neutral-800 border-transparent hover:border-neutral-200 dark:hover:border-neutral-700"
                      }`}
                      title={`${cleanSongTitle(track.title)} - ${cleanArtistName(track.artist)}`}
                    >
                      <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-neutral-200 dark:bg-neutral-800 flex-shrink-0">
                        <img
                          src={track.thumbnail}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                          {cleanSongTitle(track.title)}
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                          {cleanArtistName(track.artist)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500">
                          {track.durationFormatted || "3:30"}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePlaySong(track, trendingTracks);
                          }}
                          className={`w-7 h-7 rounded-full border flex items-center justify-center transition cursor-pointer ${
                            isPlayingThis
                              ? "bg-emerald-600 border-emerald-600 text-white"
                              : "bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 group-hover:border-neutral-300"
                          }`}
                          title={isPlayingThis ? "Pause" : "Play"}
                        >
                          {isPlayingThis ? (
                            <Pause className="w-3 h-3 fill-current" />
                          ) : (
                            <Play className="w-3 h-3 fill-current ml-0.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* ================= SECTION 2: 📁 YOUR PLAYLISTS (Exact Screenshot) ================= */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Library className="w-4 h-4" style={{ color: themeAccent }} />
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white tracking-wide">Your Playlists</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("playlists")}
                style={{ color: themeAccent }}
                className="text-xs font-bold flex items-center space-x-1 cursor-pointer hover:brightness-125"
              >
                <span>View All</span>
                <span>→</span>
              </button>
            </div>

            {/* Horizontal Playlist Cards matching Screenshot */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  onClick={() => setSelectedPlaylistId(pl.id)}
                  className="group p-3 rounded-xl bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-800/80 transition cursor-pointer flex flex-col justify-between shadow-xs dark:shadow-md relative hover:brightness-105"
                >
                  <div className="relative w-full aspect-square rounded-lg overflow-hidden bg-neutral-100 dark:bg-neutral-950 flex items-center justify-center mb-2 shadow-inner">
                    {pl.thumbnail ? (
                      <img
                        src={pl.thumbnail}
                        alt={pl.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                    ) : (
                      <div
                        className={`w-full h-full bg-gradient-to-br ${
                          pl.gradient || "from-purple-600 to-pink-600"
                        } flex items-center justify-center text-3xl`}
                      >
                        {pl.icon || "🎵"}
                      </div>
                    )}

                    {/* Play on hover */}
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                      <div className="w-8 h-8 rounded-full bg-white text-neutral-950 flex items-center justify-center shadow-lg">
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </div>
                    </div>

                    {/* Edit button on hover */}
                    {pl.isCustom && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPlaylistToEdit(pl);
                        }}
                        className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/75 hover:bg-black text-white/90 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition shadow-md z-10 cursor-pointer"
                        title="Edit playlist"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-bold text-neutral-900 dark:text-white truncate transition">
                      {pl.name}
                    </p>
                    <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {pl.id === "liked" ? likedTracks.length : (playlistTracksMap[pl.id]?.length ?? pl.songCount)} songs
                    </p>
                  </div>
                </div>
              ))}

              {/* + New Playlist Action Card */}
              <div
                onClick={() => setIsCreatePlaylistOpen(true)}
                className="p-3 rounded-xl border border-dashed hover:brightness-105 transition cursor-pointer flex flex-col items-center justify-center text-center group min-h-[140px]"
                style={{
                  borderColor: isDark ? `${themeAccent}60` : `${themeAccent}80`,
                  backgroundColor: isDark ? `${themeAccent}08` : `${themeAccent}12`,
                }}
              >
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center transition mb-2 shadow-sm"
                  style={{ backgroundColor: `${themeAccent}25`, color: themeAccent }}
                >
                  <Plus className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300 group-hover:text-neutral-900 dark:group-hover:text-white">
                  New Playlist
                </span>
              </div>
            </div>
          </div>

          {/* ================= SECTION 2.5: 📻 1-3 HOUR LONG MIXES & NON-STOP JUKEBOX (Dedicated Section) ================= */}
          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800/80 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center font-bold"
                  style={{ backgroundColor: `${themeAccent}20`, color: themeAccent }}
                >
                  <Radio className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-sm font-extrabold text-neutral-900 dark:text-white uppercase tracking-wider">
                      Non-Stop Jukebox & 1-3 Hr Mixes
                    </h3>
                    <span
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                      style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
                    >
                      Separated Section
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Continuous 1 to 3 hour sets & all-song jukeboxes — separated so single tracks stay clean
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveTab("mixes");
                  fetchCategoryTracks("long-mixes", 1, false);
                }}
                className="text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white flex items-center space-x-1 transition self-start sm:self-auto cursor-pointer"
              >
                <span>View All Mixes ({INITIAL_LONG_MIXES.length}+)</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Curated Preview Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
              {INITIAL_LONG_MIXES.slice(0, 4).map((mix) => {
                const isThisPlaying = currentTrack?.id === mix.id && isPlaying;
                return (
                  <div
                    key={mix.id}
                    onClick={() => handlePlaySong(mix, INITIAL_LONG_MIXES)}
                    className="group rounded-2xl bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-800/80 p-3 transition duration-200 cursor-pointer flex flex-col justify-between shadow-xs dark:shadow-md hover:shadow-lg"
                  >
                    <div className="space-y-2">
                      <div className="relative aspect-video rounded-xl overflow-hidden bg-neutral-950 shadow-md">
                        <img
                          src={mix.thumbnail}
                          alt={mix.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                        />
                        <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[9px] font-bold text-amber-400 flex items-center space-x-1 border border-amber-500/30">
                          <Radio className="w-2.5 h-2.5" />
                          <span>Non-Stop Set</span>
                        </div>
                        <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/85 backdrop-blur-md text-[10px] font-mono font-bold text-white flex items-center space-x-1">
                          <Clock className="w-2.5 h-2.5 text-neutral-400" />
                          <span>{mix.durationFormatted}</span>
                        </div>
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                          <div
                            className="w-9 h-9 rounded-full flex items-center justify-center shadow-xl"
                            style={{ backgroundColor: themeAccent, color: themeTextColor }}
                          >
                            {isThisPlaying ? (
                              <Pause className="w-4 h-4 fill-current" />
                            ) : (
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            )}
                          </div>
                        </div>
                      </div>

                      <div>
                        <h4 className="text-xs font-bold text-neutral-900 dark:text-white line-clamp-1 group-hover:underline">
                          {mix.title}
                        </h4>
                        <p className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                          {mix.artist}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePlaySong(mix, INITIAL_LONG_MIXES);
                      }}
                      style={{
                        backgroundColor: `${themeAccent}15`,
                        color: themeAccent,
                        borderColor: `${themeAccent}30`,
                      }}
                      className="mt-2.5 w-full py-1.5 rounded-xl border text-[11px] font-bold transition flex items-center justify-center space-x-1 hover:brightness-110"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Play Non-Stop</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ================= SECTION 3: ✨ ALL MUSIC RADIOS & ENDLESS STREAM (Always on Home) ================= */}
          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800/80 space-y-4">
            {/* Header with Title and Fresh Mix */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center space-x-2">
                <Sparkles className="w-4 h-4" style={{ color: themeAccent }} />
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white uppercase tracking-wider">
                  Music Radios & Categories
                </h3>
                <span
                  className="text-xs px-2 py-0.5 rounded-full font-bold border"
                  style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
                >
                  {allCategories.length} Mixes
                </span>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    fetchCategoryTracks(activeCategory, 1, false);
                    showToast("🎲 Mixed fresh songs!");
                  }}
                  style={{
                    color: themeAccent,
                    backgroundColor: `${themeAccent}15`,
                    borderColor: `${themeAccent}30`,
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center space-x-1.5 transition cursor-pointer hover:brightness-125"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Fresh Mix</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsAddingCategory((v) => !v)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-700 flex items-center space-x-1.5 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Add Filter</span>
                </button>
              </div>
            </div>

            {/* Inline Add Custom Category / Filter Form */}
            {isAddingCategory && (
              <div className="p-3 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-xl shadow-lg space-y-2 animate-in slide-in-from-top-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 flex items-center space-x-1.5">
                    <Tag className="w-3.5 h-3.5" style={{ color: themeAccent }} />
                    <span>Add Singer, Language, or Place</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAddingCategory(false)}
                    className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="e.g. Coldplay, Sid Sriram, Taylor Swift, Kerala Indie..."
                    className="flex-1 px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-1"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newCategoryName.trim()) {
                        const clean = newCategoryName.trim();
                        const id = clean.toLowerCase();
                        const newCat: MusicCategory = { id, name: clean, icon: "🎵", group: "custom" };
                        const updated = [newCat, ...customCategories];
                        setCustomCategories(updated);
                        if (typeof window !== "undefined") {
                          try {
                            localStorage.setItem("kaelixo_custom_music_tags", JSON.stringify(updated));
                          } catch {}
                        }
                        setActiveCategory(id);
                        setIsAddingCategory(false);
                        setNewCategoryName("");
                        showToast(`Added filter "${clean}"!`);
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newCategoryName.trim()) return;
                      const clean = newCategoryName.trim();
                      const id = clean.toLowerCase();
                      const newCat: MusicCategory = { id, name: clean, icon: "🎵", group: "custom" };
                      const updated = [newCat, ...customCategories];
                      setCustomCategories(updated);
                      if (typeof window !== "undefined") {
                        try {
                          localStorage.setItem("kaelixo_custom_music_tags", JSON.stringify(updated));
                        } catch {}
                      }
                      setActiveCategory(id);
                      setIsAddingCategory(false);
                      setNewCategoryName("");
                      showToast(`Added filter "${clean}"!`);
                    }}
                    style={{ backgroundColor: themeAccent, color: themeTextColor }}
                    className="px-3.5 py-1.5 text-xs font-bold rounded-lg transition hover:brightness-110"
                  >
                    Save
                  </button>
                </div>
              </div>
            )}

            {/* Scrollable Horizontal Pill Bar matching YouTube 1:1 */}
            <div className="flex items-center space-x-2 overflow-x-auto pb-2 scrollbar-none">
              {filteredCategories.map((cat) => {
                const isActive = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setActiveSearchTitle(null);
                      setActiveCategory(cat.id);
                    }}
                    style={
                      isActive
                        ? {
                            backgroundColor: themeAccent,
                            color: themeTextColor,
                            borderColor: themeAccent,
                          }
                        : undefined
                    }
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all duration-150 flex items-center space-x-1.5 flex-shrink-0 cursor-pointer shadow-xs border ${
                      isActive
                        ? "font-bold shadow-md scale-102"
                        : "bg-white hover:bg-neutral-100 text-neutral-800 hover:text-neutral-900 border-neutral-300 dark:bg-neutral-800/90 dark:hover:bg-neutral-700 dark:text-neutral-200 dark:hover:text-white dark:border-neutral-700/60"
                    }`}
                  >
                    <span>{cat.icon}</span>
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>

            {/* ENDLESS RECOMMENDATIONS GRID (YouTube 1:1 Parity) */}
            <div className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-neutral-800 dark:text-neutral-300 uppercase tracking-wider flex items-center space-x-1.5">
                  <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: themeAccent }} />
                  {activeSearchTitle ? (
                    <>
                      <span>Search Results: &quot;{activeSearchTitle}&quot;</span>
                      <span className="text-neutral-500 font-normal">({catalogTracks.length} songs)</span>
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        className="ml-2 px-2 py-0.5 rounded-lg bg-neutral-200 dark:bg-neutral-800 text-[10px] font-bold text-neutral-700 dark:text-neutral-200 hover:brightness-95 normal-case cursor-pointer"
                      >
                        ✕ Back to Feed
                      </button>
                    </>
                  ) : (
                    <>
                      <span>{allCategories.find((c) => c.id === activeCategory)?.name || activeCategory}</span>
                      {activeCategory === "for-you" && (
                        <span className="text-[11px] font-semibold normal-case text-emerald-600 dark:text-emerald-400">
                          ({getTopTasteForUser(userTaste).label})
                        </span>
                      )}
                      <span className="text-neutral-500 font-normal">• Endless Stream (Page {page})</span>
                    </>
                  )}
                </span>
                <span
                  className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border"
                  style={{ color: themeAccent, backgroundColor: `${themeAccent}15`, borderColor: `${themeAccent}30` }}
                >
                  ⚡ Auto-Loading on Scroll
                </span>
              </div>

              {/* YouTube-style 16:9 4-column Card Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
                {catalogTracks
                  .filter((t) => !hiddenTrackIds.includes(t.id))
                  .map((t, idx) => {
                    const isThisPlaying = currentTrack?.id === t.id && isPlaying;
                    return (
                      <YouTubeSongCard
                        key={`${t.id}-${idx}`}
                        track={t}
                        isThisPlaying={isThisPlaying}
                        isLiked={!!likedMap[t.id]}
                        onPlay={() => handlePlaySong(t, catalogTracks)}
                        onToggleLike={(e) => {
                          e.stopPropagation();
                          toggleLike(t);
                        }}
                        onAddToPlaylist={(e) => {
                          e.stopPropagation();
                          setSongToAddToPlaylist(t);
                        }}
                        onAddToQueue={(e) => {
                          e.stopPropagation();
                          addToQueue(t);
                          showToast(`Added to queue`);
                        }}
                        onHide={(e) => {
                          e.stopPropagation();
                          hideTrack(t.id);
                          showToast(`Hidden song from recommendations`);
                        }}
                        onShareToChat={() => setShareModalTrack(t)}
                      />
                    );
                  })}
              </div>

              {/* Infinite Scroll Auto-Load Sentinel */}
              <div ref={observerTargetRef} className="pt-6 pb-12 flex items-center justify-center">
                {isLoading && (
                  <div
                    className="flex items-center space-x-2 text-xs font-semibold py-3 animate-pulse"
                    style={{ color: themeAccent }}
                  >
                    <Loader2 className="w-4 h-4 animate-spin" style={{ color: themeAccent }} />
                    <span>Loading more songs endlessly from YouTube...</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 1: ADD SONG TO PLAYLIST ================= */}
      {songToAddToPlaylist && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700/80 rounded-2xl p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <div className="flex items-center space-x-2">
                <FolderPlus className="w-5 h-5" style={{ color: themeAccent }} />
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Add Song to Playlist</h3>
              </div>
              <button
                type="button"
                onClick={() => setSongToAddToPlaylist(null)}
                className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            {/* Target Song Info */}
            <div className="flex items-center space-x-3 p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700/60">
              <img
                src={songToAddToPlaylist.thumbnail}
                alt={songToAddToPlaylist.title}
                className="w-11 h-11 rounded-lg object-cover bg-neutral-100 dark:bg-neutral-950 flex-shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                  {cleanSongTitle(songToAddToPlaylist.title)}
                </p>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                  {cleanArtistName(songToAddToPlaylist.artist)}
                </p>
              </div>
            </div>

            {/* Playlists List */}
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1 scrollbar-thin">
              {playlists.map((pl) => {
                const list = pl.id === "liked" ? likedTracks : playlistTracksMap[pl.id] || [];
                const isInPlaylist = pl.id === "liked" ? !!likedMap[songToAddToPlaylist.id] : list.some((t) => t.id === songToAddToPlaylist.id);

                return (
                  <div
                    key={pl.id}
                    onClick={() => handleToggleSongInPlaylist(pl.id, songToAddToPlaylist)}
                    className="p-2.5 rounded-xl bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-800/40 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-700/50 flex items-center justify-between transition cursor-pointer"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg overflow-hidden flex items-center justify-center bg-neutral-100 dark:bg-neutral-900 text-lg flex-shrink-0">
                        {pl.thumbnail ? (
                          <img src={pl.thumbnail} alt={pl.name} className="w-full h-full object-cover" />
                        ) : (
                          <span>{pl.icon || "🎵"}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">{pl.name}</p>
                        <p className="text-[10px] text-neutral-500 dark:text-neutral-400">{list.length} songs</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      style={
                        isInPlaylist
                          ? undefined
                          : { backgroundColor: themeAccent, color: themeTextColor }
                      }
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1 ${
                        isInPlaylist
                          ? "bg-emerald-600/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40"
                          : "hover:brightness-110"
                      }`}
                    >
                      {isInPlaylist ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Added</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Bottom Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setIsCreatePlaylistOpen(true);
                }}
                style={{ color: themeAccent }}
                className="text-xs font-bold flex items-center space-x-1 cursor-pointer hover:brightness-125"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create New Playlist</span>
              </button>

              <button
                type="button"
                onClick={() => setSongToAddToPlaylist(null)}
                className="px-4 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-300 text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 2: CREATE PLAYLIST ================= */}
      {isCreatePlaylistOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <div className="flex items-center space-x-2">
                <FolderPlus className="w-5 h-5" style={{ color: themeAccent }} />
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Create New Playlist</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreatePlaylistOpen(false)}
                className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block mb-1">
                  Playlist Name
                </label>
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="e.g. Late Night Vibes, Gym Energy..."
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-1"
                  autoFocus
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block mb-1">
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={newPlaylistDesc}
                  onChange={(e) => setNewPlaylistDesc(e.target.value)}
                  placeholder="e.g. Best tracks for study & coding sessions"
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-1"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block mb-1">
                  Pick an Icon
                </label>
                <div className="flex items-center space-x-2">
                  {["🎵", "🔥", "🌴", "☕", "⚡", "🌙", "🎸", "💖", "🎧", "🚀"].map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setNewPlaylistIcon(emoji)}
                      style={
                        newPlaylistIcon === emoji
                          ? { backgroundColor: themeAccent, borderColor: themeAccent, color: themeTextColor }
                          : undefined
                      }
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm transition cursor-pointer border ${
                        newPlaylistIcon === emoji
                          ? "scale-110"
                          : "bg-neutral-100 hover:bg-neutral-200 border-neutral-300 text-neutral-800 dark:bg-neutral-800 dark:border-neutral-700 dark:hover:bg-neutral-700 dark:text-white"
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block mb-1">
                  Color Theme
                </label>
                <div className="flex items-center space-x-2">
                  {[
                    "from-purple-600 to-pink-600",
                    "from-blue-600 to-cyan-600",
                    "from-emerald-600 to-teal-600",
                    "from-amber-600 to-orange-600",
                    "from-rose-600 to-red-600",
                  ].map((grad) => (
                    <button
                      key={grad}
                      type="button"
                      onClick={() => setNewPlaylistColor(grad)}
                      className={`w-7 h-7 rounded-full bg-gradient-to-r ${grad} transition cursor-pointer ${
                        newPlaylistColor === grad ? "ring-2 ring-neutral-900 dark:ring-white scale-110" : ""
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => setIsCreatePlaylistOpen(false)}
                className="px-3.5 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreatePlaylist}
                disabled={!newPlaylistName.trim()}
                style={{
                  backgroundColor: themeAccent,
                  color: themeTextColor,
                  boxShadow: `0 4px 14px ${themeAccent}40`,
                }}
                className="px-4 py-1.5 rounded-xl disabled:opacity-50 text-xs font-bold transition shadow-md hover:brightness-110"
              >
                Create Playlist
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 3: IMPORT YOUTUBE ================= */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <div className="flex items-center space-x-2">
                <Download className="w-5 h-5 text-rose-500" />
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Import from Spotify or YouTube</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block mb-1">
                Spotify Playlist / Album Link or YouTube URL
              </label>
              <input
                type="text"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="https://open.spotify.com/playlist/... or YouTube link"
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                autoFocus
              />
              <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-1">
                Paste any Public Spotify Playlist link (imports up to 25 songs into a new playlist) or a YouTube video link.
              </p>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="px-3.5 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleImportYouTube}
                disabled={!importUrl.trim() || isImporting}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold transition flex items-center space-x-1.5"
              >
                {isImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>Import & Play</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share / Forward Song Modal (WhatsApp / Slack Parity as requested by user) */}
      <ShareSongModal
        isOpen={Boolean(shareModalTrack)}
        onClose={() => setShareModalTrack(null)}
        track={shareModalTrack}
        currentUser={currentUser}
        channels={channels}
        members={members}
        onSendToTarget={async (targetId, content) => {
          if (onSendMessageToTarget) {
            await onSendMessageToTarget(targetId, content);
          } else {
            onSendMessage(content);
          }
        }}
        onSelectChannel={onSelectChannel}
        onSelectDirectMessage={onSelectDirectMessage}
      />

      {/* Edit Playlist Details & Cover Modal */}
      <EditPlaylistModal
        isOpen={Boolean(playlistToEdit)}
        onClose={() => setPlaylistToEdit(null)}
        playlist={playlistToEdit}
        onSave={handleUpdatePlaylist}
        themeAccent={themeAccent}
        themeTextColor={themeTextColor}
      />

      {/* Full-Screen Spotify-Style Synced Lyrics Modal */}
      {isFullLyricsOpen && activeDisplayTrack && (
        <div
          onClick={() => setIsFullLyricsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-3 sm:p-6 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl h-[85vh] bg-neutral-900 border border-neutral-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col relative"
          >
            {/* Blurred Album Art Background */}
            <div
              className="absolute inset-0 bg-cover bg-center opacity-20 blur-2xl scale-110 pointer-events-none"
              style={{ backgroundImage: `url(${activeDisplayTrack.thumbnail})` }}
            />
            <div className="relative z-10 flex items-center justify-between p-4 sm:p-5 border-b border-white/10 bg-black/30 backdrop-blur-md">
              <div className="flex items-center space-x-3 min-w-0">
                <img
                  src={activeDisplayTrack.thumbnail}
                  alt={activeDisplayTrack.title}
                  className="w-11 h-11 rounded-xl object-cover shadow-md flex-shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                    {cleanSongTitle(activeDisplayTrack.title)}
                  </h3>
                  <p className="text-xs text-neutral-300 truncate">
                    {cleanArtistName(activeDisplayTrack.artist)}
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2">
                {lyricsLines.length > 0 && (
                  <div className="flex items-center space-x-1 bg-white/10 rounded-full px-2 py-1 text-[10px] font-bold text-white/90">
                    <button
                      type="button"
                      onClick={() => setLyricsOffset((prev) => Number((prev - 0.5).toFixed(1)))}
                      className="px-1.5 py-0.5 rounded hover:bg-white/20 cursor-pointer"
                      title="Delay lyrics (-0.5s)"
                    >
                      -
                    </button>
                    <span className="min-w-[44px] text-center font-mono">
                      {lyricsOffset >= 0 ? `+${lyricsOffset.toFixed(1)}s` : `${lyricsOffset.toFixed(1)}s`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLyricsOffset((prev) => Number((prev + 0.5).toFixed(1)))}
                      className="px-1.5 py-0.5 rounded hover:bg-white/20 cursor-pointer"
                      title="Advance lyrics (+0.5s)"
                    >
                      +
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => handlePlaySong(activeDisplayTrack)}
                  style={{ backgroundColor: themeAccent, color: themeTextColor }}
                  className="w-9 h-9 rounded-full flex items-center justify-center shadow-md hover:brightness-110 transition cursor-pointer"
                  title={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setIsFullLyricsOpen(false)}
                  className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                  title="Close Lyrics"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Lyrics Body */}
            <div className="relative z-10 flex-1 overflow-y-auto p-6 sm:p-8 space-y-4 scrollbar-thin">
              {isLyricsLoading ? (
                <div className="h-full flex flex-col items-center justify-center space-y-3 text-neutral-300">
                  <Loader2 className="w-8 h-8 animate-spin" style={{ color: themeAccent }} />
                  <p className="text-sm font-medium">Loading lyrics...</p>
                </div>
              ) : lyricsLines.length > 0 ? (
                <div className="space-y-3 pb-16">
                  {lyricsLines.map((line, idx) => {
                    const isActive = idx === activeLyricIndex;
                    const isPast = idx < activeLyricIndex;
                    return (
                      <button
                        key={`${line.time}-${idx}`}
                        ref={isActive ? activeLyricRef : undefined}
                        type="button"
                        onClick={() => seekTo(line.time)}
                        className={`block w-full text-left transition-all duration-300 cursor-pointer rounded-xl px-3 py-1.5 ${
                          isActive
                            ? "text-2xl sm:text-3xl font-black text-white scale-[1.01] bg-white/10"
                            : isPast
                            ? "text-lg sm:text-xl font-bold text-white/40 hover:text-white/80"
                            : "text-lg sm:text-xl font-bold text-white/65 hover:text-white"
                        }`}
                      >
                        {line.text}
                      </button>
                    );
                  })}
                </div>
              ) : plainLyrics ? (
                <pre className="whitespace-pre-wrap font-sans text-base sm:text-lg font-semibold text-white/90 leading-relaxed pb-12">
                  {plainLyrics}
                </pre>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-neutral-400">
                  <AlignLeft className="w-10 h-10 opacity-40" />
                  <p className="text-sm font-semibold text-neutral-200">No lyrics available for this song</p>
                  <p className="text-xs text-neutral-400">Try playing another track to view live synced lyrics.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
