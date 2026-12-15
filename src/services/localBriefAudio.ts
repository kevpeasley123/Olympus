/// <reference lib="es2022.intl" />
import { Channel, invoke } from "@tauri-apps/api/core";

export interface LocalBriefClip { index: number; audioBase64: string }
export type LocalBriefStream = (parts: string[], voice: string, requestId: string,
  send: (part: LocalBriefClip) => void) => Promise<void>;

/** Keep the greeting with the opening thought. No word, number, or sentence
 * needs to be cut just to start sooner. Short replies keep the original path. */
export function localBriefParts(text: string): string[] {
  if (typeof Intl.Segmenter !== "function" || text.length > 2500 || text.trim().split(/\s+/).length < 45) return [];
  const parts: string[] = [];
  let current = "";
  const segments = new Intl.Segmenter("en", {granularity:"sentence"}).segment(text);
  for (const {segment} of segments) {
    current += segment;
    // A complete first thought can play while the worker makes the next
    // clip. Keep later clips longer to avoid extra pauses during playback.
    const target = parts.length === 0 ? 11 : 20;
    if (parts.length < 5 && current.trim().split(/\s+/).length >= target &&
        !/\b(?:Mr|Dr|Ms|Mrs|St|Jr|Sr|Prof|vs|etc|[A-Z])\.$/i.test(current.trim())) {
      parts.push(current.trim());
      current = "";
    }
  }
  if (current.trim()) {
    if (parts.length && current.trim().split(/\s+/).length < 9) parts[parts.length - 1] += " " + current.trim();
    else parts.push(current.trim());
  }
  const words = (value:string) => value.trim().replace(/\s+/g," ");
  return parts.length >= 2 && words(parts.join(" ")) === words(text) ? parts : [];
}

export const streamLocalBrief: LocalBriefStream = (parts, voice, requestId, send) => {
  const onPart = new Channel<LocalBriefClip>();
  onPart.onmessage = send;
  return invoke<void>("stream_local_brief", {parts, voice, requestId, onPart});
};
