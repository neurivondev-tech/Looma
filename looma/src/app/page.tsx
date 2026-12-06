"use client";
/* eslint-disable react-hooks/static-components */

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import MuxPlayer from "@mux/mux-player-react";
import type { MuxPlayerRefAttributes } from "@mux/mux-player-react";
const logoUrl = "/looma-hero.jpg";
import { Search, Bell, Upload, Menu, Home, Zap, Users, History, ListVideo, Clapperboard, Clock, ThumbsUp, Settings as SettingsIcon, ShieldCheck, Play, Heart, MessageCircle, Share2, Bookmark, Flag, X, Plus, TrendingUp, Pencil, Trash2, Check, Sun, Moon, ChevronRight, BadgeCheck, Sparkles, Compass, UserRound, LogOut, CircleCheck, Send, ListPlus, Filter, ChevronLeft, Info, Film, Tv, Cloud, LoaderCircle, Keyboard } from "lucide-react";
import { createClient as createAuthClient } from "@/lib/supabase/client";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";

const subscribeToHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydratedSnapshot = () => false;

type Video = { id:string; title:string; creator:string; handle:string; category:string; views:number; likes:number; duration:string; gradient:string; desc:string; creatorId?:string|null; mine?:boolean; localOnly?:boolean; recordId?:string|null; verified?:boolean; provider?:"mux"|"looma-engine"|null; engineVideoId?:string|null; playbackId?:string|null; muxAssetId?:string|null; thumbnailUrl?:string|null; thumbnailTime?:number; createdAt?:string; publishedAt?:string|null; status?:"pending"|"published"|"failed"; failureReason?:string };
type CommentT = { id:string; videoId:string; author:string; text:string; likes:number; time:string; parentCommentId?:string|null; recordId?:string|null };
type ToastT = { id:number; msg:string };
type ReportT = { id:string; videoTitle:string; reason:string; time:string };
type PlaybackEventType = "impression" | "play" | "progress" | "pause" | "complete" | "skip";
type Playlist = {id:string;name:string;ids:string[]};
type AccountResponse = {
  userId:string;
  profile:{user_id:string;username:string;display_name:string;bio:string};
  dark:boolean;
  likedVideoIds:string[];
  savedVideoIds:string[];
  followedCreatorIds:string[];
  historyIds:string[];
  playlists:Playlist[];
};

const GRADIENTS = [
  "linear-gradient(135deg,#5B3CC4,#E04D9E 55%,#FF8A3D)",
  "linear-gradient(135deg,#0EA5A0,#5B3CC4 55%,#1D1B2E)",
  "linear-gradient(135deg,#FF4D6D,#FFB84D)",
  "linear-gradient(135deg,#111827,#6A4AC8 60%,#22D3EE)",
  "linear-gradient(135deg,#2E7D32,#C6E265)",
  "linear-gradient(135deg,#FF7A18,#AF002D 60%,#1A0B2E)",
];
const CATS = ["All","Music","Gaming","Tech","Vlogs","Education","Sports","Comedy"];
const SEARCH_SUGGESTION_GROUPS = [
  { title:"Trending searches", note:"Curated ideas · not live trends", icon:TrendingUp, searches:["Football highlights","AI tools","Latest discoveries"] },
  { title:"Popular topics", note:"Explore a topic", icon:Compass, searches:["Technology","Music","Gaming"] },
  { title:"Recommended searches", note:"Curated, not personalized", icon:Sparkles, searches:["Tutorials","Documentaries","AI tools","Latest discoveries"] },
];
const REMOTE_KEY_ROWS = [
  ["1","2","3","4","5","6","7","8","9","0"],
  ["Q","W","E","R","T","Y","U","I","O","P"],
  ["A","S","D","F","G","H","J","K","L"],
  ["Z","X","C","V","B","N","M","BACKSPACE"],
  ["SPACE","CLEAR","DONE"],
] as const;
const MAX_THUMBNAIL_FILE_SIZE = 5 * 1024 * 1024;
const MAX_THUMBNAIL_DATA_URL_LENGTH = 700_000;
const DEVICE_VIDEOS_KEY = "looma_uploaded_videos";

function isVideo(value: unknown): value is Video {
  if (!value || typeof value !== "object") return false;
  const video = value as Record<string, unknown>;
  return typeof video.id === "string" &&
    typeof video.title === "string" &&
    typeof video.creator === "string" &&
    typeof video.category === "string" &&
    typeof video.gradient === "string" &&
    typeof video.desc === "string";
}

function isVideoCatalogueResponse(value: unknown): value is {videos:unknown[];uploads:unknown[]} {
  if(!value||typeof value!=="object"||Array.isArray(value)) return false;
  const response=value as Record<string,unknown>;
  return Array.isArray(response.videos)&&Array.isArray(response.uploads);
}

function isVideoResponse(value: unknown): value is {video:Video} {
  return Boolean(value&&typeof value==="object"&&!Array.isArray(value)&&
    "video" in value&&isVideo(value.video));
}

function isAccountResponse(value:unknown):value is AccountResponse {
  if(!value||typeof value!=="object"||Array.isArray(value)) return false;
  const account=value as Partial<AccountResponse>;
  return typeof account.userId==="string"&&
    Boolean(account.profile&&typeof account.profile.username==="string"&&typeof account.profile.display_name==="string")&&
    typeof account.dark==="boolean"&&
    Array.isArray(account.likedVideoIds)&&Array.isArray(account.savedVideoIds)&&
    Array.isArray(account.followedCreatorIds)&&Array.isArray(account.historyIds)&&Array.isArray(account.playlists);
}

function readDeviceVideos(userId:string): Video[] {
  const stored = window.localStorage.getItem(`${DEVICE_VIDEOS_KEY}:${userId}`);
  if (!stored) return [];
  const videos: unknown = JSON.parse(stored);
  if (!Array.isArray(videos)) throw new Error("Saved device videos are invalid");
  return videos.filter(isVideo);
}

function saveDeviceVideo(video: Video, userId:string): void {
  const videos = readDeviceVideos(userId).filter((saved) => saved.id !== video.id);
  window.localStorage.setItem(`${DEVICE_VIDEOS_KEY}:${userId}`, JSON.stringify([video, ...videos]));
}

function removeDeviceVideo(videoId:string,userId:string):void{
  const videos=readDeviceVideos(userId).filter(video=>video.id!==videoId);
  window.localStorage.setItem(`${DEVICE_VIDEOS_KEY}:${userId}`,JSON.stringify(videos));
}

async function optimizeThumbnail(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPG, PNG, or WebP thumbnail");
  }
  if (file.size > MAX_THUMBNAIL_FILE_SIZE) {
    throw new Error("Thumbnail must be smaller than 5 MB");
  }

  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / image.width, 720 / image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    image.close();
    throw new Error("Could not process this thumbnail");
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.82),
  );
  if (!blob) throw new Error("Could not process this thumbnail");

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read this thumbnail"));
    };
    reader.onerror = () => reject(new Error("Could not read this thumbnail"));
    reader.readAsDataURL(blob);
  });
  if (dataUrl.length > MAX_THUMBNAIL_DATA_URL_LENGTH) {
    throw new Error("Thumbnail is too detailed; choose a smaller image");
  }
  return dataUrl;
}

function uploadToMux(
  url: string,
  file: File,
  onProgress: (progress: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader(
      "Content-Type",
      file.type || "application/octet-stream",
    );
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    request.addEventListener("load", () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new Error(`Mux upload failed (${request.status})`));
    });
    request.addEventListener("error", () =>
      reject(new Error("Could not connect to Mux")),
    );
    request.addEventListener("abort", () =>
      reject(new Error("Mux upload was cancelled")),
    );
    request.send(file);
  });
}

async function uploadToEngine(
  videoId: string,
  file: File,
  onProgress: (progress: number) => void,
): Promise<{ engineVideoId: string; publishedAt: string }> {
  const videoType = file.type || "video/mp4";
  const base = `?videoId=${encodeURIComponent(videoId)}`;
  const initResponse = await fetch(`/api/engine/uploads/init${base}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileSizeBytes: file.size, contentType: videoType }),
  });
  const initPayload: unknown = await initResponse.json().catch(() => null);
  if (!initResponse.ok || !initPayload || typeof initPayload !== "object" || Array.isArray(initPayload)) {
    const message = initPayload && typeof initPayload === "object" && "error" in initPayload && typeof initPayload.error === "string"
      ? initPayload.error : `Could not initialize upload (${initResponse.status})`;
    throw new Error(message);
  }
  const session = initPayload as Record<string, unknown>;
  if (
    typeof session.uploadId !== "string" ||
    typeof session.chunkSizeBytes !== "number" ||
    !Number.isSafeInteger(session.chunkSizeBytes) || session.chunkSizeBytes < 1 ||
    typeof session.totalChunks !== "number" ||
    session.totalChunks !== Math.ceil(file.size / session.chunkSizeBytes)
  ) throw new Error("LOOMA returned invalid chunk upload details");

  const uploadId = session.uploadId;
  const chunkSize = session.chunkSizeBytes;
  const totalChunks = session.totalChunks;

  const sendChunk = (index: number, chunk: Blob): Promise<void> =>
    new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open("PUT", `/api/engine/uploads/${encodeURIComponent(uploadId)}/chunks/${index}${base}`);
      request.withCredentials = true;
      request.timeout = 3 * 60 * 1000;
      request.setRequestHeader("Content-Type", "application/octet-stream");
      request.upload.addEventListener("progress", event => {
        if (event.lengthComputable) {
          const sent = index * chunkSize + Math.min(event.loaded, chunk.size);
          onProgress(Math.min(99, Math.round((sent / file.size) * 100)));
        }
      });
      request.addEventListener("load", () => {
        if (request.status >= 200 && request.status < 300) resolve();
        else {
          let message = `Chunk ${index + 1} upload failed (${request.status})`;
          try {
            const payload = JSON.parse(request.responseText) as { error?: unknown };
            if (typeof payload.error === "string") message = payload.error;
          } catch { /* Keep the HTTP fallback message. */ }
          reject(new Error(message));
        }
      });
      request.addEventListener("error", () => reject(new Error("Could not connect while uploading a video chunk")));
      request.addEventListener("abort", () => reject(new Error("LOOMA Engine upload was cancelled")));
      request.addEventListener("timeout", () => reject(new Error("Video chunk upload timed out")));
      request.send(chunk);
    });

  try {
    for (let index = 0; index < totalChunks; index++) {
      const start = index * chunkSize;
      await sendChunk(index, file.slice(start, Math.min(start + chunkSize, file.size)));
    }
    onProgress(100);

    const completeResponse = await fetch(
      `/api/engine/uploads/${encodeURIComponent(uploadId)}/complete${base}`,
      { method: "POST", credentials: "same-origin" },
    );
    const result: unknown = await completeResponse.json().catch(() => null);
    if (
      !completeResponse.ok || !result || typeof result !== "object" || Array.isArray(result)
    ) {
      const message = result && typeof result === "object" && "error" in result && typeof result.error === "string"
        ? result.error : `LOOMA Engine completion failed (${completeResponse.status})`;
      throw new Error(message);
    }
    const payload = result as Record<string, unknown>;
    if (
      payload.status !== "published" || payload.videoId !== videoId ||
      payload.provider !== "looma-engine" || typeof payload.engineVideoId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.engineVideoId) ||
      typeof payload.publishedAt !== "string"
    ) throw new Error("LOOMA Engine returned an invalid publication result");
    return { engineVideoId: payload.engineVideoId, publishedAt: payload.publishedAt };
  } catch (error) {
    void fetch(`/api/engine/uploads/${encodeURIComponent(uploadId)}${base}`, {
      method: "DELETE", credentials: "same-origin", keepalive: true,
    }).catch(() => undefined);
    throw error;
  }
}

function videoPosterUrl(video: Video): string | undefined {
  if (/^data:image\/(?:jpeg|png|webp);base64,/.test(video.thumbnailUrl ?? "")) {
    return video.thumbnailUrl ?? undefined;
  }
  return video.playbackId ?
    `https://image.mux.com/${encodeURIComponent(video.playbackId)}/thumbnail.jpg?time=${video.thumbnailTime ?? 1}` :
    undefined;
}

function videoCoverStyle(video: Video): React.CSSProperties {
  const thumbnail = videoPosterUrl(video);
  return thumbnail ?
    {
      backgroundImage: `url("${thumbnail}")`,
      backgroundPosition: "center",
      backgroundSize: "cover",
    } :
    { background: video.gradient };
}
const SEED: Video[] = [
  {id:"v1",title:"Nairobi Street Food Tour — Smokies, Mutura & The Best Samosas",creator:"Wanjiru Eats",handle:"@wanjirueats",category:"Vlogs",views:842000,likes:52100,duration:"14:22",gradient:GRADIENTS[0],desc:"A flavour-packed walk through Nairobi’s busiest food streets, from early-morning chai to late-night grill spots.",verified:true},
  {id:"v2",title:"How I Built Looma in 30 Days",creator:"Looma Studio",handle:"@looma",category:"Tech",views:412000,likes:38900,duration:"18:04",gradient:GRADIENTS[3],desc:"The real build log: design, playback, creator tools and what we learned shipping Phase 1.",verified:true},
  {id:"v3",title:"Afrobeats Studio Session — Making a Hit From Scratch",creator:"KayBeats",handle:"@kaybeats",category:"Music",views:1200000,likes:98000,duration:"11:48",gradient:GRADIENTS[2],desc:"Drums, log-drum bounce, vocals and mixing — a full session condensed into eleven minutes."},
  {id:"v4",title:"Learn Swahili in 10 Minutes — Greetings That Actually Work",creator:"Lugha Lab",handle:"@lughalab",category:"Education",views:689000,likes:61200,duration:"10:01",gradient:GRADIENTS[4],desc:"Start with the greetings Kenyans use every day, plus pronunciation and polite replies.",verified:true},
  {id:"v5",title:"Harambee Stars: The Goals That Shook Kasarani",creator:"Pitch Side KE",handle:"@pitchsideke",category:"Sports",views:955000,likes:44200,duration:"09:36",gradient:GRADIENTS[5],desc:"The loudest nights at Kasarani, retold goal by goal with crowd sound and context."},
  {id:"v6",title:"My First 100K — The Honest Creator Numbers",creator:"Achieng Creates",handle:"@achiengcreates",category:"Vlogs",views:321000,likes:27800,duration:"16:12",gradient:GRADIENTS[1],desc:"Revenue, retention and the uploads that changed everything — no filters, just the spreadsheet."},
  {id:"v7",title:"Why Your Phone Battery Dies (And How To Fix It)",creator:"Tech Kwa Ground",handle:"@techkwaground",category:"Tech",views:1500000,likes:112000,duration:"12:45",gradient:GRADIENTS[3],desc:"Background apps, heat and charging habits explained in plain language."},
  {id:"v8",title:"Nairobi Matatu Culture: Sound, Colour & Hustle",creator:"City Lens",handle:"@citylens",category:"Comedy",views:578000,likes:49800,duration:"08:20",gradient:GRADIENTS[0],desc:"A love letter to the loudest art gallery on wheels — with the drivers who keep it moving."},
  {id:"v9",title:"FIFA 26 Career Mode — Building Gor Mahia Into Champions",creator:"GameYard",handle:"@gameyard",category:"Gaming",views:733000,likes:35400,duration:"22:10",gradient:GRADIENTS[2],desc:"Transfers, tactics and one very dramatic final. Career mode, Kenyan edition."},
  {id:"v10",title:"The Math Behind Afrobeats — Rhythm, Explained",creator:"Lugha Lab",handle:"@lughalab",category:"Education",views:298000,likes:24100,duration:"13:07",gradient:GRADIENTS[1],desc:"Polyrhythm without the jargon. Clap along and hear the pattern click."},
  {id:"v11",title:"Comedy: My Mum vs. My Wi-Fi Password",creator:"Otis Laughs",handle:"@otislaughs",category:"Comedy",views:2100000,likes:189000,duration:"06:42",gradient:GRADIENTS[5],desc:"Every Kenyan household has had this argument. Otis acts out all of it."},
  {id:"v12",title:"Training Like a Marathon Champion in Iten",creator:"Pitch Side KE",handle:"@pitchsideke",category:"Sports",views:466000,likes:31200,duration:"15:58",gradient:GRADIENTS[4],desc:"Sunrise runs, altitude and discipline — a week inside the world’s most famous running town."},
];
const INITIAL_COMMENTS: CommentT[] = [
  {id:"c1",videoId:"v1",author:"Muthoni",text:"The mutura segment had me hungry at midnight. Nairobi really is undefeated.",likes:214,time:"2h ago"},
  {id:"c2",videoId:"v1",author:"Daniel K.",text:"Please do a Mombasa food tour next — I will be first in line.",likes:96,time:"1h ago"},
  {id:"c3",videoId:"v2",author:"Achieng Creates",text:"The transparency in this build log is exactly why I joined Looma.",likes:342,time:"4h ago"},
  {id:"c4",videoId:"v3",author:"KayBeats Fan",text:"That log-drum pattern at 4:12 is stuck in my head. Instant replay.",likes:158,time:"3h ago"},
];

async function requestAccountApi(body?:Record<string,unknown>):Promise<unknown>{
  const response=await fetch("/api/account",{
    method:body?"POST":"GET",
    credentials:"same-origin",
    signal:AbortSignal.timeout(15000),
    ...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{}),
  });
  let result:unknown;
  try{result=await response.json();}
  catch{throw new Error(`Account service returned an invalid response (${response.status})`);}
  if(!response.ok){
    const message=result&&typeof result==="object"&&"error" in result&&typeof result.error==="string"
      ?result.error:`Account service request failed (${response.status})`;
    throw new Error(message);
  }
  return result;
}

async function requestComments(videoId:string,body?:Record<string,unknown>):Promise<unknown>{
  const response=await fetch(body?"/api/comments":`/api/comments?videoId=${encodeURIComponent(videoId)}`,{
    method:body?"POST":"GET",
    credentials:"same-origin",
    ...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{}),
  });
  let result:unknown;
  try{result=await response.json();}
  catch{throw new Error(`Comment service returned an invalid response (${response.status})`);}
  if(!response.ok){
    const message=result&&typeof result==="object"&&"error" in result&&typeof result.error==="string"
      ?result.error:`Comment service request failed (${response.status})`;
    throw new Error(message);
  }
  return result;
}

async function requestVideoApi(method:"GET"|"POST"|"PATCH"|"DELETE", body?:Record<string,unknown>){
  const response=await fetch("/api/videos",{
    method,
    credentials:"same-origin",
    ...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{}),
  });
  let result:unknown;
  try{
    result=await response.json();
  }catch{
    throw new Error(`Video service returned an invalid response (${response.status})`);
  }
  if(!response.ok){
    const message=result&&typeof result==="object"&&"error" in result&&typeof result.error==="string"
      ?result.error
      :`Video service request failed (${response.status})`;
    throw new Error(message);
  }
  return result;
}
function fmt(n:number){ if(n>=1000000) return (n/1000000).toFixed(1).replace(/\.0$/,"")+"M"; if(n>=1000) return (n/1000).toFixed(1).replace(/\.0$/,"")+"K"; return String(n); }
function formatPublicationTime(timestamp:string, now=new Date()):string|null{
  const publishedAt=new Date(timestamp);
  if(!Number.isFinite(publishedAt.getTime())) return null;

  const elapsed=now.getTime()-publishedAt.getTime();
  if(elapsed<60_000) return "Just now";
  if(elapsed<60*60_000){
    const minutes=Math.floor(elapsed/60_000);
    return `${minutes} minute${minutes===1?"":"s"} ago`;
  }
  const publishedDay=new Date(publishedAt.getFullYear(),publishedAt.getMonth(),publishedAt.getDate());
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const calendarDays=Math.round((today.getTime()-publishedDay.getTime())/(24*60*60_000));
  if(calendarDays===1) return "Yesterday";
  if(elapsed<24*60*60_000){
    const hours=Math.floor(elapsed/(60*60_000));
    return `${hours} hour${hours===1?"":"s"} ago`;
  }

  if(elapsed<=7*24*60*60_000){
    const days=Math.floor(elapsed/(24*60*60_000));
    return `${days} day${days===1?"":"s"} ago`;
  }
  return publishedAt.toLocaleDateString();
}
function PublishedTime({video}:{video:Video}){
  const timestamp=[video.publishedAt,video.createdAt].find(
    (value):value is string=>typeof value==="string"&&Number.isFinite(Date.parse(value)),
  )??null;
  const [label,setLabel]=useState<string|null>(null);

  useEffect(()=>{
    if(!timestamp) return;
    const update=()=>setLabel(formatPublicationTime(timestamp));
    const initialUpdate=window.setTimeout(update,0);
    const timer=window.setInterval(update,60_000);
    return ()=>{
      window.clearTimeout(initialUpdate);
      window.clearInterval(timer);
    };
  },[timestamp]);

  if(!timestamp) return <span className="text-xs text-[var(--muted)]">Date unavailable</span>;
  return <time dateTime={timestamp} className="text-xs text-[var(--muted)]">{label??"Published"}</time>;
}
function parseDurationSeconds(duration:string):number|null{
  const parts=duration.split(":").map(Number);
  if(!parts.length || parts.some(part=>!Number.isFinite(part) || part<0)) return null;
  return parts.reduce((total,part)=>total*60+part,0);
}
function initials(name:string){ return name.split(" ").map(p=>p[0]).slice(0,2).join("").toUpperCase(); }
function makeId(prefix:string){ return `${prefix}${crypto.randomUUID()}`; }
const recordedRecommendationImpressions = new Set<string>();
const pendingRecommendationImpressions = new Set<string>();
function TrackedMuxPlayer({video,sourceShelf,onViewCount}:{video:Video;sourceShelf:string|null;onViewCount:(views:number)=>void}){
  const playerRef=useRef<MuxPlayerRefAttributes|null>(null);
  const authClientRef=useRef<ReturnType<typeof createAuthClient>|null>(null);
  const eventQueueRef=useRef<Promise<void>>(Promise.resolve());
  const progressTimerRef=useRef<ReturnType<typeof setInterval>|null>(null);
  const trackerRef=useRef({
    isPlaying:false,
    isSeeking:false,
    isBuffering:false,
    hasPlaySincePause:false,
    hasCompleted:false,
    lastPosition:null as number|null,
    lastUpdateAt:null as number|null,
    watchedSinceLastEvent:0,
  });

  function setPlaybackBaseline(){
    const player=playerRef.current;
    const tracker=trackerRef.current;
    tracker.lastPosition=player?.currentTime ?? null;
    tracker.lastUpdateAt=performance.now();
  }

  function clearProgressTimer(){
    if(progressTimerRef.current!==null){
      clearInterval(progressTimerRef.current);
      progressTimerRef.current=null;
    }
  }

  function enqueueEvent(eventType:PlaybackEventType){
    const player=playerRef.current;
    const tracker=trackerRef.current;
    const playerDuration=player?.duration;
    const durationSeconds=typeof playerDuration==="number" && Number.isFinite(playerDuration) && playerDuration>0
      ? playerDuration
      : parseDurationSeconds(video.duration);
    const currentPosition=player?.currentTime ?? 0;
    const playbackPositionSeconds=eventType==="complete" && durationSeconds!==null
      ? durationSeconds
      : Math.max(0,currentPosition);
    const completionRatio=eventType==="complete"
      ? 1
      : durationSeconds
        ? Math.min(1,Math.max(0,playbackPositionSeconds/durationSeconds))
        : 0;
    const payload={
      eventType,
      videoId:video.id,
      catalogueRecordId:video.recordId??video.id,
      playbackPositionSeconds,
      watchedSeconds:Math.round(tracker.watchedSinceLastEvent*1000)/1000,
      durationSeconds,
      completionRatio,
      recommendationSourceShelf:sourceShelf,
    };
    tracker.watchedSinceLastEvent=0;

    eventQueueRef.current=eventQueueRef.current.then(async()=>{
      const authClient=authClientRef.current ?? (authClientRef.current=createAuthClient());
      const {data,error}=await authClient.auth.getSession();
      if(error) throw error;
      if(!data.session) return;

      const response=await fetch("/api/looma/video-events",{
        method:"POST",
        credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify(payload),
        signal:AbortSignal.timeout(8000),
      });
      if(response.status===401) return;
      if(!response.ok) throw new Error(`Playback tracking failed (${response.status})`);
      if(response.status!==204){
        const result:unknown=await response.json();
        if(
          result &&
          typeof result==="object" &&
          !Array.isArray(result) &&
          "viewCount" in result &&
          typeof result.viewCount==="number" &&
          Number.isSafeInteger(result.viewCount) &&
          result.viewCount>=0
        ){
          onViewCount(result.viewCount);
        }
      }
    }).catch(error=>{
      console.warn("Could not save LOOMA playback activity",error);
    });
  }

  function startProgressTimer(){
    if(progressTimerRef.current!==null) return;
    progressTimerRef.current=setInterval(()=>{
      const tracker=trackerRef.current;
      if(tracker.isPlaying && !tracker.isSeeking && !tracker.isBuffering && tracker.watchedSinceLastEvent>0){
        enqueueEvent("progress");
      }
    },15000);
  }

  function handlePlay(){
    const tracker=trackerRef.current;
    if(!tracker.isPlaying){
      tracker.isPlaying=true;
      tracker.isBuffering=false;
      if(tracker.hasCompleted){
        tracker.hasCompleted=false;
        tracker.hasPlaySincePause=false;
      }
      if(!tracker.hasPlaySincePause){
        tracker.hasPlaySincePause=true;
        enqueueEvent("play");
      }
      setPlaybackBaseline();
    }
    if(!tracker.isSeeking && !tracker.isBuffering) startProgressTimer();
  }

  function handlePlaying(){
    const tracker=trackerRef.current;
    tracker.isBuffering=false;
    if(!tracker.isPlaying) handlePlay();
    setPlaybackBaseline();
    if(!tracker.isSeeking) startProgressTimer();
  }

  function handleTimeUpdate(){
    const player=playerRef.current;
    const tracker=trackerRef.current;
    if(!player || !tracker.isPlaying || tracker.isSeeking || tracker.isBuffering) return;

    const now=performance.now();
    const position=player.currentTime;
    if(tracker.lastPosition!==null && tracker.lastUpdateAt!==null){
      const mediaAdvance=position-tracker.lastPosition;
      const elapsedSeconds=Math.max(0,(now-tracker.lastUpdateAt)/1000);
      const expectedMaximum=elapsedSeconds*Math.max(0,player.playbackRate)+1;

      // Discard discontinuous jumps so seeking does not count as watched time.
      if(mediaAdvance>0 && mediaAdvance<=expectedMaximum){
        tracker.watchedSinceLastEvent+=mediaAdvance;
      }
    }
    tracker.lastPosition=position;
    tracker.lastUpdateAt=now;
  }

  function handlePause(){
    const tracker=trackerRef.current;
    if(!tracker.isPlaying || tracker.hasCompleted) return;
    handleTimeUpdate();
    tracker.isPlaying=false;
    tracker.isSeeking=false;
    tracker.isBuffering=false;
    tracker.hasPlaySincePause=false;
    tracker.lastPosition=null;
    tracker.lastUpdateAt=null;
    clearProgressTimer();
    enqueueEvent("pause");
  }

  function handleEnded(){
    const tracker=trackerRef.current;
    if(tracker.hasCompleted) return;
    handleTimeUpdate();
    tracker.hasCompleted=true;
    tracker.isPlaying=false;
    tracker.isSeeking=false;
    tracker.isBuffering=false;
    tracker.lastPosition=null;
    tracker.lastUpdateAt=null;
    clearProgressTimer();
    enqueueEvent("complete");
  }

  useEffect(()=>()=>clearProgressTimer(),[]);

  return <MuxPlayer
    ref={playerRef}
    playbackId={video.playbackId ?? undefined}
    poster={videoPosterUrl(video)}
    streamType="on-demand"
    autoPlay
    defaultHiddenCaptions={false}
    primaryColor="#A78BFA"
    className="h-full w-full looma-caption-player"
    onPlay={handlePlay}
    onPlaying={handlePlaying}
    onTimeUpdate={handleTimeUpdate}
    onPause={handlePause}
    onSeeking={()=>{
      const tracker=trackerRef.current;
      tracker.isSeeking=true;
      tracker.lastPosition=null;
      tracker.lastUpdateAt=null;
      clearProgressTimer();
    }}
    onSeeked={()=>{
      const tracker=trackerRef.current;
      tracker.isSeeking=false;
      setPlaybackBaseline();
      if(tracker.isPlaying && !tracker.isBuffering) startProgressTimer();
    }}
    onWaiting={()=>{
      const tracker=trackerRef.current;
      tracker.isBuffering=true;
      tracker.lastPosition=null;
      tracker.lastUpdateAt=null;
      clearProgressTimer();
    }}
    onEnded={handleEnded}
  />;
}

function TrackedEnginePlayer({video,sourceShelf,onViewCount}:{video:Video;sourceShelf:string|null;onViewCount:(views:number)=>void}){
  const playerRef=useRef<HTMLVideoElement|null>(null);
  const eventQueueRef=useRef<Promise<void>>(Promise.resolve());
  const progressTimerRef=useRef<ReturnType<typeof setInterval>|null>(null);
  const [playbackError,setPlaybackError]=useState("");
  const trackerRef=useRef({
    isPlaying:false,
    isSeeking:false,
    isBuffering:false,
    hasPlaySincePause:false,
    hasCompleted:false,
    lastPosition:null as number|null,
    lastUpdateAt:null as number|null,
    watchedSinceLastEvent:0,
  });

  function setPlaybackBaseline(){
    const player=playerRef.current;
    const tracker=trackerRef.current;
    tracker.lastPosition=player?.currentTime ?? null;
    tracker.lastUpdateAt=performance.now();
  }

  function clearProgressTimer(){
    if(progressTimerRef.current!==null){
      clearInterval(progressTimerRef.current);
      progressTimerRef.current=null;
    }
  }

  function enqueueEvent(eventType:PlaybackEventType){
    const player=playerRef.current;
    const tracker=trackerRef.current;
    const playerDuration=player?.duration;
    const durationSeconds=typeof playerDuration==="number" && Number.isFinite(playerDuration) && playerDuration>0
      ? playerDuration
      : parseDurationSeconds(video.duration);
    const currentPosition=player?.currentTime ?? 0;
    const playbackPositionSeconds=eventType==="complete" && durationSeconds!==null
      ? durationSeconds
      : Math.max(0,currentPosition);
    const completionRatio=eventType==="complete"
      ? 1
      : durationSeconds
        ? Math.min(1,Math.max(0,playbackPositionSeconds/durationSeconds))
        : 0;
    const payload={
      eventType,
      videoId:video.id,
      catalogueRecordId:video.recordId??video.id,
      playbackPositionSeconds,
      watchedSeconds:Math.round(tracker.watchedSinceLastEvent*1000)/1000,
      durationSeconds,
      completionRatio,
      recommendationSourceShelf:sourceShelf,
    };
    tracker.watchedSinceLastEvent=0;

    eventQueueRef.current=eventQueueRef.current.then(async()=>{
      const authClient=createAuthClient();
      const {data,error}=await authClient.auth.getSession();
      if(error) throw error;
      if(!data.session) return;

      const response=await fetch("/api/looma/video-events",{
        method:"POST",
        credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify(payload),
        signal:AbortSignal.timeout(8000),
      });
      if(response.status===401) return;
      if(!response.ok) throw new Error(`Playback tracking failed (${response.status})`);
      if(response.status!==204){
        const result:unknown=await response.json();
        if(result && typeof result==="object" && !Array.isArray(result) &&
          "viewCount" in result && typeof result.viewCount==="number" &&
          Number.isSafeInteger(result.viewCount) && result.viewCount>=0){
          onViewCount(result.viewCount);
        }
      }
    }).catch(error=>console.warn("Could not save LOOMA playback activity",error));
  }

  function startProgressTimer(){
    if(progressTimerRef.current!==null) return;
    progressTimerRef.current=setInterval(()=>{
      const tracker=trackerRef.current;
      if(tracker.isPlaying && !tracker.isSeeking && !tracker.isBuffering && tracker.watchedSinceLastEvent>0){
        enqueueEvent("progress");
      }
    },15000);
  }

  function handlePlay(){
    const tracker=trackerRef.current;
    if(!tracker.isPlaying){
      tracker.isPlaying=true;
      tracker.isBuffering=false;
      if(tracker.hasCompleted){tracker.hasCompleted=false;tracker.hasPlaySincePause=false;}
      if(!tracker.hasPlaySincePause){tracker.hasPlaySincePause=true;enqueueEvent("play");}
      setPlaybackBaseline();
    }
    if(!tracker.isSeeking && !tracker.isBuffering) startProgressTimer();
  }

  function handlePlaying(){
    const tracker=trackerRef.current;
    tracker.isBuffering=false;
    if(!tracker.isPlaying) handlePlay();
    setPlaybackBaseline();
    if(!tracker.isSeeking) startProgressTimer();
  }

  function handleTimeUpdate(){
    const player=playerRef.current;
    const tracker=trackerRef.current;
    if(!player || !tracker.isPlaying || tracker.isSeeking || tracker.isBuffering) return;
    const now=performance.now();
    const position=player.currentTime;
    if(tracker.lastPosition!==null && tracker.lastUpdateAt!==null){
      const mediaAdvance=position-tracker.lastPosition;
      const elapsedSeconds=Math.max(0,(now-tracker.lastUpdateAt)/1000);
      const expectedMaximum=elapsedSeconds*Math.max(0,player.playbackRate)+1;
      if(mediaAdvance>0 && mediaAdvance<=expectedMaximum) tracker.watchedSinceLastEvent+=mediaAdvance;
    }
    tracker.lastPosition=position;
    tracker.lastUpdateAt=now;
  }

  function handlePause(){
    const tracker=trackerRef.current;
    if(!tracker.isPlaying || tracker.hasCompleted) return;
    handleTimeUpdate();
    tracker.isPlaying=false;
    tracker.isSeeking=false;
    tracker.isBuffering=false;
    tracker.hasPlaySincePause=false;
    tracker.lastPosition=null;
    tracker.lastUpdateAt=null;
    clearProgressTimer();
    enqueueEvent("pause");
  }

  function handleEnded(){
    const tracker=trackerRef.current;
    if(tracker.hasCompleted) return;
    handleTimeUpdate();
    tracker.hasCompleted=true;
    tracker.isPlaying=false;
    tracker.isSeeking=false;
    tracker.isBuffering=false;
    tracker.lastPosition=null;
    tracker.lastUpdateAt=null;
    clearProgressTimer();
    enqueueEvent("complete");
  }

  useEffect(()=>{
    const media=playerRef.current;
    if(!media || !video.recordId || video.provider!=="looma-engine"){
      setPlaybackError("This LOOMA Engine video is not available.");
      return;
    }
    const activeMedia=media;

    let hls:import("hls.js").default|null=null;
    let disposed=false;
    const controller=new AbortController();
    const playbackPath=`/api/engine/hls/${encodeURIComponent(video.recordId)}/index.m3u8`;

    async function loadPlayback(){
      try{
        const response=await fetch(`/api/engine/playback/${encodeURIComponent(video.recordId!)}`,{
          credentials:"same-origin",
          cache:"no-store",
          signal:controller.signal,
        });
        const result:unknown=await response.json().catch(()=>null);
        if(!response.ok || !result || typeof result!=="object" || !("playlist" in result) || typeof result.playlist!=="string"){
          const message=result && typeof result==="object" && "error" in result && typeof result.error==="string"
            ? result.error
            : "Could not authorize video playback";
          throw new Error(message);
        }
        const playlist=new URL(result.playlist,window.location.origin);
        if(playlist.origin!==window.location.origin || playlist.pathname!==playbackPath || !playlist.searchParams.has("token")){
          throw new Error("The playback service returned an invalid playlist URL");
        }
        if(disposed) return;

        if(activeMedia.canPlayType("application/vnd.apple.mpegurl")){
          activeMedia.src=playlist.toString();
          activeMedia.load();
          return;
        }

        const {default:Hls}=await import("hls.js");
        if(disposed) return;
        if(!Hls.isSupported()) throw new Error("This browser does not support HLS playback");
        hls=new Hls();
        hls.on(Hls.Events.MEDIA_ATTACHED,()=>hls?.loadSource(playlist.toString()));
        hls.on(Hls.Events.ERROR,(_event,data)=>{
          if(data.fatal) setPlaybackError("Video playback stopped unexpectedly. Please try again.");
        });
        hls.attachMedia(activeMedia);
      }catch(error){
        if(!disposed && !(error instanceof DOMException && error.name==="AbortError")){
          setPlaybackError(error instanceof Error?error.message:"Video playback is unavailable");
        }
      }
    }

    setPlaybackError("");
    void loadPlayback();
    return ()=>{
      disposed=true;
      controller.abort();
      hls?.destroy();
      media.pause();
      media.removeAttribute("src");
      media.load();
      clearProgressTimer();
    };
  },[video.recordId,video.provider]);

  useEffect(()=>()=>clearProgressTimer(),[]);

  return <>
    <video
      ref={playerRef}
      className="h-full w-full object-contain"
      controls
      autoPlay
      playsInline
      preload="metadata"
      poster={videoPosterUrl(video)}
      onPlay={handlePlay}
      onPlaying={handlePlaying}
      onTimeUpdate={handleTimeUpdate}
      onPause={handlePause}
      onSeeking={()=>{
        const tracker=trackerRef.current;
        tracker.isSeeking=true;
        tracker.lastPosition=null;
        tracker.lastUpdateAt=null;
        clearProgressTimer();
      }}
      onSeeked={()=>{
        const tracker=trackerRef.current;
        tracker.isSeeking=false;
        setPlaybackBaseline();
        if(tracker.isPlaying && !tracker.isBuffering) startProgressTimer();
      }}
      onWaiting={()=>{
        const tracker=trackerRef.current;
        tracker.isBuffering=true;
        tracker.lastPosition=null;
        tracker.lastUpdateAt=null;
        clearProgressTimer();
      }}
      onEnded={handleEnded}
    />
    {playbackError && <div role="alert" className="absolute inset-0 flex items-center justify-center bg-black/80 p-6 text-center text-sm font-semibold text-white">{playbackError}</div>}
  </>;
}

function playLoomaScrollCue(audioRef:{current:AudioContext|null}){
  if(typeof window==="undefined" || !window.AudioContext) return;
  const context=audioRef.current ?? new window.AudioContext();
  audioRef.current=context;
  const play=()=>{
    const now=context.currentTime;
    const oscillator=context.createOscillator();
    const gain=context.createGain();
    oscillator.type="triangle";
    oscillator.frequency.setValueAtTime(760,now);
    oscillator.frequency.exponentialRampToValueAtTime(480,now+0.075);
    gain.gain.setValueAtTime(0.0001,now);
    gain.gain.exponentialRampToValueAtTime(0.045,now+0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001,now+0.11);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
    oscillator.start(now);
    oscillator.stop(now+0.12);
  };
  if(context.state==="suspended"){
    void context.resume().then(play).catch(error=>console.warn("LOOMA scroll cue could not start",error));
  }else play();
}

export default function App(){
  const [view,setView]=useState("home");
  const [search,setSearch]=useState("");
  const [searchOpen,setSearchOpen]=useState(false);
  const [searchFocused,setSearchFocused]=useState(false);
  const [showRemoteKeyboard,setShowRemoteKeyboard]=useState(false);
  const [databaseSearchResults,setDatabaseSearchResults]=useState<Video[]|null>(null);
  const [searchLoading,setSearchLoading]=useState(false);
  const [searchError,setSearchError]=useState("");
  const [searchRequestQuery,setSearchRequestQuery]=useState("");
  const [cat,setCat]=useState("All");
  const [dark,setDark]=useState(true);
  const [sidebarOpen,setSidebarOpen]=useState(false);
  const [showUpload,setShowUpload]=useState(false);
  const [showNotif,setShowNotif]=useState(false);
  const hydrated=useSyncExternalStore(subscribeToHydration,getHydratedSnapshot,getServerHydratedSnapshot);
  const [showAvatar,setShowAvatar]=useState(false);
  const [showProfile,setShowProfile]=useState(false);
  const [videos,setVideos]=useState<Video[]>(SEED);
  const [comments,setComments]=useState<CommentT[]>(INITIAL_COMMENTS);
  const [catalogueReady,setCatalogueReady]=useState(false);
  const [recommendedVideoIds,setRecommendedVideoIds]=useState<string[]|null>(null);
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [playbackSourceShelf,setPlaybackSourceShelf]=useState<string|null>(null);
  const [liked,setLiked]=useState<Set<string>>(new Set());
  const [subs,setSubs]=useState<Set<string>>(new Set());
  const [watchLater,setWatchLater]=useState<Set<string>>(new Set());
  const [historyIds,setHistoryIds]=useState<string[]>([]);
  const [playlists,setPlaylists]=useState<Playlist[]>([]);
  const [profile,setProfile]=useState({displayName:"You — Creator", username:"you_on_looma", bio:"Creator on Looma. Nairobi stories, tech builds and good food."});
  const [profileSaved,setProfileSaved]=useState(false);
  const [notifications,setNotifications]=useState<{
    id:string;
    type:string;
    title:string;
    body:string;
    href:string;
    is_read:boolean;
    created_at:string;
  }[]>([]);
  const [unreadNotificationCount,setUnreadNotificationCount]=useState(0);
  const [reports,setReports]=useState<ReportT[]>([{id:"r1",videoTitle:"FIFA 26 Career Mode — Building Gor Mahia Into Champions",reason:"Misleading title",time:"Today"}]);
  const [toasts,setToasts]=useState<ToastT[]>([]);
  const [commentText,setCommentText]=useState("");
  const [replyingTo,setReplyingTo]=useState<CommentT|null>(null);
  const [expandedReplies,setExpandedReplies]=useState<Set<string>>(()=>new Set());
  const [showPlaylistPicker,setShowPlaylistPicker]=useState(false);
  const [newPlaylistName,setNewPlaylistName]=useState("");
  const [reportReason,setReportReason]=useState("Misleading title");
  const [showReport,setShowReport]=useState(false);
  const [shortIdx,setShortIdx]=useState(0);
  const [shortPlaying,setShortPlaying]=useState(true);
  const [shareText,setShareText]=useState("");
  const [shareUrl,setShareUrl]=useState("");
  const [showShare,setShowShare]=useState(false);
  const [uploadTitle,setUploadTitle]=useState("");
  const [uploadDesc,setUploadDesc]=useState("");
  const [uploadCat,setUploadCat]=useState("");
  const [uploadGrad,setUploadGrad]=useState(0);
  const [uploadStage,setUploadStage]=useState<"form"|"uploading"|"processing"|"pending"|"failed"|"done">("form");
  const [uploadMode,setUploadMode]=useState<"local"|"cloud">("cloud");
  const [uploadProvider,setUploadProvider]=useState<"mux"|"looma-engine">("mux");
  const [uploadFile,setUploadFile]=useState<File|null>(null);
  const [uploadThumbnail,setUploadThumbnail]=useState<string|null>(null);
  const [uploadQuality,setUploadQuality]=useState<"basic"|"plus"|"premium">("basic");
  const [uploadNormalizeAudio,setUploadNormalizeAudio]=useState(false);
  const [uploadThumbnailTime,setUploadThumbnailTime]=useState("1");
  const [uploadProgress,setUploadProgress]=useState(0);
  const [uploadError,setUploadError]=useState("");
  const [lastPublishedId,setLastPublishedId]=useState<string|null>(null);
  const [activeUploadId,setActiveUploadId]=useState<string|null>(null);
  const [pendingUploads,setPendingUploads]=useState<Video[]>([]);
  const [checkingUploadIds,setCheckingUploadIds]=useState<Set<string>>(new Set());
  const [editing,setEditing]=useState<Video|null>(null);
  const [editTitle,setEditTitle]=useState("");
  const [editDesc,setEditDesc]=useState("");
  const [editCategory,setEditCategory]=useState("");
  const [deletedIds,setDeletedIds]=useState<Set<string>>(new Set());
  const [backendNote,setBackendNote]=useState("");
  const [accountUserId,setAccountUserId]=useState<string|null>(null);
  const [authStatus,setAuthStatus]=useState<"initializing"|"ready"|"error">("initializing");
  const [settingsName,setSettingsName]=useState("You — Creator");
  const [settingsBio,setSettingsBio]=useState("Creator on Looma. Nairobi stories, tech builds and good food.");
  const [settingsHandle,setSettingsHandle]=useState("you_on_looma");
  const [heroIdx,setHeroIdx]=useState(0);
  const [heroPreviewId,setHeroPreviewId]=useState<string|null>(null);
  const [detail,setDetail]=useState<Video|null>(null);
  const headerRef=useRef<HTMLElement|null>(null);
  const searchPanelRef=useRef<HTMLDivElement|null>(null);
  const searchInputRef=useRef<HTMLInputElement|null>(null);
  const remoteKeyboardToggleRef=useRef<HTMLButtonElement|null>(null);
  const remoteKeyboardFirstKeyRef=useRef<HTMLButtonElement|null>(null);
  const remoteKeyboardKeyRefs=useRef<Array<Array<HTMLButtonElement|null>>>([]);
  const scrollCuePlayedRef=useRef(false);
  const scrollAudioRef=useRef<AudioContext|null>(null);
  const recommendationRequestRef=useRef(0);
  const lastRecommendationRequestKeyRef=useRef<string|null>(null);
  const toastId = useRef(1);
  useEffect(()=>{
    const header=headerRef.current;
    if(!header) return;

    const updateHeaderHeight=()=>{
      document.documentElement.style.setProperty(
        "--looma-header-height",
        `${header.getBoundingClientRect().height}px`,
      );
    };

    updateHeaderHeight();
    const observer=new ResizeObserver(updateHeaderHeight);
    observer.observe(header);

    return ()=>{
      observer.disconnect();
      document.documentElement.style.removeProperty("--looma-header-height");
    };
  },[]);
  useEffect(()=>{
    const handlePointerDown=(event:PointerEvent)=>{
      if(event.target instanceof Node&&!searchPanelRef.current?.contains(event.target)){
        setSearchFocused(false);
        setShowRemoteKeyboard(false);
      }
    };
    document.addEventListener("pointerdown",handlePointerDown);
    return ()=>document.removeEventListener("pointerdown",handlePointerDown);
  },[]);
  useEffect(()=>{
    if(showRemoteKeyboard) remoteKeyboardFirstKeyRef.current?.focus();
  },[showRemoteKeyboard]);

  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const requestedView=params.get("view");
    if(requestedView!=="studio"&&requestedView!=="settings") return;
    const frame=window.requestAnimationFrame(()=>{
      setView(requestedView);
      if(requestedView==="studio"&&params.get("upload")==="1") setShowUpload(true);
    });
    return ()=>window.cancelAnimationFrame(frame);
  },[]);

  useEffect(()=>{
    if(view!=="home"){scrollCuePlayedRef.current=false;return;}
    const handleScroll=()=>{
      if(window.scrollY>24 && !scrollCuePlayedRef.current){
        scrollCuePlayedRef.current=true;
        playLoomaScrollCue(scrollAudioRef);
      }else if(window.scrollY<=24){
        scrollCuePlayedRef.current=false;
      }
    };
    window.addEventListener("scroll",handleScroll,{passive:true});
    return ()=>window.removeEventListener("scroll",handleScroll);
  },[view]);

  useEffect(()=>{
    const auth=createAuthClient();
    let active=true;
    let initialized=false;
    let requestId=0;
    let authEventVersion=0;
    let currentUserId:string|null|undefined;
    const clearAccount=()=>{
      setAccountUserId(null);
      setNotifications([]);
      setUnreadNotificationCount(0);
      setLiked(new Set());
      setSubs(new Set());
      setWatchLater(new Set());
      setHistoryIds([]);
      setPlaylists([]);
      setProfile({displayName:"You — Creator",username:"you_on_looma",bio:""});
      setSettingsName("You — Creator");
      setSettingsHandle("you_on_looma");
      setSettingsBio("");
      setProfileSaved(false);
    };
    const resolveSession=async(session:Session|null)=>{
      if(!active)return;
      initialized=true;
      const userId=session?.user.id??null;
      if(currentUserId===userId){
        setAuthStatus("ready");
        return;
      }
      currentUserId=userId;
      const thisRequest=++requestId;
      setAuthStatus(userId?"initializing":"ready");
      setBackendNote("");
      setRecommendedVideoIds(null);
      clearAccount();
      if(!userId)return;

      try{
        const account=await requestAccountApi();
        if(!active||thisRequest!==requestId)return;
        if(!isAccountResponse(account)||account.userId!==userId) throw new Error("The server could not confirm this account session.");
        setAccountUserId(userId);
        setLiked(new Set(account.likedVideoIds));
        setSubs(new Set(account.followedCreatorIds));
        setWatchLater(new Set(account.savedVideoIds));
        setHistoryIds(account.historyIds);
        setPlaylists(account.playlists);
        setDark(account.dark);
        const nextProfile={displayName:account.profile.display_name,username:account.profile.username,bio:account.profile.bio};
        setProfile(nextProfile);
        setSettingsName(nextProfile.displayName);
        setSettingsBio(nextProfile.bio);
        setSettingsHandle(nextProfile.username);
        setProfileSaved(true);
      }catch(error){
        if(!active||thisRequest!==requestId)return;
        setBackendNote(error instanceof Error&&error.message.includes("401")
          ?"Your browser has a session, but the server could not verify it. Refresh once; if the issue continues, sign in again."
          :"Account data could not be loaded. Public videos remain available; try refreshing or signing in again.");
      }finally{
        if(active&&thisRequest===requestId)setAuthStatus("ready");
      }
    };
    const {data:{subscription}}=auth.auth.onAuthStateChange((event:AuthChangeEvent,session:Session|null)=>{
      if(event==="SIGNED_IN"||event==="SIGNED_OUT"||event==="USER_UPDATED"){
        authEventVersion++;
        void resolveSession(session);
      }
    });
    const initialEventVersion=authEventVersion;
    const timeout=window.setTimeout(()=>{
      if(active&&!initialized){
        setAuthStatus("error");
        setBackendNote("Authentication is taking longer than expected. Public videos are still available; refresh the page or sign in again.");
      }
    },10000);
    void auth.auth.getSession().then(({data,error}:{
      data:{session:Session|null};
      error:{name:string}|null;
    })=>{
      if(!active||authEventVersion!==initialEventVersion)return;
      if(error&&error.name!=="AuthSessionMissingError"){
        initialized=true;
        setAuthStatus("error");
        setBackendNote("LOOMA could not initialize your sign-in session. Public videos are still available; refresh the page or sign in again.");
        console.error("Could not initialize the LOOMA browser session",error);
        return;
      }
      void resolveSession(data.session);
    }).catch((error:unknown)=>{
      if(!active)return;
      initialized=true;
      setAuthStatus("error");
      setBackendNote("LOOMA could not initialize your sign-in session. Public videos are still available; refresh the page or sign in again.");
      console.error("Could not initialize the LOOMA browser session",error);
    });
    return ()=>{
      active=false;
      window.clearTimeout(timeout);
      subscription.unsubscribe();
      requestId++;
    };
  },[]);

  useEffect(()=>{
    if(!accountUserId){
      // Defer the reset so the effect does not synchronously cascade a render.
      queueMicrotask(() => {
        setNotifications([]);
        setUnreadNotificationCount(0);
      });
      return;
    }

    let cancelled=false;

    const loadNotifications=async()=>{
      try{
        const response=await fetch("/api/notifications",{credentials:"same-origin"});
        const result=await response.json();

        if(!response.ok) throw new Error(result.error||"Could not load notifications");
        if(cancelled) return;

        setNotifications(Array.isArray(result.notifications)?result.notifications:[]);
        setUnreadNotificationCount(
          typeof result.unreadCount==="number"?result.unreadCount:0
        );
      }catch(error){
        if(!cancelled){
          console.error("Could not load LOOMA notifications",error);
        }
      }
    };

    void loadNotifications();

    return ()=>{cancelled=true;};
  },[accountUserId,showNotif]);

  async function markNotificationRead(id:string){
    const notification=notifications.find(item=>item.id===id);
    if(!notification||notification.is_read) return;

    try{
      const response=await fetch("/api/notifications",{
        method:"PATCH",
        credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id}),
      });
      const result=await response.json();

      if(!response.ok) throw new Error(result.error||"Could not update notification");

      setNotifications(current=>current.map(item=>
        item.id===id?{...item,is_read:true}:item
      ));
      setUnreadNotificationCount(current=>Math.max(0,current-1));
    }catch(error){
      toast(error instanceof Error?error.message:"Could not update notification");
    }
  }

  async function markAllNotificationsRead(){
    if(unreadNotificationCount===0) return;

    try{
      const response=await fetch("/api/notifications",{
        method:"PATCH",
        credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({markAll:true}),
      });
      const result=await response.json();

      if(!response.ok) throw new Error(result.error||"Could not update notifications");

      setNotifications(current=>current.map(item=>({...item,is_read:true})));
      setUnreadNotificationCount(0);
      toast("All notifications marked read");
    }catch(error){
      toast(error instanceof Error?error.message:"Could not update notifications");
    }
  }

  const toast=(msg:string)=>{ const id=toastId.current++; setToasts(t=>[...t,{id,msg}]); setTimeout(()=>setToasts(t=>t.filter(x=>x.id!==id)),3200); };
  function playPreviewTone(){ try{ type AudioContextConstructor = typeof AudioContext & { webkitAudioContext?: typeof AudioContext }; const AudioContextClass = (window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as AudioContextConstructor | undefined; if(!AudioContextClass) return; const ctx=new AudioContextClass(); const osc=ctx.createOscillator(); const gain=ctx.createGain(); osc.connect(gain); gain.connect(ctx.destination); osc.type="sine"; osc.frequency.setValueAtTime(392, ctx.currentTime); osc.frequency.setValueAtTime(523.25, ctx.currentTime+0.18); osc.frequency.setValueAtTime(659.25, ctx.currentTime+0.36); gain.gain.setValueAtTime(0.0001, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime+0.05); gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime+0.65); osc.start(); osc.stop(ctx.currentTime+0.7); setTimeout(()=>{ try{ctx.close();}catch{} }, 800); }catch{} }
  const visibleVideos = useMemo(()=> videos.filter(v=>!deletedIds.has(v.id)&&v.status!=="pending"&&v.status!=="failed"),[videos,deletedIds]);
  useEffect(()=>{
    if(!catalogueReady) return;
    const openUrlVideo=()=>{
      const videoId=new URL(window.location.href).searchParams.get("v");
      if(!videoId) return;
      const video=visibleVideos.find(item=>item.id===videoId);
      if(video) {
        setSelectedId(video.id);
        setDetail(null);
        setView("watch");
      }
    };
    openUrlVideo();
    window.addEventListener("popstate",openUrlVideo);
    return ()=>window.removeEventListener("popstate",openUrlVideo);
  },[catalogueReady,visibleVideos]);
  const selected = visibleVideos.find(v=>v.id===selectedId) || visibleVideos[0];
  useEffect(()=>{
    const query=search.trim();
    let cancelled=false;
    const timer=window.setTimeout(async()=>{
      if(!query){
        setDatabaseSearchResults(null);
        setSearchLoading(false);
        setSearchError("");
        setSearchRequestQuery("");
        return;
      }

      setSearchRequestQuery(query);
      setSearchLoading(true);
      setSearchError("");
      try{
        const response=await fetch(`/api/search?q=${encodeURIComponent(query)}&limit=50`);
        const result=await response.json();

        if(!response.ok) throw new Error(result.error||"Search is temporarily unavailable.");

        if(!cancelled){
          setDatabaseSearchResults(Array.isArray(result.videos)?result.videos:[]);
        }
      }catch(error){
        if(!cancelled){
          setSearchError(error instanceof Error?error.message:"Search is temporarily unavailable.");
          setDatabaseSearchResults([]);
        }
      }finally{
        if(!cancelled) setSearchLoading(false);
      }
    },300);

    return ()=>{
      cancelled=true;
      window.clearTimeout(timer);
    };
  },[search]);

  const isSearchLoading=searchLoading||(Boolean(search.trim())&&searchRequestQuery!==search.trim());
  const filtered = useMemo(()=>{
    const source=search.trim()?databaseSearchResults??[]:visibleVideos;
    return source.filter(v=>cat==="All"||v.category===cat);
  },[visibleVideos,databaseSearchResults,search,cat]);
  const searchRecommendations=useMemo(()=>{
    const query=search.trim().toLowerCase();
    if(!query) return [];

    const queryWords=query.split(/\s+/).filter(Boolean);
    const catalogue=[...new Map([...visibleVideos,...(databaseSearchResults??[])].map(video=>[video.id,video])).values()];
    const candidates=[
      ...catalogue.flatMap(video=>[
        {term:video.title,detail:`${video.creator} · ${video.category}`},
        {term:video.creator,detail:"Creator"},
        {term:video.category,detail:"Topic"},
      ]),
      ...SEARCH_SUGGESTION_GROUPS.flatMap(group=>group.searches.map(term=>({term,detail:group.title}))),
    ];
    const scored=new Map<string,{term:string;detail:string;score:number}>();

    for(const candidate of candidates){
      const term=candidate.term.trim();
      const normalized=term.toLowerCase();
      if(!term||normalized===query) continue;

      const searchable=`${normalized} ${candidate.detail.toLowerCase()}`;
      const words=searchable.split(/[^a-z0-9]+/).filter(Boolean);
      let score=0;
      if(normalized.startsWith(query)) score=1000;
      else if(normalized.includes(query)) score=900-normalized.indexOf(query);
      else if(searchable.includes(query)) score=800-searchable.indexOf(query);
      else{
        const matchedWords=queryWords.filter(word=>words.some(candidateWord=>candidateWord.startsWith(word)||candidateWord.includes(word))).length;
        if(matchedWords===queryWords.length) score=700+matchedWords;
        else if(queryWords.length>1&&matchedWords>0) score=300+matchedWords;
      }

      if(!score) continue;
      const key=normalized;
      const existing=scored.get(key);
      if(!existing||score>existing.score) scored.set(key,{term,detail:candidate.detail,score});
    }

    return [...scored.values()].sort((a,b)=>b.score-a.score).slice(0,6);
  },[search,visibleVideos,databaseSearchResults]);
  const unread = unreadNotificationCount;
  const recommendationRequestBody = useMemo(()=>JSON.stringify({
    videos:visibleVideos.map(({id,category,creator,creatorId,views,likes})=>({id,category,creator,creatorId,views,likes})),
  }),[visibleVideos]);
  const recommendationRequestKey=useMemo(()=>JSON.stringify({
    userId:accountUserId,
    body:recommendationRequestBody,
    liked:[...liked].sort(),
    saved:[...watchLater].sort(),
    followed:[...subs].sort(),
    history:historyIds,
  }),[accountUserId,recommendationRequestBody,liked,watchLater,subs,historyIds]);

  useEffect(()=>{
    (async()=>{
      try{
        const result=await requestVideoApi("GET");
        if(!isVideoCatalogueResponse(result)) throw new Error("Video catalogue response was invalid");
        setVideos(prev=>{
          const byId=new Map(prev.map(video=>[video.id,video]));
          result.videos.filter(isVideo).forEach(video=>byId.set(video.id,video));
          return [...byId.values()];
        });
        setPendingUploads(current=>{
          const byId=new Map(current.map(video=>[video.recordId??video.id,video]));
          result.uploads.filter(isVideo).forEach(video=>byId.set(video.recordId??video.id,video));
          return [...byId.values()];
        });
      }catch(error){ setBackendNote(error instanceof Error?`Cloud-saved videos could not be loaded: ${error.message}`:"Cloud-saved videos could not be loaded."); }
      finally{setCatalogueReady(true);}
    })();
  },[]);

  useEffect(()=>{
    if(!accountUserId) return;
    void Promise.resolve()
      .then(()=>readDeviceVideos(accountUserId))
      .then(videos=>{
        const localVideos=videos.map(video=>({...video,status:video.status??"published" as const}));
        if(localVideos.length) setVideos(prev=>{const ids=new Set(prev.map(video=>video.id)); return [...prev,...localVideos.filter(video=>!ids.has(video.id))];});
      })
      .catch(error=>toast(error instanceof Error?error.message:"Saved device videos could not be loaded"));
  },[accountUserId]);

  const selectedCommentVideoId=selected?.recordId??null;
  useEffect(()=>{
    if(!selectedCommentVideoId) return;
    let active=true;
    requestComments(selectedCommentVideoId).then(result=>{
      if(!active||!result||typeof result!=="object"||!("comments" in result)||!Array.isArray(result.comments)) return;
      const loaded=result.comments.filter((item):item is CommentT=>
        Boolean(item&&typeof item==="object"&&"id" in item&&typeof item.id==="string"&&"videoId" in item&&
          typeof item.videoId==="string"&&"author" in item&&typeof item.author==="string"&&"text" in item&&
          typeof item.text==="string"&&"likes" in item&&typeof item.likes==="number"&&"time" in item&&typeof item.time==="string"&&
          (!("parentCommentId" in item)||item.parentCommentId===null||typeof item.parentCommentId==="string")),
      );
      setComments(current=>[...current.filter(comment=>comment.videoId!==selectedCommentVideoId),...loaded]);
    }).catch(error=>console.error("Could not load LOOMA comments",error));
    return ()=>{active=false;};
  },[selectedCommentVideoId]);

  useEffect(()=>{
    if(authStatus!=="ready" || !catalogueReady || !visibleVideos.length) return;
    if(lastRecommendationRequestKeyRef.current===recommendationRequestKey) return;
    const requestId=++recommendationRequestRef.current;
    const controller=new AbortController();
    let requestTimeout:number|undefined;
    let timedOut=false;
    const debounce=window.setTimeout(async()=>{
      lastRecommendationRequestKeyRef.current=recommendationRequestKey;
      requestTimeout=window.setTimeout(()=>{
        timedOut=true;
        controller.abort();
      },10000);
      try{
        const response=await fetch("/api/recommendations",{
          method:"POST",
          credentials:"same-origin",
          headers:{"Content-Type":"application/json"},
          body:recommendationRequestBody,
          signal:controller.signal,
        });
        if(!response.ok) throw new Error(`Recommendations unavailable (${response.status})`);
        const result:unknown=await response.json();
        if(
          !result ||
          typeof result!=="object" ||
          !("videoIds" in result) ||
          !Array.isArray(result.videoIds) ||
          result.videoIds.some(id=>typeof id!=="string")
        ){
          throw new Error("The recommendation response was invalid");
        }
        if(requestId===recommendationRequestRef.current){
          setRecommendedVideoIds(result.videoIds.length ? result.videoIds : null);
        }
      }catch(error){
        if(controller.signal.aborted && !timedOut) return;
        if(requestId===recommendationRequestRef.current){
          setRecommendedVideoIds(null);
          console.warn("LOOMA recommendations are using the local fallback",error);
        }
      }finally{
        if(requestTimeout!==undefined) window.clearTimeout(requestTimeout);
      }
    },250);
    return ()=>{
      window.clearTimeout(debounce);
      if(requestTimeout!==undefined) window.clearTimeout(requestTimeout);
      controller.abort();
    };
  },[authStatus,catalogueReady,visibleVideos.length,recommendationRequestBody,recommendationRequestKey]);

  function getPublicVideoUrl(videoId:string):string{
    const url=new URL(window.location.href);
    url.search="";
    url.hash="";
    url.searchParams.set("v",videoId);
    return url.toString();
  }

  function openVideo(v:Video,sourceShelf?:string){
    setPlaybackSourceShelf(sourceShelf ?? null);
    setDetail(null); setSelectedId(v.id); setView("watch"); setShowPlaylistPicker(false);
    window.history.pushState({videoId:v.id},"",getPublicVideoUrl(v.id));
    window.scrollTo({top:0});
  }
  async function toggleLike(id:string){
    if(!accountUserId){toast("Sign in to like videos");return;}
    const adding=!liked.has(id);
    try{await requestAccountApi({action:adding?"like":"unlike",videoId:id});}
    catch(error){toast(error instanceof Error?error.message:"Could not update likes");return;}
    setLiked(current=>{const next=new Set(current);if(adding) next.add(id); else next.delete(id);return next;});
    toast(adding?"Added to Liked Videos":"Removed from Liked Videos");
  }
  async function toggleSub(video:Video){
    if(!accountUserId){toast("Sign in to follow creators");return;}
    if(!video.creatorId){toast("This creator does not have a linked LOOMA account");return;}
    const adding=!subs.has(video.creatorId);
    try{await requestAccountApi({action:adding?"follow":"unfollow",creatorId:video.creatorId});}
    catch(error){toast(error instanceof Error?error.message:"Could not update follows");return;}
    setSubs(current=>{const next=new Set(current);if(adding) next.add(video.creatorId!); else next.delete(video.creatorId!);return next;});
     toast(adding?`Following ${video.creator}`:`Unfollowed ${video.creator}`);
  }
  async function toggleWatchLater(id:string){
    if(!accountUserId){toast("Sign in to save videos");return;}
    const adding=!watchLater.has(id);
    try{await requestAccountApi({action:adding?"save":"unsave",videoId:id});}
    catch(error){toast(error instanceof Error?error.message:"Could not update Watch Later");return;}
    setWatchLater(current=>{const next=new Set(current);if(adding) next.add(id); else next.delete(id);return next;});
    toast(adding?"Saved to Watch Later":"Removed from Watch Later");
  }
  function toggleCommentLike(id:string){ setComments(cs=>cs.map(c=> c.id===id ? {...c, likes:c.likes+1} : c)); }
  async function addComment(){
    if(!commentText.trim() || !selected) return;
    if(!accountUserId){toast("Sign in to comment");return;}
    if(!selected.recordId || selected.status!=="published"){
      toast("Comments are available on published videos");
      return;
    }
    const parent = replyingTo;
    try{
      const result=await requestComments(selected.recordId,{
        videoId:selected.recordId,
        text:commentText.trim(),
        parentCommentId:parent?.id??null,
      });
      if(!result||typeof result!=="object"||!("comment" in result)||!result.comment||typeof result.comment!=="object"||!("id" in result.comment)||typeof result.comment.id!=="string") throw new Error("Comment response was invalid");
      const comment=result.comment as CommentT;
      setComments(cs=>[comment,...cs.filter(item=>item.id!==comment.id)]);
      if(parent) setExpandedReplies(current=>new Set(current).add(parent.id));
      setCommentText("");
      setReplyingTo(null);
       toast(parent?"Reply posted":"Comment posted");
    }catch(error){toast(error instanceof Error?error.message:"Could not post comment");}
  }

  async function checkPendingUpload(upload:Video,updateModal=false):Promise<"pending"|"published"|"failed">{
    if(!upload.recordId) throw new Error("This upload has no saved record ID");
    const response=await fetch(`/api/mux/upload?videoId=${encodeURIComponent(upload.recordId)}`,{credentials:"same-origin"});
    let result:unknown;
    try{ result=await response.json(); }
    catch{ throw new Error(`Mux status check returned an invalid response (${response.status})`); }
    if(!response.ok){
      const message=result&&typeof result==="object"&&!Array.isArray(result)&&"error" in result&&typeof result.error==="string"
        ?result.error
        :`Mux status check failed (${response.status})`;
      throw new Error(message);
    }
    if(!result||typeof result!=="object"||Array.isArray(result)) throw new Error("Mux status response was invalid");
    const statusResult=result as Record<string,unknown>;
    if(statusResult.status==="published"){
      if(!isVideoResponse(result)) throw new Error("Published video response was invalid");
      const video=result.video;
      setVideos(current=>[video,...current.filter(item=>item.id!==video.id)]);
      setPendingUploads(current=>current.filter(item=>item.recordId!==upload.recordId));
      setLastPublishedId(video.id);
      setBackendNote("");
       if(updateModal) setUploadStage("done");
      return "published";
    }
    if(statusResult.status==="failed"){
      const failureReason=typeof statusResult.error==="string"?statusResult.error:"Mux could not process this upload";
      setPendingUploads(current=>current.map(item=>item.recordId===upload.recordId?{...item,status:"failed",failureReason}:item));
      if(updateModal){setUploadError(failureReason);setUploadStage("failed");}
      return "failed";
    }
    if(statusResult.status==="pending") return "pending";
    throw new Error("Mux returned an unsupported upload status");
  }

  async function failPendingUpload(upload:Video,message:string){
    let status:"pending"|"failed"="failed";
    let failureReason=message;
    try{
      await requestVideoApi("PATCH",{recordId:upload.recordId,status:"failed",failureReason:message});
    }catch(error){
      status="pending";
      failureReason=`${message} The upload record is still saved as pending because its status could not be updated${error instanceof Error?`: ${error.message}`:""}.`;
      console.error("Could not mark LOOMA upload as failed",error);
    }
    setPendingUploads(current=>current.map(item=>item.recordId===upload.recordId?{...item,status,failureReason}:item));
    setUploadError(failureReason);
    setUploadStage(status==="failed"?"failed":"pending");
  }

  async function publishVideo(){
    if(!uploadTitle.trim()){ toast("Add a title before publishing"); return; }
    if(!CATS.slice(1).includes(uploadCat)){ toast("Choose a video category before publishing"); return; }
    if(uploadMode==="cloud" && !uploadFile){ toast("Choose a video file to upload"); return; }
    const thumbnailTime=Number(uploadThumbnailTime);
    if(!Number.isFinite(thumbnailTime)||thumbnailTime<0||thumbnailTime>3600){ toast("Thumbnail frame must be between 0 and 3600 seconds"); return; }
    if(uploadMode==="local"){
      const localVideo:Video={
        id:makeId("local"),
        title:uploadTitle.trim(),
        creator:profile.displayName,
        handle:"@"+(profile.username||"you_on_looma"),
        creatorId:accountUserId,
        category:uploadCat,
        views:0,
        likes:0,
        duration:"04:32",
        gradient:GRADIENTS[uploadGrad],
        desc:uploadDesc.trim()||"Fresh from Looma Studio.",
        mine:true,
        localOnly:true,
        status:"published",
        thumbnailUrl:uploadThumbnail,
        thumbnailTime,
        createdAt:new Date().toISOString(),
      };
      if(!accountUserId){toast("Sign in to save creator uploads");return;}
      setUploadStage("processing");
      try{
        saveDeviceVideo(localVideo,accountUserId);
        setVideos(current=>[localVideo,...current.filter(video=>video.id!==localVideo.id)]);
        setLastPublishedId(localVideo.id);
        setUploadError("");
        setUploadStage("done");
        toast("Local preview saved on this device");
      }catch(error){
        const message=error instanceof Error?error.message:"Could not save this local preview";
        setUploadError(message);
        setUploadStage("failed");
        toast(message);
      }
      return;
    }
    setUploadStage("processing");
    setUploadProgress(0);
    setUploadError("");
    let pendingVideo:Video|null=null;
    try{
      const result=await requestVideoApi("POST",{
        status:"pending",
        video:{
          title:uploadTitle.trim(),
          creator:profile.displayName,
          handle:"@"+(profile.username||"you_on_looma"),
          category:uploadCat,
          duration:uploadMode==="cloud"?"00:00":"04:32",
          gradient:GRADIENTS[uploadGrad],
          desc:uploadDesc.trim()||"Fresh from Looma Studio.",
          thumbnailUrl:uploadThumbnail,
          thumbnailTime,
        },
      });
      if(!isVideoResponse(result)) throw new Error("Video persistence returned an invalid response");
      pendingVideo=result.video;
      setActiveUploadId(pendingVideo.id);

      setPendingUploads(current=>[pendingVideo!,...current.filter(video=>video.recordId!==pendingVideo!.recordId)]);
      setUploadStage("uploading");
      if(uploadProvider==="looma-engine"){
        const uploaded=await uploadToEngine(pendingVideo.recordId!,uploadFile!,progress=>{
          setUploadProgress(progress);
          if(progress>=100) setUploadStage("processing");
        });
        const fallbackVideo:Video={
          ...pendingVideo,
          provider:"looma-engine",
          engineVideoId:uploaded.engineVideoId,
          status:"published",
          publishedAt:uploaded.publishedAt,
        };
        let publishedVideo=fallbackVideo;
        try{
          const catalogue=await requestVideoApi("GET");
          if(isVideoCatalogueResponse(catalogue)){
            const persisted=catalogue.videos.filter(isVideo).find(video=>video.recordId===pendingVideo!.recordId);
            if(persisted) publishedVideo=persisted;
          }
        }catch(error){
          console.warn("Could not refresh the published Engine video",error);
        }
        setVideos(current=>[publishedVideo,...current.filter(video=>video.id!==publishedVideo.id)]);
        setPendingUploads(current=>current.filter(video=>video.recordId!==pendingVideo!.recordId));
        setLastPublishedId(publishedVideo.id);
        setBackendNote("");
        setUploadProgress(100);
        setUploadStage("done");
        toast("Video processed and published");
        return;
      }
      const createdResponse=await fetch("/api/mux/upload",{
        method:"POST",
        credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          videoId:pendingVideo.recordId,
          videoQuality:uploadQuality,
          normalizeAudio:uploadNormalizeAudio,
        }),
      });
      let created:unknown;
      try{created=await createdResponse.json();}
      catch{throw new Error(`Mux upload service returned an invalid response (${createdResponse.status})`);}
      if(!createdResponse.ok||!created||typeof created!=="object"||!("uploadUrl" in created)||typeof created.uploadUrl!=="string"){
        const message=created&&typeof created==="object"&&"error" in created&&typeof created.error==="string"?created.error:`Could not create Mux upload (${createdResponse.status})`;
        throw new Error(message);
      }

      await uploadToMux(created.uploadUrl,uploadFile!,setUploadProgress);
      setUploadProgress(100);
      setUploadStage("processing");
      let status:"pending"|"published"|"failed"="pending";
      try{
        for(let attempt=0;attempt<30;attempt++){
          status=await checkPendingUpload(pendingVideo,true);
          if(status==="published"){
            setBackendNote("");
            toast("Video published and saved");
            return;
          }
          if(status==="failed") return;
          if(attempt<29) await new Promise(resolve=>setTimeout(resolve,4000));
        }
      }catch(error){
        const message=error instanceof Error?error.message:"Could not check Mux processing status";
        setUploadError(`Your upload is saved as pending. Mux status could not be checked: ${message}`);
        setUploadStage("pending");
        toast("Upload saved as pending; check its status in Creator Studio");
        return;
      }
      setUploadError("Mux is still processing. Your upload record is saved and can be checked again in Creator Studio.");
      setUploadStage("pending");
      toast("Upload saved as pending; Mux is still processing");
    }catch(error){
      const message=error instanceof Error?error.message:"Video upload failed";
      if(pendingVideo && uploadProvider==="looma-engine"){
        try{
          const catalogue=await requestVideoApi("GET");
          if(isVideoCatalogueResponse(catalogue)){
            const published=catalogue.videos.filter(isVideo).find(video=>
              video.recordId===pendingVideo!.recordId && video.status==="published" &&
              video.provider==="looma-engine" && Boolean(video.engineVideoId),
            );
            if(published){
              setVideos(current=>[published,...current.filter(video=>video.id!==published.id)]);
              setPendingUploads(current=>current.filter(video=>video.recordId!==pendingVideo!.recordId));
              setLastPublishedId(published.id);
              setBackendNote("");
              setUploadProgress(100);
              setUploadStage("done");
              toast("Video processed and published");
              return;
            }
          }
        }catch(recoveryError){
          console.warn("Could not confirm Engine publication after upload error",recoveryError);
        }
      }
      if(pendingVideo){
        await failPendingUpload(pendingVideo,message);
      }else{
        setUploadError(message);
        setUploadStage("failed");
      }
      setBackendNote(message);
      toast(`Video was not published: ${message}`);
    }
  }
  function closeUpload(){
    setShowUpload(false); setUploadStage("form"); setUploadTitle(""); setUploadDesc(""); setUploadCat(""); setUploadMode("cloud"); setUploadProvider("mux"); setUploadFile(null); setUploadThumbnail(null); setUploadQuality("basic"); setUploadNormalizeAudio(false); setUploadThumbnailTime("1"); setUploadProgress(0); setUploadError(""); setLastPublishedId(null); setActiveUploadId(null);
  }
  function watchPublished(){
    const v = videos.find(x=>x.id===lastPublishedId);
    closeUpload();
    if(v?.localOnly){setView("studio");return;}
    if(v) openVideo(v); else setView("studio");
  }
  async function refreshPendingUpload(upload:Video,updateModal=false){
    const key=upload.recordId??upload.id;
    setCheckingUploadIds(current=>new Set(current).add(key));
    try{
      const status=await checkPendingUpload(upload,updateModal);
      if(status==="published") toast("Video is published and now in the catalogue");
      else if(status==="failed") toast("Mux upload failed; see its status in Creator Studio");
      else toast("Mux is still processing this upload");
    }catch(error){
      const message=error instanceof Error?error.message:"Could not check this upload";
      toast(message);
    }finally{
      setCheckingUploadIds(current=>{const next=new Set(current);next.delete(key);return next;});
    }
  }
  async function deleteVideo(v:Video){
    if(v.recordId){
      try{
        await requestVideoApi("DELETE",{recordId:v.recordId});
      }catch(error){
        toast(error instanceof Error?error.message:"Could not delete this video");
        return;
      }
    }else if(v.localOnly&&accountUserId){
      try{
        removeDeviceVideo(v.id,accountUserId);
      }catch(error){
        toast(error instanceof Error?error.message:"Could not delete this local preview");
        return;
      }
    }
    setDeletedIds(d=>new Set(d).add(v.id));
    setPendingUploads(current=>current.filter(upload=>upload.recordId!==v.recordId));
    toast("Video deleted");
  }
  async function saveEdit(){
    if(!editing) return;
    if(!editCategory.trim()){ toast("Choose a video category before saving"); return; }
    const updated={...editing, title:editTitle.trim()||editing.title, desc:editDesc.trim()||editing.desc, category:editCategory};
    if(editing.recordId){
      try{
        await requestVideoApi("PATCH",{recordId:editing.recordId,title:updated.title,desc:updated.desc,category:updated.category});
      }catch(error){
        toast(error instanceof Error?error.message:"Could not save video changes");
        return;
      }
    }else if(editing.localOnly&&accountUserId){
      try{
        saveDeviceVideo(updated,accountUserId);
      }catch(error){
        toast(error instanceof Error?error.message:"Could not save this local preview");
        return;
      }
    }
    setVideos(vs=>vs.map(v=>v.id===editing.id?updated:v));
    setEditing(null); toast("Video updated");
  }
  async function saveSettings(){
    if(!accountUserId){toast("Sign in to save profile settings");return;}
    const next={displayName:settingsName.trim()||profile.displayName, username:settingsHandle.trim()||profile.username, bio:settingsBio.trim()};
    try{
      const result=await requestAccountApi({action:"profile",username:next.username,displayName:next.displayName,bio:next.bio});
      if(!result||typeof result!=="object"||!("profile" in result)||!result.profile||typeof result.profile!=="object") throw new Error("Profile response was invalid");
      setProfile(next);
      setProfileSaved(true);
      setVideos(current=>current.map(video=>video.creatorId===accountUserId?{...video,creator:next.displayName,handle:`@${next.username}`}:video));
      toast("Settings saved");
    }catch(error){toast(error instanceof Error?error.message:"Could not save profile settings");}
  }
  async function copyShare(){
    const text = shareUrl ? `${shareText}\n${shareUrl}` : shareText;
    try{
      await navigator.clipboard.writeText(text);
      toast("Public preview link copied");
    }catch{
      const ta=document.createElement("textarea"); ta.value=text; document.body.appendChild(ta); ta.select();
      try{ document.execCommand("copy"); toast("Public preview link copied"); }
      catch{ toast("Select the link to copy it"); }
      ta.remove();
    }
  }
  async function addToPlaylist(pid:string){
    if(!selected) return;
    if(!accountUserId){toast("Sign in to manage playlists");return;}
    const playlist=playlists.find(item=>item.id===pid);
    if(!playlist||playlist.ids.includes(selected.id)) return;
    try{
      await requestAccountApi({action:"addPlaylistVideo",playlistId:pid,videoId:selected.id});
      setPlaylists(current=>current.map(item=>item.id===pid?{...item,ids:[...item.ids,selected.id]}:item));
      toast("Added to playlist");
    }catch(error){toast(error instanceof Error?error.message:"Could not update playlist");}
  }
  async function createPlaylist(){
    if(!newPlaylistName.trim()) return;
    if(!accountUserId){toast("Sign in to create playlists");return;}
    try{
      const result=await requestAccountApi({action:"createPlaylist",name:newPlaylistName.trim()});
      if(!result||typeof result!=="object"||!("playlist" in result)||!result.playlist||typeof result.playlist!=="object"||!("id" in result.playlist)||typeof result.playlist.id!=="string") throw new Error("Playlist response was invalid");
      let playlist=result.playlist as Playlist;
      if(selected){
        await requestAccountApi({action:"addPlaylistVideo",playlistId:playlist.id,videoId:selected.id});
        playlist={...playlist,ids:[selected.id]};
      }
      setPlaylists(current=>[...current,playlist]);
      setNewPlaylistName("");
      toast("Playlist created");
    }catch(error){toast(error instanceof Error?error.message:"Could not create playlist");}
  }

  async function clearHistory(){
    if(!accountUserId){toast("Sign in to manage watch history");return;}
    try{
      await requestAccountApi({action:"clearHistory"});
      setHistoryIds([]);
      toast("History cleared");
    }catch(error){toast(error instanceof Error?error.message:"Could not clear watch history");}
  }

  async function toggleDarkMode(){
    if(!accountUserId){toast("Sign in to save appearance settings");return;}
    const next=!dark;
    try{
      await requestAccountApi({action:"preferences",dark:next});
      setDark(next);
      toast(next?"Dark mode on":"Light mode on");
    }catch(error){toast(error instanceof Error?error.message:"Could not save appearance settings");}
  }

  async function signOut(){
    const auth=createAuthClient();
    const {error}=await auth.auth.signOut();
    if(error){toast(`Could not sign out: ${error.message}`);return;}
    setShowAvatar(false);
    setBackendNote("");
    toast("Signed out");
  }

  const myVideos = visibleVideos.filter(v=>v.mine);
  const publishedVideos = visibleVideos.filter(video =>
    video.status==="published" &&
    Boolean(video.recordId && (video.playbackId || (video.provider==="looma-engine" && video.engineVideoId))) &&
    !video.localOnly,
  );
  const upNext = publishedVideos
    .filter(video=>video.id!==selected?.id)
    .sort((a,b)=>{
      const relevance=(video:Video)=>
        (video.category===selected?.category?2:0)+(video.creator===selected?.creator?1:0);
      const publishedTime=(video:Video)=>Date.parse(video.publishedAt??video.createdAt??"")||0;
      return relevance(b)-relevance(a)||publishedTime(b)-publishedTime(a)||a.id.localeCompare(b.id);
    })
    .slice(0,6);
  const likedVideos = visibleVideos.filter(v=>liked.has(v.id));
  const laterVideos = visibleVideos.filter(v=>watchLater.has(v.id));
  const historyVideos = historyIds.map(id=>visibleVideos.find(v=>v.id===id)).filter(Boolean) as Video[];
  const isFollowing=(video:Video)=>Boolean(video.creatorId&&subs.has(video.creatorId));
  const subVideos = visibleVideos.filter(isFollowing);
  const creators = Array.from(new Map(visibleVideos.map(v=>[v.creator,v])).values());
  const trending = [...visibleVideos].sort((a,b)=>b.views-a.views);
  const publicationTime=(video:Video)=>{
    const timestamp=Date.parse(video.publishedAt??video.createdAt??"");
    return Number.isFinite(timestamp)?timestamp:0;
  };
  const recentlyPublished=[...visibleVideos]
    .filter(video=>publicationTime(video)>0)
    .sort((a,b)=>publicationTime(b)-publicationTime(a)||a.id.localeCompare(b.id));
  const newReleases=[...recentlyPublished,...visibleVideos.filter(video=>publicationTime(video)===0)].slice(0,8);
  const top10=[...new Map([...recentlyPublished.slice(0,2),...trending].map(video=>[video.id,video])).values()].slice(0,10);
  const fallbackBecauseWatched = [...visibleVideos]
    .filter(video=>!historyIds.includes(video.id))
    .sort((a,b)=>{
      const score=(video:Video)=>{
        const historyMatch=historyVideos[0]
          ? (video.creator===historyVideos[0].creator?2:0)+(video.category===historyVideos[0].category?1:0)
          : 0;
        const engagement=(liked.has(video.id)?3:0)+(watchLater.has(video.id)?3:0)+(isFollowing(video)?2:0);
        return historyMatch+engagement+Math.log1p(video.views)+Math.log1p(video.likes);
      };
      return score(b)-score(a) || a.id.localeCompare(b.id);
    })
    .slice(0,8);
  const apiRecommendations = recommendedVideoIds
    ?.map(id=>visibleVideos.find(video=>video.id===id))
    .filter((video):video is Video=>Boolean(video))
    .slice(0,8) ?? [];
  const becauseWatched = apiRecommendations.length
    ? apiRecommendations
    : fallbackBecauseWatched;
  const seriesVideos = visibleVideos.filter(v=>["Vlogs","Education","Comedy","Sports"].includes(v.category));
  const filmVideos = visibleVideos.filter(v=>["Music","Tech","Gaming"].includes(v.category));
  const mostPopular = [...visibleVideos].sort((a,b)=>b.likes-a.likes).slice(0,8);
  const spotlightCreator = creators.find(isFollowing) ?? creators[0];
  const spotlightVideos = spotlightCreator ? visibleVideos.filter(video=>video.creator===spotlightCreator.creator).slice(0,6) : [];
  const favouriteCategories = [...new Set([...likedVideos,...historyVideos].map(video=>video.category))].slice(0,4);
  const categoryShelf = favouriteCategories.length ? favouriteCategories : trending.slice(0,4).map(video=>video.category).filter((category,index,categories)=>categories.indexOf(category)===index);
  const heroVideo = visibleVideos.find(video=>video.id===heroPreviewId) || visibleVideos[heroIdx % Math.max(1,visibleVideos.length)] || visibleVideos[0];
  const similarToDetail = detail ? visibleVideos.filter(v=>v.id!==detail.id && (v.category===detail.category || v.creator===detail.creator)).concat(visibleVideos.filter(v=>v.id!==detail.id && v.category!==detail.category)).slice(0,6) : [];

  const navItems=[{k:"home",label:"Home",icon:Home},{k:"series",label:"Series",icon:Tv},{k:"films",label:"Films",icon:Film},{k:"shorts",label:"Shorts",icon:Zap},{k:"hub",label:"My Hub",icon:Bookmark},{k:"subs",label:"Subscriptions",icon:Users},{k:"history",label:"History",icon:History},{k:"playlists",label:"Playlists",icon:ListVideo},{k:"studio",label:"Studio",icon:Clapperboard},{k:"later",label:"My List",icon:Clock},{k:"liked",label:"Liked Videos",icon:ThumbsUp},{k:"settings",label:"Settings",icon:SettingsIcon},{k:"cloud",label:"Real Upload Setup",icon:Cloud},{k:"admin",label:"Admin",icon:ShieldCheck}];
  const navGroups=[{label:"Discover",items:navItems.slice(0,4)},{label:"Your library",items:navItems.slice(4,8)},{label:"Creator tools",items:navItems.slice(8)}];
  const topLinks=[{k:"home",label:"Home"},{k:"discover",label:"Discover"},{k:"categories",label:"Categories"},{k:"later",label:"My List"}];

const recordedRecommendationImpressions = new Set<string>();

function RecommendationImpression({video}: {video: Video}) {
  const cardRef = useRef<HTMLDivElement|null>(null);

  useEffect(() => {
    const element = cardRef.current;
    if (!element || recordedRecommendationImpressions.has(video.id)) return;

    let timer: ReturnType<typeof setTimeout>|null = null;

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
        if (timer === null) {
          timer = setTimeout(async () => {
            if (recordedRecommendationImpressions.has(video.id)) return;

            recordedRecommendationImpressions.add(video.id);

            try {
              const client = createAuthClient();
              const {data, error} = await client.auth.getSession();
              if (error) throw error;
              if (!data.session) return;

              const response = await fetch("/api/looma/video-events", {
                method: "POST",
                credentials: "same-origin",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                  eventType: "impression",
                  videoId: video.id,
                  catalogueRecordId: video.recordId ?? video.id,
                  playbackPositionSeconds: 0,
                  watchedSeconds: 0,
                  durationSeconds: null,
                  completionRatio: 0,
                  recommendationSourceShelf: "Recommended for You",
                }),
              });

              if (!response.ok && response.status !== 401) {
                throw new Error(`Impression tracking failed (${response.status})`);
              }
            } catch (error) {
              recordedRecommendationImpressions.delete(video.id);
              console.warn("Could not save recommendation impression", error);
            }
          }, 1000);
        }
      } else if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    }, {threshold: [0, 0.5, 1]});

    observer.observe(element);

    return () => {
      observer.disconnect();
      if (timer !== null) clearTimeout(timer);
    };
  }, [video.id, video.recordId]);

  return <div ref={cardRef} className="contents" />;
}

  function NetflixCard({v, widthClass="w-[240px] sm:w-[280px]", sourceShelf}:{v:Video; widthClass?:string; sourceShelf?:string}){
        const impressionRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
      if (sourceShelf !== "Recommended for You") return;

      const element = impressionRef.current;
      if (!element) return;

      let timer: ReturnType<typeof setTimeout> | null = null;

      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          if (timer === null) {
            timer = setTimeout(() => {
              void (async () => {
                const id = v.id;

                if (
                  recordedRecommendationImpressions.has(id) ||
                  pendingRecommendationImpressions.has(id)
                ) return;

                pendingRecommendationImpressions.add(id);

                try {
                  const client = createAuthClient();
                  const { data, error } = await client.auth.getSession();

                  if (error) throw error;
                  if (!data.session) return;

                  const response = await fetch("/api/looma/video-events", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      eventType: "impression",
                      videoId: id,
                      catalogueRecordId: v.recordId ?? id,
                      playbackPositionSeconds: 0,
                      watchedSeconds: 0,
                      durationSeconds: null,
                      completionRatio: 0,
                      recommendationSourceShelf: "Recommended for You",
                    }),
                    signal: AbortSignal.timeout(8000),
                  });

                  if (!response.ok) {
                    throw new Error(`Impression request failed: ${response.status}`);
                  }

                  recordedRecommendationImpressions.add(id);
                } catch (error) {
                  console.warn("Recommendation impression failed:", error);
                } finally {
                  pendingRecommendationImpressions.delete(id);
                }
              })();
            }, 1000);
          }
        } else if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
      }, { threshold: [0, 0.5, 1] });

      observer.observe(element);

      return () => {
        observer.disconnect();
        if (timer !== null) clearTimeout(timer);
      };
    }, [sourceShelf, v.id, v.recordId]);
   return <article ref={impressionRef} className={`homepage-card group relative shrink-0 snap-start transition-transform duration-300 ease-out lg:hover:z-20 lg:hover:scale-[1.04] ${widthClass}`}>
      <div className="homepage-card-art relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black text-left shadow-lg transition-[border-radius,box-shadow] duration-300 group-hover:rounded-2xl group-hover:border-white/20 group-hover:shadow-[0_20px_50px_rgba(0,0,0,.55)]" style={videoCoverStyle(v)}>
        <button type="button" aria-label={`Preview ${v.title}`} onClick={()=>{if(view==="home")setHeroPreviewId(v.id);else setDetail(v);}} className="absolute inset-0 z-0 cursor-pointer bg-transparent"/>
        <span className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-black via-black/10 to-black/15 transition-colors duration-300 group-hover:from-black/95"/>
        <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-full border border-white/10 bg-black/55 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur">{v.category}</span>
        <span className="pointer-events-none absolute right-3 top-3 z-10 rounded-md bg-black/65 px-2 py-1 text-[11px] font-semibold text-white">{v.duration}</span>
        <span className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-3 text-white sm:p-4">
          <span className="block line2 text-sm font-black leading-snug sm:text-base">{v.title}</span>
          <span className="mt-1 block text-xs text-white/70">{v.creator}{v.verified?" · Verified":""}</span>
          <span className="mt-2 block max-h-0 overflow-hidden text-xs leading-relaxed text-white/75 opacity-0 transition-all duration-300 group-hover:max-h-14 group-hover:opacity-100">{v.desc}</span>
          <span className="homepage-card-actions mt-0 flex items-center gap-2 overflow-hidden opacity-0 transition-all duration-300 group-hover:mt-3 group-hover:opacity-100">
            <button type="button" onClick={()=>openVideo(v,sourceShelf)} className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-black text-black"><Play className="h-3.5 w-3.5 fill-current"/> Watch</button>
            <button type="button" onClick={()=>setDetail(v)} aria-label={`More info about ${v.title}`} className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/40 bg-black/40"><Info className="h-4 w-4"/></button>
            <button type="button" onClick={()=>toggleWatchLater(v.id)} className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/40 bg-black/40" aria-label={watchLater.has(v.id)?"Remove from My List":"Add to My List"}>{watchLater.has(v.id)?<Check className="h-4 w-4"/>:<Plus className="h-4 w-4"/>}</button>
            <span className="ml-auto text-[11px] text-white/65">{fmt(v.views)} views</span>
          </span>
        </span>
      </div>
      <div className="mt-2 flex items-center gap-1.5 px-1 text-xs text-[var(--muted)]"><span className="truncate">{v.creator}</span>{v.verified&&<BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#A855F7]"/>}<span className="ml-auto shrink-0">{fmt(v.views)} views</span></div>
      <div className="mt-1 px-1"><PublishedTime video={v}/></div>
    </article>;
  }
  function Row({title, list, numbered=false, icon, emptyMessage}:{title:string; list:Video[]; numbered?:boolean; icon?:React.ReactNode; emptyMessage?:string}){
    if(!list.length && !emptyMessage) return null;
    return <section className="homepage-shelf mt-9 border-t border-white/[0.055] pt-5 sm:mt-12 sm:pt-6"><div className="homepage-shelf-heading mb-4 flex items-center justify-between px-1"><h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-[#E8EAF3] sm:text-lg">{icon}{title}</h2><span className="text-[11px] font-medium tracking-wide text-[#A1A8BC]">{list.length ? `${list.length} titles` : ""}</span></div>{list.length ? <div className="homepage-shelf-track row-scroll no-scrollbar flex gap-3 overflow-x-auto pb-4 pt-1 sm:gap-4">{list.map((v,i)=> numbered ? <div key={v.id} className="flex shrink-0 snap-start items-end"><span className="hero-title -mr-2 hidden text-[92px] leading-none text-transparent sm:block" style={{WebkitTextStroke:"2px #7546E8"}}>{i+1}</span><NetflixCard v={v} widthClass="w-[210px] sm:w-[240px]" sourceShelf={title}/></div> : <NetflixCard key={v.id} v={v} sourceShelf={title}/>)}</div> : <p className="px-1 pb-4 text-sm text-[var(--muted)]">{emptyMessage}</p>}</section>;
  }
  function Empty({title,body}:{title:string;body:string}){
    return <div className="flex flex-col items-center rounded-3xl border border-dashed border-[var(--line)] bg-[var(--surface)] px-6 py-14 text-center"><Image src={logoUrl} alt="Looma" width={64} height={64} className="h-16 w-16 rounded-2xl object-cover"/><h3 className="mt-4 text-xl font-black">{title}</h3><p className="mt-2 max-w-md text-sm text-[var(--muted)]">{body}</p><button onClick={()=>setView("home")} className="mt-5 rounded-full bg-[var(--primary)] px-5 py-2.5 text-sm font-bold text-white">Explore videos</button></div>;
  }
  function Grid({list}:{list:Video[]}){ return list.length? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{list.map(v=><NetflixCard key={v.id} v={v} widthClass="w-full"/>)}</div> : <Empty title="Nothing here yet" body="This shelf is waiting for its first video. Publish something, like a video, or follow a creator to fill it."/>; }
  function navigateRemoteKeyboard(event:React.KeyboardEvent<HTMLDivElement>){
    if(event.key==="Escape"){
      setShowRemoteKeyboard(false);
      window.requestAnimationFrame(()=>remoteKeyboardToggleRef.current?.focus());
      return;
    }

    const active=document.activeElement;
    if(!(active instanceof HTMLElement)) return;
    const row=Number(active.dataset.remoteRow);
    const column=Number(active.dataset.remoteColumn);
    if(!Number.isInteger(row)||!Number.isInteger(column)) return;

    const rowDelta=event.key==="ArrowUp"?-1:event.key==="ArrowDown"?1:0;
    const columnDelta=event.key==="ArrowLeft"?-1:event.key==="ArrowRight"?1:0;
    if(!rowDelta&&!columnDelta) return;

    event.preventDefault();
    const nextRow=Math.max(0,Math.min(REMOTE_KEY_ROWS.length-1,row+rowDelta));
    const nextColumn=Math.max(0,Math.min(REMOTE_KEY_ROWS[nextRow].length-1,column+columnDelta));
    remoteKeyboardKeyRefs.current[nextRow]?.[nextColumn]?.focus();
  }
  function pressRemoteKeyboardKey(key:string){
    if(key==="BACKSPACE"){
      setSearch(value=>Array.from(value).slice(0,-1).join(""));
    }else if(key==="SPACE"){
      setSearch(value=>`${value} `);
    }else if(key==="CLEAR"){
      setSearch("");
    }else if(key==="DONE"){
      setShowRemoteKeyboard(false);
      setSearchFocused(false);
      window.requestAnimationFrame(()=>remoteKeyboardToggleRef.current?.focus());
    }else{
      setSearch(value=>`${value}${key.toLowerCase()}`);
    }
  }
  function GenreChips(){ return <div id="homepage-categories" className="homepage-categories mt-5 flex min-w-0 scroll-mt-24 items-center gap-2"><Filter className="h-4 w-4 shrink-0 text-[var(--muted)]"/><div className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">{CATS.map(c=><button key={c} onClick={()=>setCat(c)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition ${cat===c?"bg-white text-black":"border border-white/10 bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-white"}`}>{c}</button>)}</div><span className="hidden shrink-0 text-xs text-[var(--muted)] sm:inline">{filtered.length} videos</span></div>; }
  function Hero(){
    if(!heroVideo) return null;
    return <>
    <section key={heroVideo.id} id="homepage-featured" className="homepage-hero -mx-1 overflow-clip rounded-[1.5rem] border border-violet-400/25 bg-[#080611] shadow-[0_20px_70px_rgba(91,33,182,0.22)] sm:-mx-2 lg:-mx-4" style={{position:"sticky",top:"calc(var(--safe-area-inset-top) + var(--looma-header-height, 105px))",zIndex:30}}>
      <div className="homepage-hero-art relative flex min-h-[320px] w-full flex-col sm:min-h-[380px] lg:min-h-[min(48vh,500px)]" style={videoCoverStyle(heroVideo)}>
        <div className="homepage-hero-shade absolute inset-0 bg-gradient-to-r from-[#05030d] via-[#08070C]/75 to-transparent"/>
        <div className="absolute inset-0 bg-gradient-to-t from-[#07040f]/95 via-[#09090D]/15 to-black/20"/>
        <button aria-label="Previous featured video" onClick={()=>{setHeroPreviewId(null);setHeroIdx((heroIdx-1+visibleVideos.length)%visibleVideos.length);}} className="absolute left-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur transition hover:bg-[var(--primary)] sm:left-5 sm:h-12 sm:w-12"><ChevronLeft className="h-6 w-6"/></button>
        <button aria-label="Next featured video" onClick={()=>{setHeroPreviewId(null);setHeroIdx((heroIdx+1)%visibleVideos.length);}} className="absolute right-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur transition hover:bg-[var(--primary)] sm:right-5 sm:h-12 sm:w-12"><ChevronRight className="h-6 w-6"/></button>
        <div className="homepage-hero-copy relative z-[5] mt-auto max-w-4xl px-6 py-7 sm:px-10 sm:py-9 lg:px-14 lg:py-11">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.25em] text-violet-200"><span className="h-5 w-1 rounded-full bg-[var(--primary)]"/> LOOMA ORIGINAL · FEATURED</span>
          <h1 className="mt-3 max-w-3xl text-[clamp(32px,5vw,66px)] font-black leading-[0.98] tracking-[-0.045em] text-white [overflow-wrap:anywhere]">{heroVideo.title}</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/75 sm:text-base [overflow-wrap:anywhere]">{heroVideo.desc}</p>
          <p className="mt-2 text-xs font-bold uppercase tracking-widest text-white/55">{heroVideo.creator} <span className="px-1 text-violet-300">•</span> {heroVideo.category} <span className="px-1 text-violet-300">•</span> {heroVideo.duration}</p>
          <div className="mt-2"><PublishedTime video={heroVideo}/></div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button onClick={()=>openVideo(heroVideo,"featured_hero")} className="netflix-gradient flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-black text-white shadow-[0_12px_30px_rgba(168,85,247,.3)] transition hover:brightness-110"><Play className="h-4 w-4 fill-current"/> Watch Now</button>
            <button onClick={()=>setDetail(heroVideo)} className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-5 py-3 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20"><Info className="h-4 w-4"/> More Info</button>
            <button onClick={()=>toggleWatchLater(heroVideo.id)} className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/25 px-5 py-3 text-sm font-bold text-white backdrop-blur transition hover:bg-white/10">{watchLater.has(heroVideo.id)?<Check className="h-4 w-4"/>:<Plus className="h-4 w-4"/>} My List</button>
          </div>
          <div className="mt-3 flex gap-1.5">{visibleVideos.slice(0,5).map((v,i)=><button key={v.id} aria-label={`Show featured ${i+1}`} onClick={()=>{setHeroPreviewId(null);setHeroIdx(i);}} className={`h-1 rounded-full transition-all ${heroVideo.id===v.id?"w-9 bg-violet-300":"w-5 bg-white/35"}`}/>)}</div>
        </div>
      </div>
    </section>
    <div className="-mx-1 sm:-mx-2 lg:-mx-4"><GenreChips/></div>
    </>;
  }

  return (
    <div data-safe-area-inset-root data-theme={dark?"dark":"light"} style={{boxSizing:"border-box", paddingTop:"var(--safe-area-inset-top)"}} className="looma-cinematic-glow min-h-[100dvh] text-[var(--text)]">
      <header ref={headerRef} data-safe-area-sticky-top style={{top:"var(--safe-area-inset-top)"}} className="looma-site-header looma-header-fixed z-40 border-b border-[var(--line)] bg-[#0A0A0C]/95 text-white shadow-lg shadow-black/10 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1500px] items-center gap-2 px-4 py-3 sm:gap-4 sm:px-6">
          <button className="rounded-full p-2 hover:bg-white/10 lg:hidden" aria-label="Menu" onClick={()=>setSidebarOpen(!sidebarOpen)}><Menu className="h-5 w-5"/></button>
          <button onClick={()=>{setView("home"); setSearch("");}} className="flex shrink-0 items-center gap-2.5"><Image src={logoUrl} alt="Looma logo" width={38} height={38} className="h-9 w-9 rounded-xl object-cover shadow"/><span className="text-xl font-black tracking-[0.12em] text-white">LOOMA<span className="text-violet-400">.</span><span className="mt-0.5 hidden text-[9px] font-medium tracking-[0.14em] text-white/45 sm:block">WATCH. CREATE. DISCOVER.</span></span></button>
          <nav aria-label="Main navigation" className="ml-8 hidden items-center gap-1 lg:flex">
            {topLinks.map(item=><button key={item.k} onClick={()=>{if(item.k==="discover"||item.k==="categories"){setView("home");setSearch("");}else if(item.k==="later"){setSearch("");setView("later");}else{setSearch("");setView("home");}}} className={`rounded-full px-4 py-2 text-sm font-medium transition ${((item.k==="discover"||item.k==="categories")?view==="home"&&item.k==="discover":item.k===view)?"text-white":"text-white/55 hover:text-white"}`}>{item.label}</button>)}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <div ref={searchPanelRef} className="relative flex items-center">
              {searchOpen && <form
                role="search"
                onSubmit={event=>{event.preventDefault();setShowRemoteKeyboard(false);setSearchFocused(false);searchInputRef.current?.blur();}}
                className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(calc(100vw-2rem),32rem)] lg:relative lg:right-auto lg:top-auto lg:w-[min(34vw,30rem)]"
              >
                <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#111116] p-1.5 shadow-[0_12px_40px_rgba(0,0,0,.4)] transition focus-within:border-violet-400/70 focus-within:ring-2 focus-within:ring-violet-400/15">
                  <Search aria-hidden="true" className="ml-2 h-5 w-5 shrink-0 text-violet-300"/>
                  <input
                    ref={searchInputRef}
                    autoFocus
                    value={search}
                    readOnly={showRemoteKeyboard}
                    onFocus={()=>setSearchFocused(true)}
                    onChange={event=>{setSearch(event.target.value);setSearchFocused(true);if(view!=="home"&&view!=="series"&&view!=="films")setView("home");}}
                    onKeyDown={event=>{if(event.key==="Escape"){setSearchFocused(false);setSearchOpen(false);setShowRemoteKeyboard(false);searchInputRef.current?.blur();}}}
                    aria-label="Search videos and creators"
                    aria-controls="looma-search-suggestions"
                    placeholder="Search videos, creators…"
                    className="min-w-0 flex-1 bg-transparent px-1 py-2.5 text-sm text-white outline-none placeholder:text-white/40"
                  />
                  <button
                    ref={remoteKeyboardToggleRef}
                    type="button"
                    onClick={()=>setShowRemoteKeyboard(open=>!open)}
                    aria-label={showRemoteKeyboard?"Close remote keyboard":"Open remote keyboard"}
                    aria-pressed={showRemoteKeyboard}
                    className={`flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition ${showRemoteKeyboard?"border-violet-300/30 bg-violet-400/15 text-violet-100":"border-white/[0.07] text-white/55 hover:bg-white/[0.08] hover:text-white"}`}
                  ><Keyboard className="h-4 w-4"/><span className="hidden sm:inline">Remote</span></button>
                  {search&&<button type="button" onClick={()=>{setSearch("");setSearchFocused(true);searchInputRef.current?.focus();}} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white/50 transition hover:bg-white/[0.08] hover:text-white" aria-label="Clear search"><X className="h-4 w-4"/></button>}
                  <button type="submit" className="flex h-10 shrink-0 items-center gap-2 rounded-xl bg-violet-500 px-3 text-xs font-bold text-white shadow-lg shadow-violet-950/30 transition hover:bg-violet-400" aria-label="Search videos"><Search className="h-4 w-4"/><span className="hidden sm:inline">Search</span></button>
                </div>
                {searchFocused&&!showRemoteKeyboard&&<div id="looma-search-suggestions" className="absolute inset-x-0 top-[calc(100%+0.5rem)] max-h-[min(70vh,30rem)] overflow-y-auto rounded-2xl border border-white/10 bg-[#111116]/[.98] p-4 shadow-[0_24px_70px_rgba(0,0,0,.55)] backdrop-blur-xl">
                  {search.trim()?<section>
                    <div className="mb-3 flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-violet-300"/>
                      <h3 className="text-xs font-bold text-white">Recommended for “{search.trim()}”</h3>
                      <span className="ml-auto text-[10px] text-white/35">Related videos and topics</span>
                    </div>
                    {searchRecommendations.length?<div className="space-y-1">
                      {searchRecommendations.map(suggestion=><button key={suggestion.term} type="button" onClick={()=>{setSearch(suggestion.term);setSearchFocused(false);if(view!=="home")setView("home");}} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/[0.06]">
                        <Search className="h-4 w-4 shrink-0 text-violet-300"/>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-white/85">{suggestion.term}</span><span className="block truncate text-[11px] text-white/40">{suggestion.detail}</span></span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-white/30"/>
                      </button>)}
                    </div>:<p className="py-2 text-xs text-white/45">{isSearchLoading?"Looking for related videos and topics…":"No close matches yet. Try a related topic like Technology, Music, or Gaming."}</p>}
                  </section>:<>
                    {SEARCH_SUGGESTION_GROUPS.map(group=>{
                      const Icon=group.icon;
                      return <section key={group.title} className="not-first:mt-4">
                        <div className="mb-2 flex items-center gap-2">
                          <Icon className="h-4 w-4 text-violet-300"/>
                          <h3 className="text-xs font-bold text-white">{group.title}</h3>
                          <span className="ml-auto text-[10px] text-white/35">{group.note}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {group.searches.map(suggestion=><button key={suggestion} type="button" onClick={()=>{setSearch(suggestion);setSearchFocused(false);if(view!=="home")setView("home");}} className="inline-flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.035] px-3 py-2 text-left text-xs font-medium text-white/70 transition hover:border-violet-300/30 hover:bg-violet-400/10 hover:text-white"><Search className="h-3 w-3 text-white/35"/>{suggestion}</button>)}
                        </div>
                      </section>;
                    })}
                    <p className="mt-4 border-t border-white/[0.07] pt-3 text-[11px] leading-relaxed text-white/45">Using a remote? Open Remote keyboard, then use the arrow keys to choose letters and Select to enter them.</p>
                  </>}
                </div>}
                {showRemoteKeyboard&&<div role="group" aria-label="Remote search keyboard" onKeyDown={navigateRemoteKeyboard} className="absolute inset-x-0 top-[calc(100%+0.5rem)] rounded-2xl border border-white/10 bg-[#111116]/[.98] p-3 shadow-[0_24px_70px_rgba(0,0,0,.55)] backdrop-blur-xl sm:p-4">
                  <div className="mb-3 flex items-center gap-2 text-[11px] text-white/45"><Keyboard className="h-4 w-4 text-violet-300"/><span>Use arrows to move · Select to enter</span></div>
                  <div className="space-y-1.5">
                    {REMOTE_KEY_ROWS.map((row,rowIndex)=><div key={rowIndex} className="flex justify-center gap-1 sm:gap-1.5">
                      {row.map((key,columnIndex)=>{
                        const action=["BACKSPACE","SPACE","CLEAR","DONE"].includes(key);
                        const label=key==="BACKSPACE"?"Backspace":key==="SPACE"?"Space":key==="CLEAR"?"Clear search":key==="DONE"?"Done":`Enter ${key}`;
                        const text=key==="BACKSPACE"?"⌫":key==="SPACE"?"Space":key==="CLEAR"?"Clear":key==="DONE"?"Done":key;
                        return <button
                          key={key}
                          ref={button=>{remoteKeyboardKeyRefs.current[rowIndex]??=[];remoteKeyboardKeyRefs.current[rowIndex][columnIndex]=button;if(rowIndex===0&&columnIndex===0)remoteKeyboardFirstKeyRef.current=button;}}
                          type="button"
                          data-remote-row={rowIndex}
                          data-remote-column={columnIndex}
                          aria-label={label}
                          onClick={()=>pressRemoteKeyboardKey(key)}
                          className={`flex h-10 min-w-0 flex-1 items-center justify-center rounded-lg border font-semibold transition focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300 ${action?"max-w-[72px] border-white/[0.12] bg-white/[0.07] px-1 text-[10px] text-white/75 sm:text-xs":"max-w-10 border-white/[0.07] bg-white/[0.035] text-sm text-white hover:bg-violet-400/15 hover:text-white"}`}
                        >{text}</button>;
                      })}
                    </div>)}
                  </div>
                </div>}
              </form>}
              <button onClick={()=>{if(searchOpen){setSearchOpen(false);setSearchFocused(false);setShowRemoteKeyboard(false);}else{setSearchOpen(true);setSearchFocused(true);setView("home");}}} className={`rounded-full p-2.5 transition ${searchOpen?"bg-violet-400/15 text-violet-200":"text-white/70 hover:bg-white/10 hover:text-white"}`} aria-label={searchOpen?"Close search":"Open search"} aria-expanded={searchOpen}><Search className="h-5 w-5"/></button>
            </div>
            <div className="relative"><button onClick={()=>{setShowNotif(!showNotif); setShowAvatar(false);}} className="relative rounded-full p-2.5 text-white/70 transition hover:bg-white/10 hover:text-white" aria-label="Notifications" aria-expanded={showNotif}><Bell className="h-5 w-5"/>{hydrated&&unread>0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread>99?"99+":unread}</span>}</button>
              {showNotif && <div className="absolute right-0 top-12 z-50 w-[min(360px,90vw)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl"><div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3"><div><p className="font-black">Notifications</p><p className="text-xs text-[var(--muted)]">{unread} unread</p></div><button onClick={()=>void markAllNotificationsRead()} disabled={unread===0} className="text-xs font-bold text-[#A855F7] disabled:cursor-not-allowed disabled:opacity-40">Mark all read</button></div><div className="max-h-80 overflow-y-auto">{notifications.length===0?<p className="px-4 py-8 text-center text-sm text-[var(--muted)]">You’re all caught up. New notifications will appear here.</p>:notifications.map(n=><Link href={n.href||"/"} key={n.id} onClick={()=>{void markNotificationRead(n.id);setShowNotif(false);}} className="flex gap-3 px-4 py-3 hover:bg-[var(--surface2)]"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.is_read?"bg-transparent":"bg-[var(--primary)]"}`}/><div className="min-w-0"><p className="text-sm font-semibold [overflow-wrap:anywhere]">{n.title}</p>{n.body&&<p className="mt-0.5 text-sm text-[var(--muted)] [overflow-wrap:anywhere]">{n.body}</p>}<p className="mt-1 text-xs text-[var(--muted)]">{new Date(n.created_at).toLocaleString()}</p></div></Link>)}</div></div>}
            </div>
            <button onClick={()=>setShowUpload(true)} className="netflix-gradient hidden items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-bold text-white sm:flex"><Upload className="h-4 w-4"/> Upload</button>
            <div className="relative"><button onClick={()=>{setShowAvatar(!showAvatar); setShowNotif(false);}} className="relative flex h-9 w-9 items-center justify-center rounded-full border border-violet-300/30 bg-gradient-to-br from-violet-500 to-indigo-700 text-xs font-black text-white shadow-lg shadow-violet-950/30" aria-label="Profile menu">{initials(profile.displayName)}</button>
            {showAvatar && <div className="absolute right-0 top-12 z-50 w-72 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl"><div className="flex items-center gap-3 border-b border-[var(--line)] p-4"><div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--primary)] font-black text-white">{initials(profile.displayName)}</div><div className="min-w-0"><p className="truncate font-bold [overflow-wrap:anywhere]">{profile.displayName}</p><p className="truncate text-xs text-[var(--muted)]">@{profile.username}</p></div></div><button onClick={()=>{setShowAvatar(false); setShowProfile(true);}} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-[var(--surface2)]"><UserRound className="h-4 w-4"/> Creator profile</button><button onClick={()=>{setShowAvatar(false); setView("studio");}} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-[var(--surface2)]"><Clapperboard className="h-4 w-4"/> Studio</button><button onClick={()=>{setShowAvatar(false); setView("settings");}} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-[var(--surface2)]"><SettingsIcon className="h-4 w-4"/> Settings</button><Link href="/auth" onClick={()=>setShowAvatar(false)} className="flex w-full items-center gap-3 border-t border-[var(--line)] px-4 py-3 text-left text-sm hover:bg-[var(--surface2)]"><UserRound className="h-4 w-4"/> Sign in or create account</Link>{accountUserId&&<button onClick={()=>{setShowAvatar(false);void signOut();}} className="flex w-full items-center gap-3 border-t border-[var(--line)] px-4 py-3 text-left text-sm hover:bg-[var(--surface2)]"><LogOut className="h-4 w-4"/> Sign out</button>}</div>}</div>
          </div>
        </div>
        <nav aria-label="Main navigation" className="flex gap-1 overflow-x-auto px-4 pb-2.5 no-scrollbar lg:hidden">{topLinks.map(item=><button key={item.k} onClick={()=>{if(item.k==="discover"||item.k==="categories"){setView("home");setSearch("");}else if(item.k==="later"){setSearch("");setView("later");}else{setSearch("");setView("home");}}} className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition ${item.k==="later"?view==="later"?"bg-white text-black":"text-white/65":view==="home"&&item.k==="discover"?"bg-white text-black":"text-white/65 hover:text-white"}`}>{item.label}</button>)}</nav>
      </header>
      <div className="looma-header-spacer" aria-hidden="true"/>

      <div className="mx-auto flex max-w-[1500px] items-start">
        <aside className={`fixed inset-y-0 left-0 z-40 w-64 max-w-[85vw] border-r border-violet-300/[0.12] bg-[radial-gradient(ellipse_at_top_left,rgba(124,92,255,.12),transparent_45%),linear-gradient(180deg,#100e19_0%,#0b0a11_55%,#08080d_100%)] p-4 shadow-[16px_0_55px_rgba(0,0,0,.35)] transition-transform duration-300 lg:sticky lg:top-0 lg:z-0 lg:h-[100dvh] lg:translate-x-0 lg:overflow-y-auto ${sidebarOpen?"translate-x-0":"-translate-x-full max-lg:hidden"}`}>
          <div className="flex items-center justify-between lg:hidden"><div><p className="font-black tracking-[0.16em]">LOOMA<span className="text-violet-400">.</span></p><p className="text-[10px] text-white/40">Watch. Create. Discover.</p></div><button onClick={()=>setSidebarOpen(false)} className="rounded-full p-2 text-white/60 transition hover:bg-white/10 hover:text-white"><X/></button></div>
          <nav aria-label="Your LOOMA library" className="mt-7 space-y-7 lg:mt-3">
            {navGroups.map(group=>(
              <div key={group.label}>
                <div className="mb-3 flex items-center gap-2 px-3">
                  <span className="h-px flex-1 bg-white/[0.07]"/>
                  <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-white/40">{group.label}</p>
                  <span className="h-px flex-1 bg-white/[0.07]"/>
                </div>
                <div className="space-y-1">
                  {group.items.map(item=>{
                    const Icon=item.icon;
                    return <button key={item.k} onClick={()=>{setView(item.k);setSidebarOpen(false);}} className={`group relative flex w-full items-center gap-3 overflow-hidden rounded-xl border px-3.5 py-3 text-left text-sm font-semibold transition-all duration-200 ${view===item.k?"border-violet-300/20 bg-gradient-to-r from-violet-500/25 via-violet-500/10 to-transparent text-white shadow-[0_5px_22px_rgba(91,55,190,.16)]":"border-transparent text-white/60 hover:border-white/[0.07] hover:bg-white/[0.045] hover:text-white"}`}>
                      <Icon className={`h-[18px] w-[18px] transition ${view===item.k?"text-white":"text-white/45 group-hover:text-violet-300"}`}/>
                      {item.label}
                      {item.k==="subs" && <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-[10px]">{subs.size}</span>}
                      {item.k==="later" && <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-[10px]">{watchLater.size}</span>}
                    </button>;
                  })}
                </div>
              </div>
            ))}
          </nav>
          <div className="mt-8 rounded-2xl border border-violet-300/15 bg-[radial-gradient(ellipse_at_top_left,rgba(139,92,246,.2),transparent_65%),linear-gradient(145deg,rgba(34,26,58,.8),rgba(12,11,18,.96)_75%)] p-4 shadow-[0_8px_30px_rgba(76,29,149,.12)]"><div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-400/10"><Sparkles className="h-4 w-4 text-violet-300"/></span><p className="text-sm font-bold">Creator Studio</p></div><p className="mt-2 text-xs leading-relaxed text-white/50">Track your videos and audience with account-based analytics.</p><Link href="/studio" className="mt-3 block rounded-xl border border-white/10 py-2.5 text-center text-xs font-bold text-white transition hover:bg-white/5">Open dashboard</Link><button onClick={()=>setShowUpload(true)} className="netflix-gradient mt-2 w-full rounded-xl py-2.5 text-xs font-bold text-white transition hover:brightness-110">Publish a video</button></div>
          <div className="mt-7 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5"><div className="flex items-center justify-between px-1"><p className="text-[9px] font-bold uppercase tracking-[0.2em] text-white/40">Following</p><span className="text-[10px] text-white/35">{creators.filter(isFollowing).length}</span></div><div className="mt-2 space-y-1">{creators.filter(isFollowing).map(c=><button key={c.creatorId??c.creator} onClick={()=>{setSearch(c.creator); setView("home");setSidebarOpen(false);}} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm text-white/70 transition hover:bg-white/[0.06] hover:text-white"><span className="flex h-7 w-7 items-center justify-center rounded-full border border-violet-300/10 bg-gradient-to-br from-violet-500/25 to-indigo-500/10 text-[10px] font-black text-violet-200">{initials(c.creator)}</span><span className="truncate">{c.creator}</span><span className="ml-auto h-1.5 w-1.5 rounded-full bg-violet-400"/></button>)}{subs.size===0 && <p className="px-2 py-1 text-xs text-white/40">Follow creators to see them here.</p>}</div></div>
        </aside>
        {sidebarOpen && <button aria-label="Close menu" onClick={()=>setSidebarOpen(false)} className="fixed inset-0 z-30 bg-black/50 lg:hidden"/>}

        <main className={`min-w-0 flex-1 ${view==="home"?"homepage-main px-4 pb-24 pt-4 sm:px-6 lg:px-6":"px-4 py-6 sm:px-6 lg:px-8"}`}>
          {authStatus==="initializing" && <div role="status" className="mb-4 rounded-xl border border-violet-400/30 bg-violet-400/10 px-4 py-3 text-xs leading-relaxed text-violet-100">Restoring your LOOMA sign-in session… Public videos remain available while your account loads.</div>}
          {backendNote && <div className="mb-4 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-xs leading-relaxed">{backendNote}</div>}

          {view==="home" && <div className="homepage-scroll-content">
            {!search&&<Hero/>}
            <div className="homepage-content relative z-10">
            {search&&<section aria-label={`Search results for ${search}`} className="mt-8 sm:mt-10">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-violet-300">LOOMA search</p>
                  <h2 className="mt-1 flex items-center gap-2 text-xl font-black sm:text-2xl"><Compass className="h-5 w-5 shrink-0 text-violet-300"/>Results for “{search}”</h2>
                  {!isSearchLoading&&!searchError&&<p className="mt-1 text-xs text-white/45">{filtered.length} {filtered.length===1?"video":"videos"}{cat!=="All"?` in ${cat}`:""} found</p>}
                </div>
                {isSearchLoading&&<span role="status" className="inline-flex items-center gap-2 rounded-full border border-violet-300/15 bg-violet-300/[0.06] px-3 py-1.5 text-xs text-white/65"><LoaderCircle className="h-4 w-4 animate-spin text-violet-300"/>Searching videos…</span>}
              </div>
              {isSearchLoading?<div role="status" className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-5 py-10 text-center text-sm text-white/50">Finding videos for your search…</div>:searchError?<div role="alert" className="rounded-2xl border border-red-300/15 bg-red-300/[0.05] px-5 py-8 text-center"><p className="font-semibold text-red-200">We couldn’t complete that search</p><p className="mt-1 text-sm text-white/55">{searchError}</p><button onClick={()=>{setSearch("");setSearchOpen(true);setSearchFocused(true);}} className="mt-4 rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-white/75 transition hover:bg-white/[0.06]">Try another search</button></div>:filtered.length?<Grid list={filtered}/>:<div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-5 py-10 text-center"><span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-400/10 text-violet-300"><Search className="h-5 w-5"/></span><p className="mt-4 font-semibold text-white/85">No videos found</p><p className="mt-1 text-sm text-white/50">Try a different title, creator, or topic.</p><button onClick={()=>{setSearch("");setSearchFocused(true);searchInputRef.current?.focus();}} className="mt-4 rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-white/75 transition hover:bg-white/[0.06]">Clear search</button></div>}
            </section>}
            {!search && cat!=="All" && <><h2 className="mb-3 mt-7 text-xl font-black">{cat} on LOOMA</h2><Grid list={filtered}/></>}
            {!search && <>
              <Row title="Trending on LOOMA" list={top10} numbered icon={<TrendingUp className="h-5 w-5 text-[#A855F7]"/>}/>
              <Row title="Continue Watching" list={historyVideos} icon={<Clock className="h-5 w-5 text-[#A855F7]"/>}/>
              <Row title="Recommended for You" list={becauseWatched} icon={<Sparkles className="h-5 w-5 text-[#A855F7]"/>} emptyMessage={visibleVideos.length ? "No recommendations are available right now. Check back soon." : catalogueReady ? "There are no videos available yet. Check back soon." : "Loading videos…"}/>
              <Row title="New Releases" list={newReleases} icon={<Plus className="h-5 w-5 text-[#A855F7]"/>}/>
              <Row title="Most Popular" list={mostPopular} icon={<TrendingUp className="h-5 w-5 text-[#A855F7]"/>}/>
              {spotlightCreator && <section className="homepage-spotlight mt-10 overflow-hidden rounded-3xl border border-white/10 bg-[linear-gradient(115deg,rgba(124,92,255,.2),rgba(17,17,22,.95)_50%)] p-5 sm:p-7"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.24em] text-violet-300">Creator Spotlight</p><h2 className="mt-2 text-2xl font-black">{spotlightCreator.creator}</h2><p className="mt-1 text-sm text-white/55">{spotlightCreator.handle} · {spotlightVideos.length} videos on LOOMA</p></div><button onClick={()=>{setSearch(spotlightCreator.creator);setView("home");}} className="rounded-full border border-white/15 px-4 py-2 text-xs font-bold text-white/80 transition hover:bg-white/10">Explore creator <ChevronRight className="ml-1 inline h-3.5 w-3.5"/></button></div><div className="row-scroll no-scrollbar mt-5 flex gap-3 overflow-x-auto pb-4 pt-1 sm:gap-4">{spotlightVideos.map(video=><NetflixCard key={video.id} v={video}/>)}</div></section>}
              <section className="homepage-category-shelf mt-10"><div className="mb-4"><p className="text-[10px] font-bold uppercase tracking-[0.22em] text-violet-300">Picked for your taste</p><h2 className="mt-1 text-lg font-bold">Your Favourite Categories</h2></div><div className="flex flex-wrap gap-2">{categoryShelf.map(category=><button key={category} onClick={()=>setCat(category)} className="rounded-full border border-white/10 bg-[var(--surface)] px-4 py-2 text-sm font-medium text-white/75 transition hover:border-violet-400/50 hover:bg-violet-500/15 hover:text-white">{category}<span className="ml-2 text-xs text-white/40">{visibleVideos.filter(video=>video.category===category).length}</span></button>)}</div></section>
              <section className="mt-8"><div className="mb-3 flex items-center gap-2 px-1"><Zap className="h-5 w-5 text-[#A855F7]"/><h2 className="text-[17px] font-black sm:text-xl">SHORTS — VERTICAL</h2></div><div className="row-scroll no-scrollbar flex gap-3 overflow-x-auto pb-1">{visibleVideos.slice(0,6).map(v=><button key={v.id} onClick={()=>setView("shorts")} className="group relative h-[320px] w-[190px] shrink-0 snap-start overflow-hidden rounded-2xl border border-white/10 text-left" style={videoCoverStyle(v)}><div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent"/><div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black"><Play className="ml-0.5 h-5 w-5 fill-current"/></span></div><div className="absolute inset-x-3 bottom-3 text-white"><p className="text-[11px] font-bold uppercase tracking-widest text-white/70">{v.category}</p><p className="line2 mt-1 text-sm font-black leading-snug">{v.title}</p><p className="mt-1 text-xs text-white/70">{v.creator}</p></div></button>)}</div></section>
            </>}
            </div>
          </div>}

          {(view==="series" || view==="films") && <>
            <div className="rounded-3xl border border-white/10 bg-[#141417] p-6 sm:p-8" style={{background:`linear-gradient(120deg, rgba(124,92,255,.35), transparent 60%), ${view==="series"?GRADIENTS[1]:GRADIENTS[2]}`}}><p className="text-xs font-black tracking-[0.2em] text-[#C4B5FD]">{view==="series"?"LOOMA SERIES":"LOOMA FILMS"}</p><h1 className="hero-title mt-2 text-[clamp(32px,6vw,58px)] text-white">{view==="series"?"Stories that keep going":"Big nights, big films"}</h1><p className="mt-3 max-w-xl text-sm leading-relaxed text-white/80">{view==="series"?"Series, vlogs and creator journeys to follow episode by episode.":"Feature-length energy — music, tech, gaming and sport, cut for the big screen."}</p></div>
            <GenreChips/>
            <div className="mt-6"><Grid list={view==="series"?seriesVideos:filmVideos}/></div>
          </>}

          {view==="hub" && <><h1 className="hero-title text-[clamp(28px,5vw,44px)]">MY HUB</h1><p className="mt-1 text-sm text-[var(--muted)]">Everything you saved, liked and queued.</p><Row title="WATCH LATER" list={laterVideos} icon={<Clock className="h-5 w-5 text-[#A855F7]"/>}/><Row title="LIKED VIDEOS" list={likedVideos} icon={<ThumbsUp className="h-5 w-5 text-[#A855F7]"/>}/><section className="mt-8"><h2 className="mb-3 text-xl font-black">Your playlists</h2><div className="grid gap-3 sm:grid-cols-2">{playlists.map(p=><button key={p.id} onClick={()=>setView("playlists")} className="rounded-2xl border border-white/10 bg-[#141417] p-4 text-left hover:border-[#7C5CFF]"><p className="font-black [overflow-wrap:anywhere]">{p.name}</p><p className="mt-1 text-xs text-[var(--muted)]">{p.ids.length} videos • Tap to open</p></button>)}</div></section></>}

          {view==="watch" && selected && <>
            <button onClick={()=>setView("home")} className="mb-3 flex items-center gap-1 text-sm font-bold text-[var(--muted)]">← Back to browse</button>
            <div key={selected.id} className="watch-player-sticky overflow-hidden rounded-2xl border border-[#292D42] bg-[#080A12] shadow-[0_28px_90px_rgba(0,0,0,.65)] ring-1 ring-[#7546E8]/10 sm:rounded-3xl">
              <div className="relative aspect-video w-full overflow-hidden bg-[#080A12] ring-1 ring-inset ring-white/[0.04]" style={videoCoverStyle(selected)}>
                {selected.provider==="looma-engine" && selected.engineVideoId ?
                  <TrackedEnginePlayer key={selected.id} video={selected} sourceShelf={playbackSourceShelf} onViewCount={views=>{
                    setVideos(current=>current.map(video=>video.id===selected.id?{...video,views}:video));
                    setHistoryIds(current=>[selected.id,...current.filter(id=>id!==selected.id)].slice(0,40));
                  }} /> : selected.provider!=="looma-engine" && selected.playbackId ?
                  <TrackedMuxPlayer key={selected.id} video={selected} sourceShelf={playbackSourceShelf} onViewCount={views=>{
                    setVideos(current=>current.map(video=>video.id===selected.id?{...video,views}:video));
                    setHistoryIds(current=>[selected.id,...current.filter(id=>id!==selected.id)].slice(0,40));
                  }} /> :
                  <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/95 via-black/35 to-transparent p-5 sm:p-8">
                    <div className="max-w-xl text-white"><span className="rounded-full border border-white/15 bg-black/30 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em]">{selected.category}</span><h2 className="mt-4 text-2xl font-black sm:text-3xl">Playback unavailable</h2><p className="mt-2 text-sm leading-relaxed text-white/70">This catalogue entry does not have a published video file attached yet.</p></div>
                  </div>}
              </div>
            </div>
            <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div>
                <h1 className="text-[clamp(19px,3vw,28px)] font-black leading-tight [overflow-wrap:anywhere]">{selected.title}</h1>
                <div className="mt-1"><PublishedTime video={selected}/></div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button onClick={()=>{setSearch(selected.creator); setView("home");}} className="flex items-center gap-2"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-black text-white">{initials(selected.creator)}</span><span className="text-left"><span className="flex items-center gap-1 font-bold">{selected.creator}{selected.verified && <BadgeCheck className="h-4 w-4 text-[#A855F7]"/>}</span><span className="block text-xs text-[var(--muted)]">Creator on LOOMA</span></span></button>
                  <button onClick={()=>void toggleSub(selected)} className={`rounded-full px-4 py-2 text-sm font-bold ${isFollowing(selected)?"bg-[var(--surface2)]":"bg-[var(--primary)] text-white"}`}>{isFollowing(selected)?"Subscribed ✓":"Subscribe"}</button>
                  <div className="ml-auto flex flex-wrap gap-2">
                    <button onClick={()=>toggleLike(selected.id)} className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-bold ${liked.has(selected.id)?"bg-[var(--primary)] text-white":"bg-[var(--surface)]"}`}><ThumbsUp className="h-4 w-4"/> {fmt(selected.likes + (liked.has(selected.id)?1:0))}</button>
                    <button onClick={()=>{setShowShare(true); setShareText(`Watch “${selected.title}” on Looma — ${selected.creator}`); setShareUrl(getPublicVideoUrl(selected.id));}} className="flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-bold"><Share2 className="h-4 w-4"/> Share</button>
                    <button onClick={()=>setShowPlaylistPicker(!showPlaylistPicker)} className="flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-bold"><ListPlus className="h-4 w-4"/> Save</button>
                    <button onClick={()=>setShowReport(true)} className="flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-bold"><Flag className="h-4 w-4"/> Report</button>
                  </div>
                </div>
                {showPlaylistPicker && <div className="mt-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"><p className="font-bold">Save to playlist</p><div className="mt-2 flex flex-wrap gap-2">{playlists.map(p=><button key={p.id} onClick={()=>addToPlaylist(p.id)} className="rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-bold">{p.name} {p.ids.includes(selected.id)?"✓":""}</button>)}</div><div className="mt-3 flex gap-2"><input value={newPlaylistName} onChange={e=>setNewPlaylistName(e.target.value)} placeholder="New playlist name" className="min-w-0 flex-1 rounded-full border border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-sm outline-none"/><button onClick={createPlaylist} className="rounded-full bg-[var(--primary)] px-4 py-2 text-sm font-bold text-white">Create</button></div></div>}
                <div className="mt-4 rounded-2xl border border-[#292D42] bg-[#111426] p-5 shadow-[0_12px_35px_rgba(0,0,0,0.16)]"><p className="text-sm font-bold text-[#E8EAF3]">{fmt(selected.views)} views • {selected.category}</p><p className="mt-2 text-sm leading-relaxed text-[var(--muted)] [overflow-wrap:anywhere]">{selected.desc}</p><div className="mt-3 flex gap-2"><button onClick={()=>toggleWatchLater(selected.id)} className="rounded-full bg-[var(--surface2)] px-3 py-1.5 text-xs font-bold">{watchLater.has(selected.id)?"In My List ✓":"Add to My List"}</button><button onClick={()=>{setView("studio");}} className="rounded-full bg-[var(--surface2)] px-3 py-1.5 text-xs font-bold">Creator Studio</button></div></div>
                <section className="mt-7 rounded-2xl border border-[#292D42] bg-[#111426]/60 p-4 sm:p-5">
                  {(() => {
                    const videoComments=comments.filter(c=>c.videoId===selectedCommentVideoId);
                    const topLevelComments=videoComments.filter(c=>!c.parentCommentId);
                    const repliesFor=(id:string)=>videoComments.filter(c=>c.parentCommentId===id);
                    return <>
                      <h2 className="font-black">{videoComments.length} Comments</h2>
                      <div className="mt-3 flex gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-black text-white">{initials(profile.displayName)}</div>
                        <div className="min-w-0 flex-1">
                          {replyingTo && <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted)]">
                            <span>Replying to <b className="text-[var(--text)]">{replyingTo.author}</b></span>
                            <button onClick={()=>{setReplyingTo(null);setCommentText("");}} className="font-bold">Cancel reply</button>
                          </div>}
                          <input value={commentText} onChange={e=>setCommentText(e.target.value)} onKeyDown={e=>{if(e.key==="Enter") addComment();}} placeholder={replyingTo?`Reply to ${replyingTo.author}…`:"Add a comment…"} className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-sm outline-none focus:border-[var(--primary)]"/>
                          <div className="mt-2 flex justify-end gap-2">
                            <button onClick={()=>{setCommentText("");setReplyingTo(null);}} className="rounded-full px-3 py-1.5 text-xs font-bold">Cancel</button>
                            <button onClick={addComment} className="flex items-center gap-1 rounded-full bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white"><Send className="h-3.5 w-3.5"/> {replyingTo?"Reply":"Comment"}</button>
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 space-y-5">
                        {topLevelComments.map(c=>{
                          const replies=repliesFor(c.id);
                          const expanded=expandedReplies.has(c.id);
                          return <div key={c.id}>
                            <div className="flex gap-3">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-xs font-black">{initials(c.author)}</div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm"><b>{c.author}</b> <span className="text-xs text-[var(--muted)]">{c.time}</span></p>
                                <p className="mt-1 text-sm leading-relaxed [overflow-wrap:anywhere]">{c.text}</p>
                                <div className="mt-2 flex flex-wrap items-center gap-4">
                                  <button onClick={()=>toggleCommentLike(c.id)} className="flex items-center gap-1 text-xs font-bold text-[var(--muted)]"><Heart className="h-3.5 w-3.5"/> {c.likes}</button>
                                  <button onClick={()=>{setReplyingTo(c);setCommentText("");}} className="text-xs font-bold text-[var(--muted)] hover:text-[var(--primary)]">Reply</button>
                                  {replies.length>0 && <button onClick={()=>setExpandedReplies(current=>{const next=new Set(current);if(next.has(c.id))next.delete(c.id);else next.add(c.id);return next;})} className="text-xs font-bold text-[var(--primary)]">{expanded?"Hide replies":`View ${replies.length} ${replies.length===1?"reply":"replies"}`}</button>}
                                </div>
                              </div>
                            </div>
                            {expanded && replies.length>0 && <div className="ml-10 mt-3 space-y-3 border-l-2 border-[var(--line)] pl-4">
                              {replies.map(reply=><div key={reply.id} className="flex gap-3">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-[11px] font-black">{initials(reply.author)}</div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm"><b>{reply.author}</b> <span className="text-xs text-[var(--muted)]">{reply.time}</span></p>
                                  <p className="mt-1 text-sm leading-relaxed [overflow-wrap:anywhere]">{reply.text}</p>
                                  <button onClick={()=>toggleCommentLike(reply.id)} className="mt-2 flex items-center gap-1 text-xs font-bold text-[var(--muted)]"><Heart className="h-3.5 w-3.5"/> {reply.likes}</button>
                                </div>
                              </div>)}
                            </div>}
                          </div>;
                        })}
                      </div>
                    </>;
                  })()}
                </section>
              </div>
              <aside className="space-y-1"><h3 className="mb-4 flex items-center gap-2 text-base font-extrabold tracking-tight text-[#E8EAF3]"><span className="h-5 w-1 rounded-full bg-[#7546E8]"/> Up Next</h3>{upNext.length ? <div className="space-y-3">{upNext.map(v=><button key={v.id} onClick={()=>openVideo(v,"up_next")} className="group flex w-full gap-3 rounded-xl border border-transparent p-2 text-left transition duration-200 hover:border-[#7546E8]/25 hover:bg-[#191D32]"><span className="relative flex aspect-video w-36 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 transition duration-300 group-hover:border-[#A78BFA]/50" style={videoCoverStyle(v)}><Play className="h-5 w-5 fill-white text-white"/><span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] text-white">{v.duration}</span></span><span className="min-w-0"><span className="line2 block text-sm font-bold leading-snug [overflow-wrap:anywhere]">{v.title}</span><span className="mt-1 block text-xs text-[var(--muted)]">{v.creator}</span><span className="text-xs text-[var(--muted)]">{fmt(v.views)} views</span></span></button>)}</div> : <p className="rounded-xl bg-[var(--surface)] p-3 text-sm text-[var(--muted)]">No other published videos yet. Check back soon.</p>}<h3 className="mb-3 mt-7 flex items-center gap-2 text-base font-extrabold tracking-tight text-[#E8EAF3]"><span className="h-5 w-1 rounded-full bg-[#7546E8]"/> More like this</h3><div className="row-scroll no-scrollbar flex gap-3 overflow-x-auto pb-1">{publishedVideos.filter(v=>v.id!==selected.id).slice(0,6).map(v=><NetflixCard key={v.id} v={v} widthClass="w-[200px]" sourceShelf="more_like_this"/>)}</div></aside>
            </div>
          </>}

          {view==="shorts" && <section><div className="mb-4 flex items-center justify-between"><div><h2 className="flex items-center gap-2 text-2xl font-black"><Zap className="text-[var(--primary)]"/> Shorts</h2><p className="text-sm text-[var(--muted)]">Scroll for quick Looma moments.</p></div><button onClick={()=>setShortPlaying(!shortPlaying)} className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-bold">{shortPlaying?"Pause":"Play"}</button></div>
            <div className="mx-auto max-w-[380px]"><div className="h-[62dvh] overflow-y-auto rounded-[28px] border border-white/10 snap-y no-scrollbar">
              {visibleVideos.slice(0,6).map((v,i)=><div key={v.id} className="relative flex h-[62dvh] flex-col justify-end overflow-hidden p-4 snap-item" style={videoCoverStyle(v)}>
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/20"/>
                <button onClick={()=>{const n=!shortPlaying; setShortIdx(i); setShortPlaying(n); if(n) playPreviewTone();}} className="absolute inset-0" aria-label="Toggle short playback"/>
                <div className="relative text-white"><span className="rounded-full bg-[#7C5CFF] px-2.5 py-1 text-[11px] font-bold">{v.category} • {shortIdx===i && shortPlaying?"PLAYING":"PAUSED"}</span><h3 className="mt-2 text-lg font-black leading-snug [overflow-wrap:anywhere]">{v.title}</h3><p className="mt-1 text-sm text-white/80">{v.creator} • {fmt(v.views)} views</p>
                  <div className="mt-3 flex gap-2"><button onClick={()=>void toggleSub(v)} className="rounded-full bg-white px-3 py-1.5 text-xs font-black text-black">{isFollowing(v)?"Following":"Follow"}</button><button onClick={()=>openVideo(v,"shorts")} className="rounded-full border border-white/50 px-3 py-1.5 text-xs font-bold">Open full video</button></div>
                </div>
                <div className="absolute bottom-20 right-3 flex flex-col gap-3"><button onClick={()=>void toggleLike(v.id)} className="flex flex-col items-center rounded-full bg-black/40 p-3 backdrop-blur"><Heart className={`h-5 w-5 ${liked.has(v.id)?"fill-red-500 text-red-500":"text-white"}`}/><span className="text-[11px] text-white">{fmt(v.likes)}</span></button><button onClick={()=>openVideo(v,"shorts")} className="flex flex-col items-center rounded-full bg-black/40 p-3 backdrop-blur"><MessageCircle className="h-5 w-5 text-white"/><span className="text-[11px] text-white">Comment</span></button><button onClick={()=>{setShowShare(true); setShareText(`Looma Short: ${v.title}`); setShareUrl(getPublicVideoUrl(v.id));}} className="flex flex-col items-center rounded-full bg-black/40 p-3 backdrop-blur"><Share2 className="h-5 w-5 text-white"/><span className="text-[11px] text-white">Share</span></button></div>
              </div>)}
            </div><div className="mt-3 flex justify-center gap-2">{visibleVideos.slice(0,6).map((v,i)=><button key={v.id} onClick={()=>setShortIdx(i)} className={`h-2 rounded-full transition-all ${shortIdx===i?"w-7 bg-[var(--primary)]":"w-2 bg-[var(--line)]"}`}/>)}</div></div></section>}

          {view==="subs" && <><h2 className="text-2xl font-black">Subscriptions</h2><p className="mt-1 text-sm text-[var(--muted)]">New videos from creators you follow.</p><div className="mt-4 flex flex-wrap gap-2">{creators.map(c=><button key={c.creatorId??c.creator} onClick={()=>void toggleSub(c)} className={`rounded-full px-3 py-2 text-xs font-bold ${isFollowing(c)?"bg-[var(--primary)] text-white":"bg-[var(--surface)]"}`}>{c.creator} {isFollowing(c)?"✓":"+"}</button>)}</div><div className="mt-5"><Grid list={subVideos}/></div></>}
          {view==="history" && <><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-black">History</h2><p className="mt-1 text-sm text-[var(--muted)]">Videos you watched on Looma.</p></div><button onClick={()=>void clearHistory()} className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-bold">Clear history</button></div><div className="mt-5"><Grid list={historyVideos}/></div></>}
          {view==="playlists" && <><h2 className="text-2xl font-black">Playlists</h2><div className="mt-4 flex gap-2"><input value={newPlaylistName} onChange={e=>setNewPlaylistName(e.target.value)} placeholder="Name a new playlist" className="min-w-0 flex-1 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-sm outline-none"/><button onClick={createPlaylist} className="rounded-full bg-[var(--primary)] px-4 py-2 text-sm font-bold text-white">Create playlist</button></div><div className="mt-5 space-y-4">{playlists.map(p=>{const vs=visibleVideos.filter(v=>p.ids.includes(v.id)); return <div key={p.id} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"><div className="flex items-center justify-between"><h3 className="font-black [overflow-wrap:anywhere]">{p.name}</h3><span className="text-xs text-[var(--muted)]">{vs.length} videos</span></div>{vs.length?<div className="mt-3 grid gap-3 sm:grid-cols-2">{vs.map(v=><button key={v.id} onClick={()=>openVideo(v,"playlists")} className="flex gap-3 rounded-xl p-1 text-left hover:bg-[var(--surface2)]"><span className="flex h-14 w-24 shrink-0 items-center justify-center rounded-lg" style={videoCoverStyle(v)}><Play className="h-4 w-4 fill-white text-white"/></span><span className="min-w-0"><span className="line2 block text-sm font-bold [overflow-wrap:anywhere]">{v.title}</span><span className="text-xs text-[var(--muted)]">{v.creator}</span></span></button>)}</div>:<p className="mt-2 text-sm text-[var(--muted)]">Empty for now — save a video from its Watch page.</p>}</div>;})}</div></>}
          {view==="later" && <><h2 className="text-2xl font-black">My List</h2><p className="mt-1 text-sm text-[var(--muted)]">Your saved favourites, ready whenever you are.</p><div className="mt-5"><Grid list={laterVideos}/></div></>}
          {view==="liked" && <><h2 className="text-2xl font-black">Liked Videos</h2><p className="mt-1 text-sm text-[var(--muted)]">Everything you gave a thumbs-up.</p><div className="mt-5"><Grid list={likedVideos}/></div></>}

          {view==="studio" && <><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-2xl font-black">Creator Studio</h2><p className="mt-1 text-sm text-[var(--muted)]">Manage your uploads and publishing status.</p></div><div className="flex gap-2"><Link href="/studio" className="rounded-full bg-[var(--surface2)] px-4 py-2.5 text-sm font-bold">Analytics dashboard</Link><button onClick={()=>setShowUpload(true)} className="netflix-gradient flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-white"><Plus className="h-4 w-4"/> New video</button></div></div>
            {pendingUploads.length>0&&<div className="mt-4 rounded-2xl border border-amber-400/30 bg-[var(--surface)] p-5"><h3 className="font-black">Pending uploads</h3><p className="mt-1 text-xs text-[var(--muted)]">These records are saved to your account and will stay here while Mux finishes processing.</p><div className="mt-3 divide-y divide-[var(--line)]">{pendingUploads.map(upload=><div key={upload.recordId??upload.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{upload.title}</p><p className="text-xs text-[var(--muted)]">{upload.status==="failed"?"Failed":"Processing"}{upload.failureReason?` · ${upload.failureReason}`:""}</p></div>{upload.status==="pending"&&<button disabled={checkingUploadIds.has(upload.recordId??upload.id)} onClick={()=>void refreshPendingUpload(upload)} className="rounded-full bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">{checkingUploadIds.has(upload.recordId??upload.id)?"Checking…":"Check status"}</button>}</div>)}</div></div>}
            <div className="mt-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="flex items-center gap-2 font-black"><Upload className="h-4 w-4 text-[var(--primary)]"/> My Uploads</h3><p className="mt-1 text-xs text-[var(--muted)]">Cloud videos are saved to your LOOMA account. Metadata-only previews stay on this device.</p></div><span className="rounded-full bg-[var(--surface2)] px-3 py-1 text-xs font-bold">{myVideos.filter(video=>video.playbackId||(video.provider==="looma-engine"&&video.engineVideoId)).length} published videos • {myVideos.filter(video=>video.localOnly).length} local previews</span></div>{myVideos.length===0 ? <p className="mt-4 text-sm text-[var(--muted)]">No uploads yet. Use Publish a video to create your first saved entry.</p> : <div className="mt-4 divide-y divide-[var(--line)]">{myVideos.map(v=><div key={v.id} className="flex items-center gap-3 py-3"><span className="flex h-14 w-24 shrink-0 items-center justify-center rounded-lg" style={videoCoverStyle(v)}><Play className="h-5 w-5 fill-white text-white"/></span><div className="min-w-0 flex-1"><p className="truncate font-bold [overflow-wrap:anywhere]">{v.title}</p><p className="text-xs text-[var(--muted)]">{v.category} • {fmt(v.views)} views • {v.localOnly?"local device preview":"LOOMA account record"}</p><PublishedTime video={v}/></div><button onClick={()=>openVideo(v)} className="rounded-full bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-white">{v.localOnly?"View":"Play"}</button><button onClick={()=>deleteVideo(v)} className="rounded-full bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-400">Delete</button></div>)}</div>}</div>
            <div className="mt-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"><h3 className="font-black">Your videos</h3>{myVideos.length===0 && <p className="mt-3 text-sm text-[var(--muted)]">No uploads yet. Publish your first video to see it here and in the feed.</p>}<div className="mt-3 divide-y divide-[var(--line)]">{myVideos.map(v=><div key={v.id} className="flex items-center gap-3 py-3"><span className="flex h-14 w-24 shrink-0 items-center justify-center rounded-lg" style={videoCoverStyle(v)}><Play className="h-5 w-5 fill-white text-white"/></span><div className="min-w-0 flex-1"><p className="truncate font-bold [overflow-wrap:anywhere]">{v.title}</p><p className="text-xs text-[var(--muted)]">{v.category} • {fmt(v.views)} views • {v.status==="published"?"Published":v.status==="failed"?"Failed":"Processing"}</p></div><button onClick={()=>{setEditing(v); setEditTitle(v.title); setEditDesc(v.desc); setEditCategory(v.category);}} className="rounded-full p-2 hover:bg-[var(--surface2)]" aria-label="Edit video"><Pencil className="h-4 w-4"/></button><button onClick={()=>deleteVideo(v)} className="rounded-full p-2 hover:bg-[var(--surface2)]" aria-label="Delete video"><Trash2 className="h-4 w-4 text-red-400"/></button></div>)}</div></div></>}

          {view==="settings" && <><h2 className="text-2xl font-black">Settings</h2><p className="mt-1 text-sm text-[var(--muted)]">Make Looma yours.</p><div className="mt-5 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5"><h3 className="font-black">Appearance</h3><div className="mt-4 flex items-center justify-between rounded-xl bg-[var(--surface2)] px-4 py-3"><span className="flex items-center gap-2 text-sm font-bold">{dark?<Moon/>:<Sun/>} {dark?"Dark mode":"Light mode"}</span><button onClick={()=>void toggleDarkMode()} className={`relative h-7 w-12 rounded-full ${dark?"bg-[var(--primary)]":"bg-gray-300"}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${dark?"left-6":"left-1"}`}/></button></div><p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">Dark is the Looma default — deep ink with purple energy.</p></div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5"><h3 className="font-black">Creator profile</h3><label className="mt-4 block text-xs font-bold">Display name</label><input value={settingsName} onChange={e=>setSettingsName(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none"/><label className="mt-3 block text-xs font-bold">Username</label><input value={settingsHandle} onChange={e=>setSettingsHandle(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none"/><label className="mt-3 block text-xs font-bold">Bio</label><textarea value={settingsBio} onChange={e=>setSettingsBio(e.target.value)} rows={3} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none"/><button onClick={()=>void saveSettings()} className="mt-4 w-full rounded-full bg-[var(--primary)] py-2.5 text-sm font-bold text-white">Save profile {profileSaved?"✓":""}</button><p className="mt-2 text-center text-xs text-[var(--muted)]">Public creator details are saved to your authenticated LOOMA account.</p></div>
          </div></>}

          {view==="cloud" && <><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-2xl font-black"><Cloud className="text-[var(--primary)]"/> Real Upload Setup</h2><p className="mt-1 text-sm text-[var(--muted)]">Mux direct uploads are enabled through server environment variables.</p></div><span className="flex items-center gap-2 rounded-full bg-green-400/15 px-4 py-2 text-xs font-black text-green-300"><Cloud className="h-4 w-4"/> MUX CONNECTED</span></div><div className="mt-5 grid gap-4 lg:grid-cols-2"><div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5"><h3 className="font-black">What works right now</h3><p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">Mux — Everyone creates a signed direct upload, processes the MP4, WebM or MOV file, and returns a public playback ID for the Looma player.</p><div className="mt-4 space-y-2 text-sm"><p><b>Metadata-only:</b> Local preview saved on this device; not publicly published.</p><p><b>Mux — Everyone:</b> Direct video upload — connected</p><p><b>Video file upload:</b> MP4 / WebM / MOV</p></div><button onClick={()=>setShowUpload(true)} className="netflix-gradient mt-5 w-full rounded-full py-2.5 text-sm font-bold text-white">Open Uploader</button></div><div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5"><h3 className="font-black">Security</h3><p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">The Mux token secret is used only in server route handlers. If these credentials were shared in chat or another untrusted channel, rotate them in Mux before production use.</p></div></div></>}

          {view==="admin" && <><h2 className="flex items-center gap-2 text-2xl font-black"><ShieldCheck className="text-[var(--primary)]"/> Admin</h2><p className="mt-1 text-sm text-[var(--muted)]">Moderate the catalogue, creators and reports.</p><div className="mt-5 grid gap-3 sm:grid-cols-3"><div className="rounded-2xl bg-[var(--surface)] p-4"><p className="text-2xl font-black">{visibleVideos.length}</p><p className="text-xs text-[var(--muted)]">Videos</p></div><div className="rounded-2xl bg-[var(--surface)] p-4"><p className="text-2xl font-black">{creators.length+1}</p><p className="text-xs text-[var(--muted)]">Creators</p></div><div className="rounded-2xl bg-[var(--surface)] p-4"><p className="text-2xl font-black">{reports.length}</p><p className="text-xs text-[var(--muted)]">Open reports</p></div></div><div className="mt-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"><h3 className="font-black">All videos</h3><div className="mt-3 divide-y divide-[var(--line)]">{visibleVideos.map(v=><div key={v.id} className="flex items-center gap-3 py-2.5"><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold [overflow-wrap:anywhere]">{v.title}</span><span className="text-xs text-[var(--muted)]">{v.creator} • {v.category}</span></span><button onClick={()=>openVideo(v)} className="rounded-full bg-[var(--surface2)] px-3 py-1.5 text-xs font-bold">View</button><button onClick={()=>deleteVideo(v)} className="rounded-full bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-400">Delete</button></div>)}</div></div><div className="mt-4 grid gap-4 md:grid-cols-2"><div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"><h3 className="font-black">Creators</h3><div className="mt-3 space-y-2">{creators.map(c=><div key={c.creator} className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--primary)] text-[10px] font-black text-white">{initials(c.creator)}</span>{c.creator}</span><span className="text-xs text-[var(--muted)]">{c.handle}</span></div>)}</div></div><div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"><h3 className="font-black">Reports</h3>{reports.map(r=><div key={r.id} className="mt-3 rounded-xl bg-[var(--surface2)] p-3"><p className="text-sm font-bold [overflow-wrap:anywhere]">{r.videoTitle}</p><p className="text-xs text-[var(--muted)]">{r.reason} • {r.time}</p><div className="mt-2 flex gap-2"><button onClick={()=>{setReports(rs=>rs.filter(x=>x.id!==r.id)); toast("Report resolved");}} className="rounded-full bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-white">Resolve</button><button onClick={()=>{setReports(rs=>rs.filter(x=>x.id!==r.id)); toast("Report dismissed");}} className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-bold">Dismiss</button></div></div>)}{reports.length===0 && <p className="mt-3 text-sm text-[var(--muted)]">No open reports.</p>}</div></div></>}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-[var(--line)] bg-[#0A0A0C] px-2 py-2 lg:hidden">
        {[{k:"home",label:"Home",icon:Home},{k:"shorts",label:"Shorts",icon:Zap},{k:"studio",label:"Studio",icon:Clapperboard},{k:"hub",label:"Hub",icon:Bookmark},{k:"settings",label:"Settings",icon:SettingsIcon}].map(n=>{const I=n.icon; return <button key={n.k} onClick={()=>setView(n.k)} className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold ${view===n.k?"text-[#A855F7]":"text-[var(--muted)]"}`}><I className="h-5 w-5"/>{n.label}</button>;})}
        <button onClick={()=>setShowUpload(true)} className="flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold text-[var(--muted)]"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary)] text-white"><Plus className="h-4 w-4"/></span>Upload</button>
      </nav>
      <div className="h-16 lg:hidden"/>

      <div className="pointer-events-none fixed bottom-20 left-1/2 z-[70] flex w-full max-w-sm -translate-x-1/2 flex-col items-center gap-2 px-4 lg:bottom-6">{toasts.map(t=><div key={t.id} className="flex w-full items-center gap-2 rounded-full bg-[#17131F] px-4 py-2.5 text-sm font-semibold text-white shadow-2xl"><CircleCheck className="h-4 w-4 shrink-0 text-green-400"/><span className="[overflow-wrap:anywhere]">{t.msg}</span></div>)}</div>

      {detail && <div className="fixed inset-0 z-[60] overflow-y-auto bg-black/85 pt-[max(1rem,var(--safe-area-inset-top))] backdrop-blur-sm"><div className="min-h-full flex items-start justify-center p-3 sm:p-6"><div className="w-full max-w-4xl overflow-hidden rounded-3xl border border-white/10 bg-[#111116] shadow-[0_30px_100px_rgba(0,0,0,.7)] animate-[fadeUp_.25s_ease-out]">
        <div className="relative aspect-video w-full" style={videoCoverStyle(detail)}><div className="absolute inset-0 bg-gradient-to-t from-[#111116] via-black/10 to-transparent"/><button onClick={()=>setDetail(null)} className="absolute right-4 top-4 rounded-full border border-white/10 bg-black/55 p-2 text-white backdrop-blur transition hover:bg-[var(--primary)]" aria-label="Close details"><X className="h-5 w-5"/></button><div className="absolute bottom-5 left-5 right-5 sm:bottom-8 sm:left-8"><span className="rounded-full border border-white/15 bg-black/35 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-violet-200">{detail.category} · LOOMA</span><h2 className="mt-3 max-w-3xl text-[clamp(24px,5vw,46px)] font-black leading-tight text-white [overflow-wrap:anywhere]">{detail.title}</h2></div></div>
        <div className="p-5 sm:p-8"><div className="flex flex-wrap items-center gap-2"><button onClick={()=>openVideo(detail,"video_details")} className="netflix-gradient flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-black text-white transition hover:brightness-110"><Play className="h-4 w-4 fill-current"/> Watch Now</button><button onClick={()=>void toggleWatchLater(detail.id)} className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/10">{watchLater.has(detail.id)?<Check className="h-4 w-4"/>:<Plus className="h-4 w-4"/>} {watchLater.has(detail.id)?"In My List":"Add to My List"}</button><button onClick={()=>void toggleLike(detail.id)} aria-label="Like this video" className={`flex h-10 w-10 items-center justify-center rounded-xl border ${liked.has(detail.id)?"border-[#A855F7] bg-[var(--primary)] text-white":"border-white/15 bg-white/[0.06] text-white"}`}><ThumbsUp className="h-4 w-4"/></button><button onClick={()=>void toggleSub(detail)} className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/10">{isFollowing(detail)?"Following":"Follow creator"}</button></div>
        <div className="mt-5 grid gap-5 md:grid-cols-[1fr_220px]"><div><p className="text-xs font-bold text-violet-200">{detail.duration} <span className="px-1 text-white/35">•</span> {fmt(detail.views)} views <span className="px-1 text-white/35">•</span> {fmt(detail.likes)} likes</p><p className="mt-3 text-sm leading-relaxed text-white/75 [overflow-wrap:anywhere]">{detail.desc}</p></div><div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4 text-sm"><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">Creator</p><button onClick={()=>{setSearch(detail.creator);setDetail(null);setView("home");}} className="mt-2 flex items-center gap-3 text-left"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-700 text-xs font-black text-white">{initials(detail.creator)}</span><span className="font-bold text-white">{detail.creator}</span></button><p className="mt-2 text-xs text-white/50">{detail.handle}</p></div></div>
        <h3 className="mt-8 font-bold text-white">More Like This</h3><div className="row-scroll no-scrollbar mt-3 flex gap-3 overflow-x-auto overflow-y-hidden pb-4 pt-1">{similarToDetail.map(v=><NetflixCard key={v.id} v={v} widthClass="w-[200px]"/>)}</div></div>
      </div></div></div>}

      {showUpload && (
        <div className="fixed inset-0 z-[60] overflow-y-auto bg-black/70 p-4 pt-[max(1rem,var(--safe-area-inset-top))]">
          <div className="flex min-h-full items-center justify-center">
            <div className="w-full max-w-3xl overflow-hidden rounded-3xl bg-[var(--surface)] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[var(--line)] p-5">
                <div>
                  <h3 className="text-lg font-black">Upload to Looma</h3>
                  <p className="text-xs text-[var(--muted)]">Publish your video with a custom thumbnail and playback settings.</p>
                </div>
                <button onClick={closeUpload} disabled={uploadStage === "uploading" || uploadStage === "processing"} className="rounded-full p-2 hover:bg-[var(--surface2)] disabled:cursor-not-allowed disabled:opacity-40" aria-label="Close uploader"><X/></button>
              </div>

              {uploadStage === "form" && (
                <div className="grid max-h-[78dvh] gap-5 overflow-y-auto p-5 lg:grid-cols-[1.2fr_0.8fr]">
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="upload-title" className="text-xs font-bold">Title *</label>
                      <input id="upload-title" value={uploadTitle} onChange={event=>setUploadTitle(event.target.value)} maxLength={120} placeholder="Give your video a title" className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none"/>
                    </div>
                    <div>
                      <label htmlFor="upload-description" className="text-xs font-bold">Description</label>
                      <textarea id="upload-description" value={uploadDesc} onChange={event=>setUploadDesc(event.target.value)} rows={4} maxLength={5000} placeholder="What is this video about?" className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none"/>
                    </div>
                    <div>
                      <label htmlFor="upload-category" className="text-xs font-bold">Category</label>
                      <select id="upload-category" value={uploadCat} onChange={event=>setUploadCat(event.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none"><option value="">Select a category</option>{CATS.filter(category=>category!=="All").map(category=><option key={category}>{category}</option>)}</select>
                    </div>
                    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Upload mode">
                      <button onClick={()=>setUploadMode("cloud")} className={`rounded-full py-2.5 text-sm font-bold ${uploadMode==="cloud"?"bg-[var(--primary)] text-white":"bg-[var(--surface2)]"}`}>Upload video file</button>
                      <button onClick={()=>setUploadMode("local")} className={`rounded-full py-2.5 text-sm font-bold ${uploadMode==="local"?"bg-[var(--primary)] text-white":"bg-[var(--surface2)]"}`}>Local metadata preview</button>
                    </div>
                    {uploadMode==="cloud" && <div>
                      <p className="mb-2 text-xs font-bold">Upload provider</p>
                      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Upload provider">
                        <button type="button" aria-pressed={uploadProvider==="looma-engine"} onClick={()=>setUploadProvider("looma-engine")} className={`rounded-full py-2.5 text-sm font-bold ${uploadProvider==="looma-engine"?"bg-[var(--primary)] text-white":"bg-[var(--surface2)]"}`}>LOOMA Video Engine</button>
                        <button type="button" aria-pressed={uploadProvider==="mux"} onClick={()=>setUploadProvider("mux")} className={`rounded-full py-2.5 text-sm font-bold ${uploadProvider==="mux"?"bg-[var(--primary)] text-white":"bg-[var(--surface2)]"}`}>Mux</button>
                      </div>
                    </div>}
                    {uploadMode === "cloud" && (
                      <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4">
                        <label htmlFor="video-file" className="block text-xs font-bold">Video file · MP4, WebM, or MOV</label>
                        <input id="video-file" type="file" accept="video/mp4,video/webm,video/quicktime" onChange={event=>{const file=event.target.files?.[0]??null;if(file&&file.type&&!["video/mp4","video/webm","video/quicktime"].includes(file.type)){toast("Choose an MP4, WebM, or MOV video");event.target.value="";setUploadFile(null);return;}setUploadFile(file);}} className="block w-full text-xs file:mr-3 file:rounded-full file:border-0 file:bg-[var(--primary)] file:px-3 file:py-2 file:font-bold file:text-white"/>
                        {uploadFile && <p className="break-all text-xs text-[var(--muted)]">{uploadFile.name} · {(uploadFile.size / (1024 * 1024)).toFixed(1)} MB</p>}
                      </div>
                    )}
                    {uploadMode === "local" && <p className="rounded-xl bg-[var(--surface2)] p-3 text-xs leading-relaxed text-[var(--muted)]">Save a video listing without uploading a video file.</p>}
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor="thumbnail-file" className="text-xs font-bold">Custom thumbnail</label>
                        {uploadThumbnail && <button onClick={()=>setUploadThumbnail(null)} className="text-xs font-bold text-[var(--muted)]">Remove</button>}
                      </div>
                      <div className="mt-3 flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface2)] bg-cover bg-center" style={uploadThumbnail?{backgroundImage:`url("${uploadThumbnail}")`}:undefined}>
                        {!uploadThumbnail && <div className="px-4 text-center text-xs text-[var(--muted)]">Thumbnail preview<br/>JPG, PNG, or WebP · up to 5 MB</div>}
                      </div>
                      <input id="thumbnail-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>{const file=event.target.files?.[0];if(!file){setUploadThumbnail(null);return;}void optimizeThumbnail(file).then(setUploadThumbnail).catch(error=>{setUploadThumbnail(null);toast(error instanceof Error?error.message:"Could not process thumbnail");});}} className="mt-3 block w-full text-xs file:mr-3 file:rounded-full file:border-0 file:bg-[var(--surface2)] file:px-3 file:py-2 file:font-bold"/>
                      <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">Images are resized and optimized before saving.</p>
                    </div>

                    {uploadMode === "cloud" && uploadProvider==="mux" ? (
                      <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4">
                        <h4 className="text-xs font-black">Mux processing settings</h4>
                        <div>
                          <label htmlFor="video-quality" className="text-xs font-bold">Encoding quality</label>
                          <select id="video-quality" value={uploadQuality} onChange={event=>{const quality=event.target.value;if(quality==="basic"||quality==="plus"||quality==="premium")setUploadQuality(quality);}} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm"><option value="basic">Basic · standard</option><option value="plus">Plus · higher quality</option><option value="premium">Premium · highest quality</option></select>
                        </div>
                        <label className="flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked={uploadNormalizeAudio} onChange={event=>setUploadNormalizeAudio(event.target.checked)} className="accent-[var(--primary)]"/> Normalize audio loudness</label>
                        <div>
                          <label htmlFor="thumbnail-time" className="text-xs font-bold">Mux thumbnail frame (seconds)</label>
                          <input id="thumbnail-time" type="number" min="0" max="3600" step="1" value={uploadThumbnailTime} onChange={event=>setUploadThumbnailTime(event.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm"/>
                          <p className="mt-1 text-[11px] text-[var(--muted)]">Used as the player poster when no custom image is set.</p>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="text-xs font-bold">Fallback cover style</label>
                        <div className="mt-2 grid grid-cols-3 gap-2">{GRADIENTS.map((gradient,index)=><button key={index} onClick={()=>setUploadGrad(index)} className={`relative aspect-video rounded-xl border-2 ${uploadGrad===index?"border-[var(--primary)]":"border-transparent"}`} style={{background:gradient}} aria-label={`Cover style ${index+1}`}>{uploadGrad===index&&<span className="absolute inset-0 flex items-center justify-center"><Check className="h-5 w-5 text-white"/></span>}</button>)}</div>
                      </div>
                    )}

                    <button onClick={publishVideo} disabled={uploadStage!=="form"} className="netflix-gradient w-full rounded-full py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50">{uploadMode==="local"?"Save local preview":`Upload video to ${uploadProvider==="mux"?"Mux":"LOOMA Video Engine"}`}</button>
                  </div>
                </div>
              )}

              {uploadStage === "uploading" && <div className="p-8 text-center" role="status" aria-live="polite"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--primary)]/15"><Upload className="h-6 w-6 text-[var(--primary)]"/></div><h4 className="mt-4 font-black">Uploading to {uploadProvider==="mux"?"Mux":"LOOMA Video Engine"}</h4><p className="mt-1 text-sm text-[var(--muted)]">Keep this window open while your video is sent securely.</p><div className="mx-auto mt-5 max-w-md"><div className="mb-2 flex justify-between text-xs font-bold"><span>Video upload</span><span>{uploadProgress}%</span></div><div className="h-2 overflow-hidden rounded-full bg-[var(--surface2)]"><div className="h-full rounded-full bg-[var(--primary)] transition-[width]" style={{width:`${uploadProgress}%`}}/></div></div></div>}
              {uploadStage === "processing" && <div className="flex flex-col items-center p-10 text-center" role="status" aria-live="polite"><div className="h-10 w-10 animate-spin rounded-full border-4 border-[var(--line)] border-t-[var(--primary)]"/><h4 className="mt-4 font-black">{uploadMode==="cloud"?`Processing your video with ${uploadProvider==="mux"?"Mux":"LOOMA Video Engine"}…`:"Saving your video entry…"}</h4><p className="mt-1 max-w-md text-sm text-[var(--muted)]">{uploadMode==="cloud"?`${uploadProvider==="mux"?"Mux":"LOOMA Video Engine"} is preparing your video for playback. This can take a few minutes.`:"Saving the title, description, and cover."}</p></div>}
              {uploadStage === "pending" && <div className="p-8 text-center"><Clock className="mx-auto h-12 w-12 text-amber-400"/><h4 className="mt-3 font-black">Upload saved · Processing</h4><p className="mt-2 text-sm text-[var(--muted)]">{uploadError}</p><div className="mt-5 flex flex-col gap-2"><button onClick={()=>{const upload=pendingUploads.find(item=>item.id===activeUploadId);if(upload)void refreshPendingUpload(upload,true);}} className="rounded-full bg-[var(--primary)] py-3 text-sm font-bold text-white">Check Mux status</button><button onClick={()=>{closeUpload();setView("studio");}} className="rounded-full bg-[var(--surface2)] py-3 text-sm font-bold">Go to Studio</button><button onClick={closeUpload} className="rounded-full py-2 text-sm font-bold">Close</button></div></div>}
              {uploadStage === "failed" && <div className="p-8 text-center"><X className="mx-auto h-12 w-12 text-red-400"/><h4 className="mt-3 font-black">Upload failed</h4><p className="mt-2 text-sm text-[var(--muted)]">{uploadError||"LOOMA could not save this upload."}</p><div className="mt-5 flex flex-col gap-2"><button onClick={()=>{closeUpload();setView("studio");}} className="rounded-full bg-[var(--surface2)] py-3 text-sm font-bold">Go to Studio</button><button onClick={closeUpload} className="rounded-full py-2 text-sm font-bold">Close</button></div></div>}
              {uploadStage === "done" && <div className="p-8 text-center"><CircleCheck className="mx-auto h-12 w-12 text-green-500"/><h4 className="mt-3 font-black">{uploadMode==="cloud"?"Published!":"Preview saved"}</h4><p className="mt-1 text-sm text-[var(--muted)]">{uploadMode==="cloud"?"Your video is ready to watch and appears in Looma.":"This metadata-only preview is saved on this device. It is not a video upload or public publication."}</p><div className="mt-5 flex flex-col gap-2"><button onClick={watchPublished} className="netflix-gradient w-full rounded-full py-3 text-sm font-black text-white">{uploadMode==="cloud"?"Watch now":"View in Studio"}</button><button onClick={()=>{closeUpload();setView("studio");}} className="w-full rounded-full bg-[var(--surface2)] py-3 text-sm font-bold">Go to Studio</button><button onClick={closeUpload} className="w-full rounded-full py-2 text-sm font-bold">Close</button></div></div>}
            </div>
          </div>
        </div>
      )}

      {showProfile && <div className="fixed inset-0 z-[60] overflow-y-auto bg-black/70 pt-[max(1rem,var(--safe-area-inset-top))]"><div className="min-h-full flex items-center justify-center p-4"><div className="w-full max-w-md rounded-3xl bg-[var(--surface)] p-6"><div className="flex items-start justify-between"><div className="flex items-center gap-3"><div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary)] text-lg font-black text-white">{initials(profile.displayName)}</div><div><h3 className="text-lg font-black [overflow-wrap:anywhere]">{profile.displayName}</h3><p className="text-sm text-[var(--muted)]">@{profile.username}</p></div></div><button onClick={()=>setShowProfile(false)} className="rounded-full p-2 hover:bg-[var(--surface2)]"><X/></button></div><p className="mt-4 text-sm leading-relaxed text-[var(--muted)] [overflow-wrap:anywhere]">{profile.bio}</p><div className="mt-4 grid grid-cols-2 gap-2 text-center"><div className="rounded-xl bg-[var(--surface2)] p-3"><p className="font-black">{myVideos.length}</p><p className="text-[11px] text-[var(--muted)]">Videos</p></div><div className="rounded-xl bg-[var(--surface2)] p-3"><p className="font-black text-xs">Unavailable</p><p className="text-[11px] text-[var(--muted)]">Monetization</p></div></div><div className="mt-4 flex gap-2"><button onClick={()=>{setShowProfile(false); setView("settings");}} className="flex-1 rounded-full bg-[var(--primary)] py-2.5 text-sm font-bold text-white">Edit profile</button><Link href="/studio" onClick={()=>setShowProfile(false)} className="flex-1 rounded-full bg-[var(--surface2)] py-2.5 text-center text-sm font-bold">Open Studio</Link></div></div></div></div>}

      {showShare && <div className="fixed inset-0 z-[60] overflow-y-auto bg-black/70 pt-[max(1rem,var(--safe-area-inset-top))]"><div className="min-h-full flex items-center justify-center p-4"><div className="w-full max-w-md rounded-3xl bg-[var(--surface)] p-6"><div className="flex justify-between"><h3 className="font-black">Share this video</h3><button onClick={()=>setShowShare(false)} className="rounded-full p-1 hover:bg-[var(--surface2)]"><X className="h-4 w-4"/></button></div><p className="mt-2 text-sm text-[var(--muted)]">Public preview link</p><textarea readOnly value={shareUrl ? `${shareText}\n${shareUrl}` : shareText} rows={4} className="mt-3 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-sm outline-none"/><button onClick={()=>void copyShare()} className="mt-3 w-full rounded-full bg-[var(--primary)] py-2.5 text-sm font-bold text-white">Copy public preview link</button></div></div></div>}

      {showReport && selected && <div className="fixed inset-0 z-[60] overflow-y-auto bg-black/70 pt-[max(1rem,var(--safe-area-inset-top))]"><div className="min-h-full flex items-center justify-center p-4"><div className="w-full max-w-md rounded-3xl bg-[var(--surface)] p-6"><div className="flex justify-between"><h3 className="font-black">Report video</h3><button onClick={()=>setShowReport(false)} className="rounded-full p-1 hover:bg-[var(--surface2)]"><X className="h-4 w-4"/></button></div><p className="mt-2 text-sm text-[var(--muted)] [overflow-wrap:anywhere]">{selected.title}</p><label className="mt-4 block text-xs font-bold">Reason</label><select value={reportReason} onChange={e=>setReportReason(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm"><option>Misleading title</option><option>Spam</option><option>Harmful content</option><option>Copyright concern</option></select><button onClick={()=>{setReports(r=>[{id:makeId("r"),videoTitle:selected.title,reason:reportReason,time:"Just now"},...r]); setShowReport(false); toast("Report sent to Admin");}} className="mt-4 w-full rounded-full bg-[var(--primary)] py-2.5 text-sm font-bold text-white">Submit report</button></div></div></div>}

      {editing && <div className="fixed inset-0 z-[60] overflow-y-auto bg-black/70 pt-[max(1rem,var(--safe-area-inset-top))]"><div className="min-h-full flex items-center justify-center p-4"><div className="w-full max-w-md rounded-3xl bg-[var(--surface)] p-6"><div className="flex justify-between"><h3 className="font-black">Edit video</h3><button onClick={()=>setEditing(null)} className="rounded-full p-1 hover:bg-[var(--surface2)]"><X className="h-4 w-4"/></button></div><label className="mt-4 block text-xs font-bold">Title</label><input value={editTitle} onChange={e=>setEditTitle(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm"/><label className="mt-3 block text-xs font-bold">Description</label><textarea value={editDesc} onChange={e=>setEditDesc(e.target.value)} rows={3} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm"/><label className="mt-3 block text-xs font-bold">Category</label><select value={editCategory} onChange={e=>setEditCategory(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm">{Array.from(new Set([...CATS.filter(category=>category!=="All"),editing.category])).map(category=><option key={category}>{category}</option>)}</select><button onClick={saveEdit} className="mt-4 w-full rounded-full bg-[var(--primary)] py-2.5 text-sm font-bold text-white">Save changes</button></div></div></div>}
    </div>
  );
}
