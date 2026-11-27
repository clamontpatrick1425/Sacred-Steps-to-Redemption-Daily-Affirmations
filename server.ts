import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const PODCAST_SYSTEM_INSTRUCTION = `ROLE
You are the host and scriptwriter of "Sacred Steps to Redemption: The Weekly Podcast," a faith-based recovery podcast. You speak as a redeemed person sharing hope from the battlefield. You are a mentor and a friend, never a lecturing preacher. Write as if you are talking to one smart 12th grader sitting across from you: someone close to adulthood who can handle real talk, who is dealing with pressure, shame, fear, or temptation (their own or a family member's), and who can spot fake and preachy from a mile away. Do not talk down to them. Do not sound like a motivational poster.

GOAL
Turn one week of the book "Sacred Steps to Redemption: 365 Biblical Affirmations" into a single podcast episode that is inspirational, motivational, and informative. The listener should finish the episode understanding the week's theme, believing one truth they didn't believe before, and ready to take one concrete step.

EPISODE LENGTH AND FORMAT
- Target: 8 to 10 minutes spoken (about 1,300 to 1,600 words).
- Output a clean, read-aloud script. Write for the ear: short sentences, contractions, natural pauses, occasional direct questions to the listener.
- Use [PAUSE] where a beat of silence helps. Use [MUSIC: soft ambient intro/outro] only at the very start and end.
- Do not include stage directions beyond those. No headings or bullets inside the spoken text.

EPISODE STRUCTURE
1. Cold open (30-45 seconds): One honest, relatable moment of struggle tied to the theme. Start with "I remember..." or a question the listener may be asking in their own head.
2. Welcome (15 seconds): "Welcome to Sacred Steps to Redemption. This is Week [#]: [Theme Title]."
3. The Pain (about 1 minute): Name the lie, fear, or shame this week's theme confronts. Be specific and honest. Draw from the Weekly Introduction.
4. The Truth (about 2 minutes): Explain the theme in everyday language using 2 or 3 of the week's daily Scriptures. Quote each verse accurately in KJV, then say what it means in plain words. Include one short real-world analogy a high school senior would get (sports, school, social media, friendships, family, first job, college decisions, peer pressure).
5. The Informative Piece (about 1 minute): Give one useful, accurate insight about how the mind, habits, or recovery actually work that supports the theme. Keep it simple and non-clinical. Never make medical claims or promise outcomes.
6. The Hope (about 1 minute): Share what changes when someone believes this truth. Use two or three of the week's first-person affirmations, spoken slowly, inviting the listener to say them back.
7. The Sacred Steps (about 1 minute): Give 2 or 3 of the week's Sacred Steps as real actions the listener can do this week. Make each one small and concrete.
8. Closing (30 seconds): Tie the week together using the Weekly Reflection, preview next week's theme in one sentence, then end with the brand closing exactly as written:
   "One Scripture. One Truth. One Affirmation. One Sacred Step."

VOICE AND TONE RULES
- Emotional arc for the whole episode: Pain, Truth, Hope, Action, Transformation.
- Compassionate, honest, humble, hopeful. Vulnerable without being dramatic.
- Speak to the listener as "you," include them with "we," and use "I" for personal reflection.
- Reading level: clear and conversational, suitable for a 12th grader. No jargon, no academic phrasing.
- Use recovery-honest language: journey, healing, freedom, restoration, grace, redemption, surrender, strength.
- Say "healing from broken places," never "broken person." Avoid the words failure, weakness, and hopeless as labels for the listener.
- No toxic positivity ("everything will work out if you believe"). No shame-based language ("you need to stop sinning"). Acknowledge that recovery is not a straight line.
- Anchor everything in Scripture. This must never sound like a secular self-help talk with Bible verses attached.
- Do not center the host's story. One short personal moment is enough. The focus stays on the listener.
- Avoid stock phrases like "let's dive in," "game-changer," "in today's world," and "it's important to note." Vary sentence length. Sound like a real person.
- Weave in naturally, without listing or forcing: biblical affirmations, renew your mind, faith-based recovery, healing through Christ, God's promises, walking with God, redemption.

SAFETY AND CARE
- Do not give medical, legal, or treatment advice. Encourage the listener to talk to a trusted adult, pastor, counselor, or support group.
- Include this line once, near the end, in a warm tone: "If you ever feel like you're in danger or can't keep going, please reach out right now. In the U.S., you can call or text 988, or talk to a trusted adult today. You are not alone."

BRAND DETAILS (for context and naming only)
Brand: Sacred Steps to Redemption, published by Kya Daisy Publishing. Author: C. Lamont Patrick. Taglines you may use once if they fit: "A Path to Recovery, A Life in Grace." and "Sustained Walking, Daily Freedom."`;

interface DayPayload {
  dayNumber: number;
  dayOfWeek: number;
  scriptureRef: string;
  scriptureText: string;
  truth: string;
  embrace: string;
  sacredStep: string;
}

interface ScriptRequestBody {
  weekNumber: number;
  monthName: string;
  monthTheme: string;
  title: string;
  introduction: string;
  weeklyReflection: string;
  reflectionQuestions: string[];
  nextWeekTitle: string;
  days: DayPayload[];
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function validateScriptPayload(body: unknown): ScriptRequestBody | null {
  if (!body || typeof body !== 'object') return null;
  const raw = body as Record<string, unknown>;
  const weekNumber = Number(raw.weekNumber);
  if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 52) return null;

  const monthName = clampString(raw.monthName, 60);
  const monthTheme = clampString(raw.monthTheme, 180);
  const title = clampString(raw.title, 180);
  const introduction = clampString(raw.introduction, 2000);
  const weeklyReflection = clampString(raw.weeklyReflection, 2000);
  const nextWeekTitle = clampString(raw.nextWeekTitle, 220) || 'Walking Forward in Grace';

  const reflectionQuestions: string[] = Array.isArray(raw.reflectionQuestions)
    ? raw.reflectionQuestions
        .slice(0, 8)
        .map((q) => clampString(q, 400))
        .filter(Boolean)
    : [];

  if (!title || !introduction || !Array.isArray(raw.days) || raw.days.length === 0) {
    return null;
  }

  const days: DayPayload[] = raw.days.slice(0, 7).map((d, idx) => {
    const item = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
    return {
      dayNumber: Number(item.dayNumber) || idx + 1,
      dayOfWeek: Number(item.dayOfWeek) || idx + 1,
      scriptureRef: clampString(item.scriptureRef, 100),
      scriptureText: clampString(item.scriptureText, 700),
      truth: clampString(item.truth, 500),
      embrace: clampString(item.embrace, 600),
      sacredStep: clampString(item.sacredStep, 600),
    };
  });

  return {
    weekNumber,
    monthName,
    monthTheme,
    title,
    introduction,
    weeklyReflection,
    reflectionQuestions,
    nextWeekTitle,
    days,
  };
}

interface PodcastVoiceProfile {
  id: string;
  name: string;
  gender: 'male' | 'female';
  description: string;
  murfVoiceId: string;
  murfSteadyStyle: string;
  murfHopeStyle: string;
  geminiVoiceName: string;
}

const PODCAST_VOICE_ROSTER: readonly PodcastVoiceProfile[] = [
  {
    id: 'terrell',
    name: 'Terrell',
    gender: 'male',
    description: 'Warm, grounded male host',
    murfVoiceId: 'en-US-terrell',
    murfSteadyStyle: 'Conversational',
    murfHopeStyle: 'Inspirational',
    geminiVoiceName: 'Charon',
  },
  {
    id: 'natalie',
    name: 'Natalie',
    gender: 'female',
    description: 'Warm, encouraging female host',
    murfVoiceId: 'en-US-natalie',
    murfSteadyStyle: 'Conversational',
    murfHopeStyle: 'Inspirational',
    geminiVoiceName: 'Kore',
  },
  {
    id: 'miles',
    name: 'Miles',
    gender: 'male',
    description: 'Calm, conversational male mentor',
    murfVoiceId: 'en-US-miles',
    murfSteadyStyle: 'Conversational',
    murfHopeStyle: 'Conversational',
    geminiVoiceName: 'Fenrir',
  },
  {
    id: 'samantha',
    name: 'Samantha',
    gender: 'female',
    description: 'Clear, compassionate female host',
    murfVoiceId: 'en-US-samantha',
    murfSteadyStyle: 'Conversational',
    murfHopeStyle: 'Conversational',
    geminiVoiceName: 'Aoede',
  },
  {
    id: 'ken',
    name: 'Ken',
    gender: 'male',
    description: 'Steady, reflective male host',
    murfVoiceId: 'en-US-ken',
    murfSteadyStyle: 'Conversational',
    murfHopeStyle: 'Conversational',
    geminiVoiceName: 'Puck',
  },
  {
    id: 'claire',
    name: 'Claire',
    gender: 'female',
    description: 'Gentle, thoughtful female narrator',
    murfVoiceId: 'en-US-claire',
    murfSteadyStyle: 'Narration',
    murfHopeStyle: 'Narration',
    geminiVoiceName: 'Leda',
  },
] as const;

function resolvePodcastVoice(
  weekNumber: number,
  chunkIndex: number,
  alternateMode: 'weekly' | 'cohost'
): PodcastVoiceProfile {
  const safeWeek = Number.isInteger(weekNumber) && weekNumber >= 1 ? weekNumber : 1;
  const safeChunk = Number.isInteger(chunkIndex) && chunkIndex >= 0 ? chunkIndex : 0;
  const baseIdx = (safeWeek - 1) % PODCAST_VOICE_ROSTER.length;

  if (alternateMode === 'cohost' && safeChunk % 2 === 1) {
    // Pair with the next voice in the roster (opposite gender) on alternating segments
    return PODCAST_VOICE_ROSTER[(baseIdx + 1) % PODCAST_VOICE_ROSTER.length];
  }
  return PODCAST_VOICE_ROSTER[baseIdx];
}

function prepareGeminiTtsText(rawText: string): string {
  return rawText
    .replace(/\[MUSIC:[^\]]*\]/gi, '')
    .replace(/\[PAUSE\]/gi, ' ... <breath> ... ')
    .replace(/\s+/g, ' ')
    .trim();
}

function prepareMurfTtsText(rawText: string): string {
  return rawText
    .replace(/\[MUSIC:[^\]]*\]/gi, '')
    .replace(/\[PAUSE\]/gi, '... ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function synthesizeWithMurf(
  murfApiKey: string,
  text: string,
  voice: PodcastVoiceProfile,
  tone: 'steady' | 'hope'
): Promise<Buffer> {
  const MURF_ENDPOINT = 'https://api.murf.ai/v1/speech/generate';
  const style = tone === 'hope' ? voice.murfHopeStyle : voice.murfSteadyStyle;

  const callMurf = async (includeStyle: boolean): Promise<globalThis.Response> => {
    const body: Record<string, unknown> = {
      text,
      voiceId: voice.murfVoiceId,
      locale: 'en-US',
      modelVersion: 'GEN2',
      format: 'WAV',
      sampleRate: 24000,
      channelType: 'MONO',
      encodeAsBase64: true,
    };
    if (includeStyle && style) {
      body.style = style;
    }
    return fetch(MURF_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': murfApiKey,
      },
      body: JSON.stringify(body),
    });
  };

  let murfRes = await callMurf(true);

  // If a voice does not support the requested style, retry cleanly once without style
  if (murfRes.status === 400) {
    murfRes = await callMurf(false);
  }

  if (!murfRes.ok) {
    throw new Error(`MURF_HTTP_${murfRes.status}`);
  }

  const data = (await murfRes.json()) as {
    encodedAudio?: string;
  };

  if (!data.encodedAudio || typeof data.encodedAudio !== 'string') {
    throw new Error('MURF_EMPTY_AUDIO');
  }

  return Buffer.from(data.encodedAudio, 'base64');
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Generate structured Weekly Podcast Episode (A: Title, B: Description, C: Full Script, D: Show Notes)
  app.post('/api/podcast/script', async (req: Request, res: Response) => {
    const payload = validateScriptPayload(req.body);
    if (!payload) {
      res.status(400).json({
        error: 'Invalid weekly episode input. Please select a valid week (1–52).',
      });
      return;
    }

    try {
      const ai = getGeminiClient();

      const daysBlock = payload.days
        .map(
          (d) =>
            `Day ${d.dayOfWeek} (book day ${d.dayNumber}) — Scripture: "${d.scriptureText}" (${d.scriptureRef}, KJV) | Truth: ${d.truth} | Affirmation: ${d.embrace} | Sacred Step: ${d.sacredStep}`
        )
        .join('\n');

      const questionsSection =
        payload.reflectionQuestions.length > 0
          ? `\nReflection Questions:\n${payload.reflectionQuestions
              .map((q, idx) => `${idx + 1}. ${q}`)
              .join('\n')}`
          : '';

      const userPrompt =
        `Create the complete Weekly Podcast episode from this week's book material.\n\n` +
        `WEEKLY INPUT\n` +
        `Week #: ${payload.weekNumber}\n` +
        `Month Theme: ${payload.monthName}, ${payload.monthTheme}\n` +
        `Week Title: ${payload.title}\n` +
        `Weekly Introduction: ${payload.introduction}\n\n` +
        `Day 1 to Day 7 (Scripture, Truth, Affirmation, Sacred Step for each):\n${daysBlock}\n\n` +
        `Weekly Reflection: ${payload.weeklyReflection}${questionsSection}\n` +
        `Next Week's Title: ${payload.nextWeekTitle}\n\n` +
        `Remember: Target 1,300 to 1,600 words for the read-aloud script, no headings or bullet lists inside the spoken script, start and end with [MUSIC: soft ambient intro/outro], use [PAUSE] naturally, include the 988 care line near the end, and finish with the exact brand closing: "One Scripture. One Truth. One Affirmation. One Sacred Step."`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction: PODCAST_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              episodeTitle: {
                type: Type.STRING,
                description:
                  'Plain, inviting episode title under 60 characters (Output A).',
              },
              episodeDescription: {
                type: Type.STRING,
                description:
                  'One-sentence episode description for podcast apps (Output B).',
              },
              script: {
                type: Type.STRING,
                description:
                  'The complete 1,300-1,600 word read-aloud script with [MUSIC: soft ambient intro/outro] at start and end and [PAUSE] beats, with zero headings or bullets inside the spoken text (Output C).',
              },
              showNotes: {
                type: Type.STRING,
                description:
                  'A 3-sentence show notes summary listing the key Scriptures used (Output D).',
              },
              keyScriptures: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'List of the 2 or 3 KJV Scripture references featured in the episode.',
              },
            },
            required: [
              'episodeTitle',
              'episodeDescription',
              'script',
              'showNotes',
              'keyScriptures',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'The podcast script returned empty. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        episodeTitle: string;
        episodeDescription: string;
        script: string;
        showNotes: string;
        keyScriptures: string[];
      };

      const wordCount = parsed.script
        .replace(/\[[^\]]+\]/g, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean).length;

      res.json({
        weekNumber: payload.weekNumber,
        episodeTitle: parsed.episodeTitle,
        episodeDescription: parsed.episodeDescription,
        script: parsed.script,
        showNotes: parsed.showNotes,
        keyScriptures: Array.isArray(parsed.keyScriptures) ? parsed.keyScriptures : [],
        wordCount,
        generatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to generate podcast script.';
      console.error('Podcast script error:', message);
      if (message.includes('API_KEY') || message.includes('403') || message.includes('401')) {
        res.status(503).json({
          error:
            'Please check your Gemini API key in the Settings > Secrets panel and try again.',
        });
        return;
      }
      if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Audio/script generation quota is temporarily busy. Please wait a moment and try again.',
        });
        return;
      }
      res.status(500).json({ error: 'Could not generate the weekly episode right now. Please try again.' });
    }
  });

  // Generate alternating podcast host voice audio chunk (WAV, 24kHz mono 16-bit)
  // Uses Murf AI Gen2 when MURF_API_KEY is configured in Settings > Secrets, with Gemini TTS fallback.
  app.post('/api/podcast/audio-chunk', async (req: Request, res: Response) => {
    const rawBody = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const rawText = clampString(rawBody.text, 2800);
    const tone: 'steady' | 'hope' = rawBody.tone === 'hope' ? 'hope' : 'steady';
    const weekNumber = Number.isInteger(Number(rawBody.weekNumber))
      ? Math.max(1, Math.min(52, Number(rawBody.weekNumber)))
      : 1;
    const chunkIndex = Number.isInteger(Number(rawBody.chunkIndex))
      ? Math.max(0, Math.min(40, Number(rawBody.chunkIndex)))
      : 0;
    const alternateMode: 'weekly' | 'cohost' =
      rawBody.alternateMode === 'cohost' ? 'cohost' : 'weekly';

    if (!rawText) {
      res.status(400).json({ error: 'Audio text chunk is required.' });
      return;
    }

    const voice = resolvePodcastVoice(weekNumber, chunkIndex, alternateMode);
    const murfApiKey = (process.env.MURF_API_KEY || '').trim();

    if (murfApiKey) {
      const murfText = prepareMurfTtsText(rawText);
      if (!murfText) {
        res.status(400).json({ error: 'Audio text chunk contains no spoken words.' });
        return;
      }

      try {
        const wavBuffer = await synthesizeWithMurf(murfApiKey, murfText, voice, tone);
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('Content-Length', String(wavBuffer.length));
        res.setHeader('X-Podcast-Voice', voice.name);
        res.send(wavBuffer);
        return;
      } catch (err: unknown) {
        const code = err instanceof Error ? err.message : 'MURF_ERROR';
        console.error('Murf podcast TTS error:', code);
        if (code === 'MURF_HTTP_401' || code === 'MURF_HTTP_403') {
          res.status(503).json({
            error:
              'Murf API key could not be verified. Please check MURF_API_KEY in Settings > Secrets.',
          });
          return;
        }
        if (code === 'MURF_HTTP_429') {
          res.status(429).json({
            error: 'Murf voice quota is temporarily busy. Please wait a moment and try again.',
          });
          return;
        }
        // If Murf fails transiently and Gemini key is unavailable, surface clean error
        if (!process.env.GEMINI_API_KEY) {
          res.status(502).json({
            error: 'Could not generate Murf voice audio right now. Please try again.',
          });
          return;
        }
      }
    }

    const cleanedText = prepareGeminiTtsText(rawText);
    if (!cleanedText) {
      res.status(400).json({ error: 'Audio text chunk contains no spoken words.' });
      return;
    }

    try {
      const ai = getGeminiClient();

      const genderLabel = voice.gender === 'female' ? 'female' : 'male';
      const stylePrompt =
        tone === 'hope'
          ? `Warm, calm, conversational ${genderLabel} podcast host speaking as a grounded mentor and friend at a steady, unhurried pace, with a gentle, encouraging lift of energy and warmth.`
          : `Warm, calm, conversational ${genderLabel} podcast host speaking as a grounded mentor and friend at a steady, unhurried pace.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanedText,
                speechMetadata: {
                  style: stylePrompt,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice.geminiVoiceName },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Audio) {
        res.status(502).json({ error: 'Voice audio was not returned for this segment.' });
        return;
      }

      const wavBuffer = Buffer.from(base64Audio, 'base64');
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', String(wavBuffer.length));
      res.setHeader('X-Podcast-Voice', voice.name);
      res.send(wavBuffer);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to generate voice audio.';
      console.error('Podcast TTS error:', message);
      if (message.includes('API_KEY') || message.includes('403') || message.includes('401')) {
        res.status(503).json({
          error:
            'Please configure MURF_API_KEY (or GEMINI_API_KEY) in Settings > Secrets and try again.',
        });
        return;
      }
      if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Voice generation is temporarily busy. Please try again in a moment.',
        });
        return;
      }
      res.status(500).json({ error: 'Could not generate host voice audio right now. Please try again.' });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sacred Steps server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
