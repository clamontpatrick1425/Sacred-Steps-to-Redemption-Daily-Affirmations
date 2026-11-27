import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Play,
  Pause,
  Square,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Check,
  Headphones,
  Volume2,
  ArrowRight,
  Mic,
  FileText,
  Download,
  Copy,
  RefreshCw,
  Loader2
} from 'lucide-react';
import {
  WeeklyPodcastBlock,
  WEEKLY_PODCAST_BLOCKS,
  getPodcastBlockByWeek,
  formatWeeklyInputBlock
} from '../../data/weeklyPodcastBlocks';
import { sacredAudio } from '../../services/audioService';
import { storageService } from '../../services/storageService';
import {
  GeneratedPodcastEpisode,
  PodcastVoiceAlternateMode,
  getWeekHostVoices,
  getSavedPodcastEpisode,
  generateWeeklyPodcastScript,
  generatePodcastEpisodeAudio,
  formatEpisodeExportText
} from '../../services/podcastService';

interface WeeklyPodcastSectionProps {
  weekNumber: number;
  variant?: 'compact' | 'full';
  onSelectDay?: (dayNumber: number) => void;
  onOpenSanctuary?: () => void;
}

const PLAYBACK_RATES = [0.85, 1.0, 1.15] as const;

function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const WeeklyPodcastSection: React.FC<WeeklyPodcastSectionProps> = ({
  weekNumber,
  variant = 'full',
  onSelectDay,
  onOpenSanctuary
}) => {
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number>(weekNumber);
  const [episode, setEpisode] = useState<GeneratedPodcastEpisode | null>(() =>
    getSavedPodcastEpisode(weekNumber)
  );
  const [isGeneratingScript, setIsGeneratingScript] = useState<boolean>(false);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState<boolean>(false);
  const [audioProgress, setAudioProgress] = useState<{ done: number; total: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Studio WAV audio playback state
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [rateIndex, setRateIndex] = useState<number>(1);
  const [withAmbient, setWithAmbient] = useState<boolean>(false);
  const [alternateMode, setAlternateMode] = useState<PodcastVoiceAlternateMode>('weekly');

  // Quick browser-voice preview state (for instant listening before generating full WAV)
  const [isQuickSpeaking, setIsQuickSpeaking] = useState<boolean>(false);

  // Script, reflection & input block UI state
  const [showFullScript, setShowFullScript] = useState<boolean>(false);
  const [showInputBlock, setShowInputBlock] = useState<boolean>(false);
  const [copiedScript, setCopiedScript] = useState<boolean>(false);
  const [copiedInputBlock, setCopiedInputBlock] = useState<boolean>(false);
  const [listenedWeeks, setListenedWeeks] = useState<number[]>(() =>
    storageService.getListenedPodcastWeeks()
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Sync when parent active week changes
  useEffect(() => {
    setSelectedWeekNumber(weekNumber);
  }, [weekNumber]);

  // Load saved episode & clean up audio when switching weeks
  useEffect(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    sacredAudio.stopSpeaking();
    setIsQuickSpeaking(false);
    setIsAudioPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setErrorMessage(null);
    setAudioProgress(null);
    setIsGeneratingAudio(false);

    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    setEpisode(getSavedPodcastEpisode(selectedWeekNumber));
  }, [selectedWeekNumber]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
      sacredAudio.stopSpeaking();
    };
  }, []);

  // Revoke object URL on change/unmount
  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const week: WeeklyPodcastBlock = useMemo(
    () => getPodcastBlockByWeek(selectedWeekNumber),
    [selectedWeekNumber]
  );

  const formattedInputBlock = useMemo(() => formatWeeklyInputBlock(week), [week]);
  const hostVoices = useMemo(() => getWeekHostVoices(week.weekNumber), [week.weekNumber]);

  const shortTheme = week.monthTheme.split(':')[0].trim();
  const anchorDay = week.days[0];
  const currentRate = PLAYBACK_RATES[rateIndex];
  const isListened = listenedWeeks.includes(week.weekNumber);

  const estimatedMinutes = episode
    ? Math.max(5, Math.round(episode.wordCount / 155))
    : 9;

  const handleGenerateScript = async () => {
    setErrorMessage(null);
    setIsGeneratingScript(true);
    sacredAudio.stopSpeaking();
    setIsQuickSpeaking(false);

    try {
      const generated = await generateWeeklyPodcastScript(week);
      setEpisode(generated);
      setShowFullScript(true);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      sacredAudio.playSacredChime();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not write this week’s episode right now. Please try again.'
      );
    } finally {
      setIsGeneratingScript(false);
    }
  };

  const handleGenerateAudio = async () => {
    let targetEpisode = episode;
    setErrorMessage(null);

    if (!targetEpisode) {
      setIsGeneratingScript(true);
      try {
        targetEpisode = await generateWeeklyPodcastScript(week);
        setEpisode(targetEpisode);
      } catch (err: unknown) {
        setIsGeneratingScript(false);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Could not generate the script before recording voice audio.'
        );
        return;
      }
      setIsGeneratingScript(false);
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setIsGeneratingAudio(true);
    setAudioProgress({ done: 0, total: 1 });

    try {
      const wavBlob = await generatePodcastEpisodeAudio(targetEpisode.script, {
        weekNumber: week.weekNumber,
        alternateMode,
        onProgress: (done, total) => setAudioProgress({ done, total }),
        signal: controller.signal
      });
      const url = URL.createObjectURL(wavBlob);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setCurrentTime(0);
      setIsAudioPlaying(false);
      sacredAudio.playSacredChime();
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'Audio generation cancelled.') {
        return;
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not generate host voice audio right now. Please try again.'
      );
    } finally {
      setIsGeneratingAudio(false);
      setAudioProgress(null);
      abortRef.current = null;
    }
  };

  const handleToggleStudioAudio = () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;

    if (isAudioPlaying) {
      el.pause();
      setIsAudioPlaying(false);
    } else {
      sacredAudio.stopSpeaking();
      setIsQuickSpeaking(false);
      el.playbackRate = currentRate;
      if (withAmbient && !sacredAudio.isPlaying()) {
        sacredAudio.setVolume(0.18);
        sacredAudio.startAmbient('dawn-cathedral');
      }
      el.play()
        .then(() => setIsAudioPlaying(true))
        .catch(() => setErrorMessage('Tap Play again to start audio playback.'));
    }
  };

  const handleQuickListen = () => {
    if (isQuickSpeaking) {
      sacredAudio.stopSpeaking();
      setIsQuickSpeaking(false);
      return;
    }

    if (audioRef.current && isAudioPlaying) {
      audioRef.current.pause();
      setIsAudioPlaying(false);
    }

    const segments = [
      `Welcome to Sacred Steps to Redemption. This is Week ${week.weekNumber}: ${week.title}. ${week.introduction}`,
      `Anchor Scripture from ${anchorDay.scriptureRef}: ${anchorDay.scriptureText}. ${anchorDay.truth}. ${anchorDay.embrace}`,
      `${week.weeklyReflection} One Scripture. One Truth. One Affirmation. One Sacred Step.`
    ];

    sacredAudio.speakSegments(segments, {
      rate: currentRate,
      onStart: () => setIsQuickSpeaking(true),
      onEnd: () => {
        setIsQuickSpeaking(false);
        const updated = storageService.markPodcastWeekListened(week.weekNumber);
        setListenedWeeks(updated);
      },
      onUnsupported: () => {
        setIsQuickSpeaking(false);
        setErrorMessage('Browser speech preview is unavailable here. Use Generate Host Voice Audio for studio WAV playback.');
      }
    });
  };

  const handleCycleRate = () => {
    const nextIdx = (rateIndex + 1) % PLAYBACK_RATES.length;
    setRateIndex(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = PLAYBACK_RATES[nextIdx];
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    setCurrentTime(nextTime);
    if (audioRef.current) {
      audioRef.current.currentTime = nextTime;
    }
  };

  const handleToggleAmbientBacking = () => {
    const next = !withAmbient;
    setWithAmbient(next);
    if (next) {
      sacredAudio.setVolume(0.18);
      sacredAudio.startAmbient('dawn-cathedral');
    } else if (sacredAudio.isPlaying()) {
      sacredAudio.stopAmbient();
    }
  };

  const handleCopyScript = async () => {
    if (!episode) return;
    try {
      await navigator.clipboard.writeText(formatEpisodeExportText(episode));
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2200);
    } catch {
      setErrorMessage('Unable to copy to clipboard on this browser.');
    }
  };

  const handleCopyInputBlock = async () => {
    try {
      await navigator.clipboard.writeText(formattedInputBlock);
      setCopiedInputBlock(true);
      setTimeout(() => setCopiedInputBlock(false), 2200);
    } catch {
      setErrorMessage('Unable to copy input block to clipboard on this browser.');
    }
  };

  const handleDownloadScriptTxt = () => {
    if (!episode) return;
    const content = formatEpisodeExportText(episode);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Sacred_Steps_Week_${String(episode.weekNumber).padStart(2, '0')}_Podcast_Script.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadAudioWav = () => {
    if (!audioUrl) return;
    const a = document.createElement('a');
    a.href = audioUrl;
    a.download = `Sacred_Steps_Week_${String(week.weekNumber).padStart(2, '0')}_Podcast.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleSelectWeek = (nextWeek: number) => {
    const bounded = Math.max(1, Math.min(52, nextWeek));
    setSelectedWeekNumber(bounded);
  };

  const handleToggleListened = () => {
    storageService.toggleListenedPodcastWeek(week.weekNumber);
    setListenedWeeks(storageService.getListenedPodcastWeeks());
  };

  // COMPACT MODE (Today tab): lightweight, focused card synced to active week
  if (variant === 'compact') {
    return (
      <section className="bg-white border border-[#D4AF37]/30 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-[#7A8B7B]">
              <span className="font-semibold text-[#1C2A39]">Weekly Podcast</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Week {week.weekNumber} of 52</span>
              <span aria-hidden="true">·</span>
              <span>{shortTheme}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{estimatedMinutes} min</span>
            </div>

            <h2 className="font-serif-sacred text-xl font-bold text-[#1C2A39] leading-snug text-balance">
              {episode ? episode.episodeTitle : `Week ${week.weekNumber}: ${week.title}`}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleToggleListened}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              isListened
                ? 'bg-[#7A8B7B]/15 text-[#1C2A39]'
                : 'text-[#7A8B7B] hover:text-[#1C2A39] hover:bg-[#F9F6F0]'
            }`}
          >
            <Check className={`w-3.5 h-3.5 ${isListened ? 'text-[#7A8B7B]' : 'opacity-60'}`} />
            <span>{isListened ? 'Listened' : 'Mark Done'}</span>
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[#2B2B2B]/85 leading-relaxed">
          {episode ? episode.episodeDescription : week.introduction}
        </p>

        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleQuickListen}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1C2A39] hover:bg-[#25384d] text-[#D4AF37] text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isQuickSpeaking ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop Preview</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Quick Listen</span>
                </>
              )}
            </button>

            {onOpenSanctuary && (
              <button
                type="button"
                onClick={onOpenSanctuary}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F9F6F0] hover:bg-[#D4AF37]/20 border border-[#D4AF37]/30 text-[#1C2A39] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Full Episode &amp; Audio</span>
              </button>
            )}
          </div>

          <span className="text-[11px] text-[#7A8B7B] flex items-center gap-1.5">
            <Headphones className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Host: {hostVoices.primary.name} · 8–10 min studio audio</span>
          </span>
        </div>

        {errorMessage && (
          <p className="text-xs text-[#7A8B7B]">{errorMessage}</p>
        )}
      </section>
    );
  }

  // FULL MODE (Sanctuary tab): Complete Weekly Podcast Studio & Player
  return (
    <section className="bg-white border border-[#D4AF37]/30 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
      {/* Header & Metadata */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-[#7A8B7B]">
            <span className="font-semibold text-[#1C2A39]">
              Sacred Steps: The Weekly Podcast
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Week {week.weekNumber} of 52</span>
            <span aria-hidden="true">·</span>
            <span>{shortTheme}</span>
            {episode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {episode.wordCount.toLocaleString()} words (~{estimatedMinutes} min)
                </span>
              </>
            )}
          </div>

          <h2 className="font-serif-sacred text-2xl font-bold text-[#1C2A39] leading-snug text-balance">
            {episode ? episode.episodeTitle : `Week ${week.weekNumber}: ${week.title}`}
          </h2>
        </div>

        <button
          type="button"
          onClick={handleToggleListened}
          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
            isListened
              ? 'bg-[#7A8B7B]/15 text-[#1C2A39]'
              : 'text-[#7A8B7B] hover:text-[#1C2A39] hover:bg-[#F9F6F0]'
          }`}
        >
          <Check className={`w-3.5 h-3.5 ${isListened ? 'text-[#7A8B7B]' : 'opacity-60'}`} />
          <span>{isListened ? 'Listened' : 'Mark Done'}</span>
        </button>
      </div>

      {/* Week Episode Switcher */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleSelectWeek(week.weekNumber - 1)}
            disabled={week.weekNumber <= 1 || isGeneratingScript || isGeneratingAudio}
            aria-label="Previous week episode"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D4AF37]/25 flex items-center justify-center text-[#1C2A39] hover:bg-[#F9F6F0] disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <label htmlFor="podcast-week-select" className="sr-only">
            Choose weekly podcast theme
          </label>
          <select
            id="podcast-week-select"
            value={week.weekNumber}
            disabled={isGeneratingScript || isGeneratingAudio}
            onChange={(e) => handleSelectWeek(Number(e.target.value))}
            className="min-h-[44px] max-w-[210px] sm:max-w-[280px] px-3 py-2 rounded-xl border border-[#D4AF37]/25 bg-[#F9F6F0] text-xs font-semibold text-[#1C2A39] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 truncate cursor-pointer"
          >
            {WEEKLY_PODCAST_BLOCKS.map((w) => (
              <option key={`pod-opt-${w.weekNumber}`} value={w.weekNumber}>
                Week {w.weekNumber}: {w.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => handleSelectWeek(week.weekNumber + 1)}
            disabled={week.weekNumber >= 52 || isGeneratingScript || isGeneratingAudio}
            aria-label="Next week episode"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D4AF37]/25 flex items-center justify-center text-[#1C2A39] hover:bg-[#F9F6F0] disabled:opacity-35 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {onSelectDay && (
          <button
            type="button"
            onClick={() => onSelectDay(anchorDay.dayNumber)}
            className="min-h-[44px] px-2.5 py-2 text-xs font-semibold text-[#1C2A39] hover:text-[#D4AF37] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Read Week {week.weekNumber}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* B. Episode Description or Week Introduction */}
      <p className="text-sm text-[#2B2B2B]/90 leading-relaxed">
        {episode ? episode.episodeDescription : week.introduction}
      </p>

      {/* Studio Generation & Audio Bar */}
      <div className="bg-[#F9F6F0] rounded-xl p-4 border border-[#D4AF37]/25 space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleGenerateScript}
            disabled={isGeneratingScript || isGeneratingAudio}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1C2A39] hover:bg-[#25384d] disabled:opacity-60 text-[#D4AF37] text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isGeneratingScript ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Writing 8–10 Min Episode...</span>
              </>
            ) : episode ? (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>Regenerate Script</span>
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" />
                <span>Write Week {week.weekNumber} Episode</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleGenerateAudio}
            disabled={isGeneratingScript || isGeneratingAudio}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c29f31] disabled:opacity-60 text-[#1C2A39] text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isGeneratingAudio ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {audioProgress
                    ? `Recording Voice (${audioProgress.done}/${audioProgress.total})...`
                    : 'Recording Voice...'}
                </span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                <span>{audioUrl ? 'Re-Record Host Voice' : 'Generate Host Voice Audio'}</span>
              </>
            )}
          </button>

          {!audioUrl && (
            <button
              type="button"
              onClick={handleQuickListen}
              disabled={isGeneratingScript || isGeneratingAudio}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#D4AF37]/25 text-xs font-semibold text-[#1C2A39] hover:border-[#D4AF37] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isQuickSpeaking ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop Preview</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Quick Preview</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Alternating Voice Schedule & Mode Selector */}
        <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-[#D4AF37]/15">
          <div className="text-xs text-[#7A8B7B] flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
            <span className="font-semibold text-[#1C2A39]">
              {alternateMode === 'cohost'
                ? `Co-Hosts: ${hostVoices.primary.name} & ${hostVoices.cohost.name}`
                : `Host Voice: ${hostVoices.primary.name}`}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {alternateMode === 'cohost'
                ? 'Alternates male & female voices across sections'
                : `${hostVoices.primary.description} (alternates each week)`}
            </span>
          </div>

          <div className="flex items-center gap-1 bg-white p-0.5 rounded-xl border border-[#D4AF37]/20">
            <button
              type="button"
              onClick={() => setAlternateMode('weekly')}
              disabled={isGeneratingAudio}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                alternateMode === 'weekly'
                  ? 'bg-[#1C2A39] text-[#D4AF37]'
                  : 'text-[#7A8B7B] hover:text-[#1C2A39]'
              }`}
            >
              Alternate Weekly
            </button>
            <button
              type="button"
              onClick={() => setAlternateMode('cohost')}
              disabled={isGeneratingAudio}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                alternateMode === 'cohost'
                  ? 'bg-[#1C2A39] text-[#D4AF37]'
                  : 'text-[#7A8B7B] hover:text-[#1C2A39]'
              }`}
            >
              Alternate Co-Hosts
            </button>
          </div>
        </div>

        {/* Studio Voice Generation Progress */}
        {isGeneratingAudio && audioProgress && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#7A8B7B]">
              <span>
                {alternateMode === 'cohost'
                  ? `Recording with ${hostVoices.primary.name} & ${hostVoices.cohost.name} · Alternating sections`
                  : `Recording with ${hostVoices.primary.name} · Steady pace with hopeful lift`}
              </span>
              <span className="tabular-nums">
                {Math.round((audioProgress.done / Math.max(1, audioProgress.total)) * 100)}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#1C2A39]/10 overflow-hidden">
              <div
                className="h-full bg-[#D4AF37] transition-all duration-300"
                style={{
                  width: `${Math.max(
                    12,
                    Math.round((audioProgress.done / Math.max(1, audioProgress.total)) * 100)
                  )}%`
                }}
              />
            </div>
          </div>
        )}

        {/* Generated Studio WAV Audio Player */}
        {audioUrl && (
          <div className="bg-white rounded-xl p-3.5 border border-[#D4AF37]/25 space-y-3">
            <audio
              ref={audioRef}
              src={audioUrl}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onEnded={() => {
                setIsAudioPlaying(false);
                const updated = storageService.markPodcastWeekListened(week.weekNumber);
                setListenedWeeks(updated);
              }}
              className="hidden"
            />

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleStudioAudio}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1C2A39] hover:bg-[#25384d] text-[#D4AF37] text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isAudioPlaying ? (
                    <>
                      <Pause className="w-4 h-4" />
                      <span>Pause Episode</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Play Episode</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleCycleRate}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F9F6F0] border border-[#D4AF37]/25 text-xs font-semibold text-[#1C2A39] tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {currentRate}x
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleAmbientBacking}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    withAmbient
                      ? 'bg-[#D4AF37]/25 text-[#1C2A39] border border-[#D4AF37]/50'
                      : 'bg-[#F9F6F0] text-[#7A8B7B] border border-[#D4AF37]/20 hover:text-[#1C2A39]'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Soft Backing</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadAudioWav}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F9F6F0] hover:bg-[#D4AF37]/20 border border-[#D4AF37]/25 text-xs font-semibold text-[#1C2A39] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>WAV</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-[11px] font-mono tabular-nums text-[#7A8B7B] w-10">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.5}
                value={currentTime}
                onChange={handleSeek}
                aria-label="Episode audio timeline"
                className="flex-1 accent-[#D4AF37] cursor-pointer"
              />
              <span className="text-[11px] font-mono tabular-nums text-[#7A8B7B] w-10 text-right">
                {formatTime(duration)}
              </span>
            </div>
          </div>
        )}

        {errorMessage && (
          <p className="text-xs text-[#1C2A39] bg-white border border-[#D4AF37]/40 rounded-xl px-3.5 py-2.5">
            {errorMessage}
          </p>
        )}
      </div>

      {/* Generated Episode Outputs (D: Show Notes & C: Full Read-Aloud Script) */}
      {episode && (
        <div className="space-y-4 pt-1 border-t border-[#D4AF37]/20">
          {/* D. Show Notes & Key Scriptures */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#1C2A39] block">
              Show Notes
            </span>
            <p className="text-xs sm:text-sm text-[#2B2B2B]/85 leading-relaxed">
              {episode.showNotes}
            </p>
            {episode.keyScriptures.length > 0 && (
              <p className="text-xs text-[#7A8B7B] pt-0.5">
                Key Scriptures (KJV): {episode.keyScriptures.join(' · ')}
              </p>
            )}
          </div>

          {/* C. Read-Aloud Script Controls */}
          <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
            <button
              type="button"
              onClick={() => setShowFullScript((prev) => !prev)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F9F6F0] hover:bg-[#D4AF37]/15 border border-[#D4AF37]/25 text-xs font-semibold text-[#1C2A39] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>{showFullScript ? 'Hide Read-Aloud Script' : 'Read Full Script'}</span>
              {showFullScript ? (
                <ChevronUp className="w-4 h-4 text-[#7A8B7B]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#7A8B7B]" />
              )}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyScript}
                className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[#1C2A39] hover:bg-[#F9F6F0] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedScript ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#7A8B7B]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#7A8B7B]" />
                    <span>Copy All</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadScriptTxt}
                className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[#1C2A39] hover:bg-[#F9F6F0] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#7A8B7B]" />
                <span>Export .txt</span>
              </button>
            </div>
          </div>

          {showFullScript && (
            <div className="bg-[#F9F6F0] rounded-xl p-4 sm:p-5 border border-[#D4AF37]/20 max-h-[420px] overflow-y-auto space-y-3 text-sm text-[#2B2B2B] leading-relaxed whitespace-pre-wrap font-sans-sacred">
              {episode.script}
            </div>
          )}
        </div>
      )}

      {/* Weekly Source Material: Reflection Questions, Next Week & Paste-Ready Input Block */}
      <div className="space-y-3 pt-3 border-t border-[#D4AF37]/20">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-[#1C2A39]">
              Week {week.weekNumber} Reflection &amp; Focus
            </span>
            <span className="text-xs text-[#7A8B7B]">
              Next: {week.nextWeekTitle}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-[#2B2B2B]/80 leading-relaxed">
            {week.weeklyReflection}
          </p>

          {week.reflectionQuestions.length > 0 && (
            <ol className="space-y-1.5 pt-1 text-xs sm:text-sm text-[#2B2B2B]/85 list-decimal list-inside">
              {week.reflectionQuestions.map((question, idx) => (
                <li key={`rq-${week.weekNumber}-${idx}`} className="leading-relaxed">
                  {question}
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
          <button
            type="button"
            onClick={() => setShowInputBlock((prev) => !prev)}
            className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[#1C2A39] hover:bg-[#F9F6F0] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-[#7A8B7B]" />
            <span>
              {showInputBlock
                ? 'Hide Weekly Input Block'
                : `View Week ${week.weekNumber} Input Block (7 Days)`}
            </span>
            {showInputBlock ? (
              <ChevronUp className="w-4 h-4 text-[#7A8B7B]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#7A8B7B]" />
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyInputBlock}
            className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[#1C2A39] hover:bg-[#F9F6F0] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedInputBlock ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#7A8B7B]" />
                <span>Input Block Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[#7A8B7B]" />
                <span>Copy Input Block</span>
              </>
            )}
          </button>
        </div>

        {showInputBlock && (
          <div className="bg-[#F9F6F0] rounded-xl p-4 border border-[#D4AF37]/20 max-h-[360px] overflow-y-auto text-xs text-[#2B2B2B]/90 leading-relaxed whitespace-pre-wrap font-sans-sacred">
            {formattedInputBlock}
          </div>
        )}
      </div>
    </section>
  );
};
