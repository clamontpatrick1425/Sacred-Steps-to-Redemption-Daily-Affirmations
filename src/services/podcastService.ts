import { WeeklyPodcastBlock } from '../data/weeklyPodcastBlocks';

export interface GeneratedPodcastEpisode {
  weekNumber: number;
  episodeTitle: string;
  episodeDescription: string;
  script: string;
  showNotes: string;
  keyScriptures: string[];
  wordCount: number;
  generatedAt: string;
}

const STORAGE_KEY = 'sacred_steps_generated_podcasts_v2';

export function getSavedPodcastEpisodes(): Record<number, GeneratedPodcastEpisode> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getSavedPodcastEpisode(weekNumber: number): GeneratedPodcastEpisode | null {
  const all = getSavedPodcastEpisodes();
  return all[weekNumber] || null;
}

export function savePodcastEpisode(episode: GeneratedPodcastEpisode): void {
  try {
    const all = getSavedPodcastEpisodes();
    all[episode.weekNumber] = episode;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch (err) {
    console.error('Could not cache generated episode:', err);
  }
}

export async function generateWeeklyPodcastScript(
  block: WeeklyPodcastBlock
): Promise<GeneratedPodcastEpisode> {
  const response = await fetch('/api/podcast/script', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      weekNumber: block.weekNumber,
      monthName: block.monthName,
      monthTheme: block.monthTheme,
      title: block.title,
      introduction: block.introduction,
      weeklyReflection: block.weeklyReflection,
      reflectionQuestions: block.reflectionQuestions,
      nextWeekTitle: block.nextWeekTitle,
      days: block.days,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data.error === 'string'
        ? data.error
        : 'Unable to generate the weekly podcast script right now.'
    );
  }

  const episode = data as GeneratedPodcastEpisode;
  savePodcastEpisode(episode);
  return episode;
}

interface AudioChunkSpec {
  text: string;
  tone: 'steady' | 'hope';
}

/**
 * Splits a full read-aloud podcast script into natural ~1,800-char chunks for reliable
 * Gemini TTS generation, tagging the Hope / Affirmation section with `tone: 'hope'`.
 */
export function splitScriptIntoAudioChunks(script: string): AudioChunkSpec[] {
  const paragraphs = script
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !/^\[MUSIC:[^\]]*\]$/i.test(p));

  const rawChunks: string[] = [];
  let buffer = '';
  const MAX_CHUNK_CHARS = 1900;

  for (const para of paragraphs) {
    if (!buffer) {
      buffer = para;
    } else if (buffer.length + para.length + 2 <= MAX_CHUNK_CHARS) {
      buffer = `${buffer}\n\n${para}`;
    } else {
      rawChunks.push(buffer);
      buffer = para;
    }
  }
  if (buffer) {
    rawChunks.push(buffer);
  }

  if (rawChunks.length === 0) {
    return [];
  }

  // Detect the Hope / Affirmation section (typically around 55-80% through the episode)
  return rawChunks.map((text, idx) => {
    const position = rawChunks.length > 1 ? idx / (rawChunks.length - 1) : 0;
    const lower = text.toLowerCase();
    const mentionsAffirmation =
      lower.includes('say this') ||
      lower.includes('say it with me') ||
      lower.includes('say these') ||
      lower.includes('out loud') ||
      lower.includes('i am ');
    const isHopeZone = position >= 0.45 && position <= 0.85 && mentionsAffirmation;
    return {
      text,
      tone: isHopeZone ? 'hope' : 'steady',
    };
  });
}

/**
 * Concatenates multiple 24kHz mono 16-bit RIFF WAV buffers returned by unary Gemini TTS.
 * Strips the 44-byte WAV header on clips after the first and updates RIFF + data sizes.
 */
function concatenateWavBuffers(buffers: ArrayBuffer[]): Blob {
  if (buffers.length === 1) {
    return new Blob([buffers[0]], { type: 'audio/wav' });
  }

  const HEADER_SIZE = 44;
  const firstBytes = new Uint8Array(buffers[0]);

  // Locate the 'data' subchunk offset in each WAV buffer safely (usually offset 36, payload at 44)
  const extractPcm = (buf: ArrayBuffer): Uint8Array => {
    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);
    if (bytes.length < HEADER_SIZE) return bytes;

    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const id =
        String.fromCharCode(bytes[offset]) +
        String.fromCharCode(bytes[offset + 1]) +
        String.fromCharCode(bytes[offset + 2]) +
        String.fromCharCode(bytes[offset + 3]);
      const chunkSize = view.getUint32(offset + 4, true);
      if (id === 'data') {
        const start = offset + 8;
        const end = Math.min(bytes.length, start + chunkSize);
        return bytes.subarray(start, end);
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return bytes.subarray(HEADER_SIZE);
  };

  // Add a subtle 350ms silence breath between joined sections (24000Hz * 2 bytes * 0.35s)
  const silenceBytes = new Uint8Array(24000 * 2 * 0.35);
  const pcmParts: Uint8Array[] = [];
  buffers.forEach((buf, idx) => {
    pcmParts.push(extractPcm(buf));
    if (idx < buffers.length - 1) {
      pcmParts.push(silenceBytes);
    }
  });

  const totalPcmLength = pcmParts.reduce((sum, part) => sum + part.length, 0);
  const combined = new Uint8Array(HEADER_SIZE + totalPcmLength);

  // Copy standard 44-byte RIFF header from first clip
  combined.set(firstBytes.subarray(0, HEADER_SIZE), 0);
  const headerView = new DataView(combined.buffer);

  // Ensure standard RIFF/WAVE/data chunk markers and exact lengths
  headerView.setUint32(4, 36 + totalPcmLength, true); // RIFF chunk size
  combined[36] = 0x64; // 'd'
  combined[37] = 0x61; // 'a'
  combined[38] = 0x74; // 't'
  combined[39] = 0x61; // 'a'
  headerView.setUint32(40, totalPcmLength, true); // data subchunk size

  let writeOffset = HEADER_SIZE;
  for (const part of pcmParts) {
    combined.set(part, writeOffset);
    writeOffset += part.length;
  }

  return new Blob([combined], { type: 'audio/wav' });
}

export type PodcastVoiceAlternateMode = 'weekly' | 'cohost';

export interface HostVoiceSummary {
  name: string;
  gender: 'male' | 'female';
  description: string;
}

const HOST_VOICES: readonly HostVoiceSummary[] = [
  { name: 'Terrell', gender: 'male', description: 'Warm, grounded male host' },
  { name: 'Natalie', gender: 'female', description: 'Warm, encouraging female host' },
  { name: 'Miles', gender: 'male', description: 'Calm, conversational male mentor' },
  { name: 'Samantha', gender: 'female', description: 'Clear, compassionate female host' },
  { name: 'Ken', gender: 'male', description: 'Steady, reflective male host' },
  { name: 'Claire', gender: 'female', description: 'Gentle, thoughtful female narrator' },
] as const;

export function getWeekHostVoices(weekNumber: number): {
  primary: HostVoiceSummary;
  cohost: HostVoiceSummary;
} {
  const safeWeek = Math.max(1, Math.min(52, Math.floor(weekNumber)));
  const primaryIdx = (safeWeek - 1) % HOST_VOICES.length;
  const cohostIdx = (primaryIdx + 1) % HOST_VOICES.length;
  return {
    primary: HOST_VOICES[primaryIdx],
    cohost: HOST_VOICES[cohostIdx],
  };
}

export async function generatePodcastEpisodeAudio(
  script: string,
  options: {
    weekNumber: number;
    alternateMode: PodcastVoiceAlternateMode;
    onProgress?: (completed: number, total: number) => void;
    signal?: AbortSignal;
  }
): Promise<Blob> {
  const { weekNumber, alternateMode, onProgress, signal } = options;
  const chunks = splitScriptIntoAudioChunks(script);
  if (chunks.length === 0) {
    throw new Error('No spoken text found in the episode script.');
  }

  const wavBuffers: ArrayBuffer[] = [];

  for (let i = 0; i < chunks.length; i++) {
    if (signal?.aborted) {
      throw new Error('Audio generation cancelled.');
    }
    if (onProgress) onProgress(i, chunks.length);

    const response = await fetch('/api/podcast/audio-chunk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: chunks[i].text,
        tone: chunks[i].tone,
        weekNumber,
        chunkIndex: i,
        alternateMode,
      }),
      signal,
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(
        typeof errData.error === 'string'
          ? errData.error
          : `Voice generation failed on part ${i + 1} of ${chunks.length}.`
      );
    }

    const buf = await response.arrayBuffer();
    wavBuffers.push(buf);
    if (onProgress) onProgress(i + 1, chunks.length);
  }

  return concatenateWavBuffers(wavBuffers);
}

export function formatEpisodeExportText(episode: GeneratedPodcastEpisode): string {
  return [
    `SACRED STEPS TO REDEMPTION: THE WEEKLY PODCAST`,
    `Week ${episode.weekNumber}`,
    ``,
    `A. EPISODE TITLE`,
    episode.episodeTitle,
    ``,
    `B. EPISODE DESCRIPTION`,
    episode.episodeDescription,
    ``,
    `C. FULL READ-ALOUD SCRIPT`,
    episode.script,
    ``,
    `D. SHOW NOTES`,
    episode.showNotes,
    episode.keyScriptures.length > 0
      ? `\nKey Scriptures (KJV): ${episode.keyScriptures.join(', ')}`
      : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}
