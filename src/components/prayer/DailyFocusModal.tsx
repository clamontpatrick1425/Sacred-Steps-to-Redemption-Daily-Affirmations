import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Sparkles, BookOpen, Check, Sun } from 'lucide-react';
import { DailyPrayerFocus } from '../../types';
import { getDayByNumber, getWeekForDay } from '../../data/weeksData';
import { MEMORY_VERSES } from '../../data/memoryVerses';
import { MONTHS_DATA } from '../../data/months';

interface DailyFocusModalProps {
  isOpen: boolean;
  currentDayNumber: number;
  activeFocus: DailyPrayerFocus | null;
  onClose: () => void;
  onSelectFocus: (focus: DailyPrayerFocus) => void;
}

const THEME_PRAYER_PROMPTS: Record<number, string> = {
  1: 'Father, strip away every false label I have carried and anchor me in who You say I am today.',
  2: 'Lord, when shame knocks at my door today, remind me that Your grace already covered what I cannot undo.',
  3: 'God, I do not need to see the whole staircase. Give me quiet faith to trust You with this one next hour.',
  4: 'Jesus, meet me in the places where old habits still try to pull me back, and walk me into real freedom.',
  5: 'Healer of broken hearts, tend gently to the wounds beneath my habits and restore what has felt bruised.',
  6: 'Lord, let daily structure feel like Your loving protection today, never like a punishment.',
  7: 'God, give me steady courage for the honest conversations and steps I have been tempted to avoid.',
  8: 'Father, help me release the weight of unforgiveness—toward others and toward myself—into Your hands.',
  9: 'Prince of Peace, quiet the storm in my thoughts when restlessness tries to fill old spaces.',
  10: 'Lord, use every scar in my story for something redemptive, and show me one small way to serve today.',
  11: 'God, open my eyes to notice one concrete mercy today, even if this season still feels tender.',
  12: 'Father, thank You that I am a new creation in Christ—unfinished, still growing, and deeply loved.'
};

export const DailyFocusModal: React.FC<DailyFocusModalProps> = ({
  isOpen,
  currentDayNumber,
  activeFocus,
  onClose,
  onSelectFocus
}) => {
  const dayEntry = getDayByNumber(currentDayNumber);
  const weekData = getWeekForDay(currentDayNumber);

  const stepOption: DailyPrayerFocus = {
    dayNumber: currentDayNumber,
    themeTitle: `Day ${currentDayNumber} S.T.E.P. · ${weekData.monthTheme}`,
    scriptureRef: dayEntry.scriptureRef,
    scriptureText: dayEntry.scriptureText,
    prayerPrompt: `Lord, let Your truth anchor me today: "${dayEntry.embrace}" Help me live this small step in quiet grace.`,
    source: 'step',
    updatedAt: new Date().toISOString()
  };

  const scriptureThemes: DailyPrayerFocus[] = MEMORY_VERSES.map((mv) => {
    const monthMeta = MONTHS_DATA.find((m) => m.monthNumber === mv.monthNumber);
    return {
      dayNumber: currentDayNumber,
      themeTitle: monthMeta ? monthMeta.theme : `${mv.theme}: Anchored in Scripture`,
      scriptureRef: mv.reference,
      scriptureText: mv.text,
      prayerPrompt:
        THEME_PRAYER_PROMPTS[mv.monthNumber] ||
        `Lord, anchor my heart in ${mv.reference} today as I walk forward in grace.`,
      source: 'scripture-theme',
      updatedAt: new Date().toISOString()
    };
  });

  const [selectedTheme, setSelectedTheme] = useState<DailyPrayerFocus>(
    activeFocus || stepOption
  );
  const [customPrompt, setCustomPrompt] = useState<string>(
    activeFocus?.prayerPrompt || stepOption.prayerPrompt
  );

  useEffect(() => {
    if (isOpen) {
      const initial = activeFocus || stepOption;
      setSelectedTheme(initial);
      setCustomPrompt(initial.prayerPrompt);
    }
  }, [isOpen, currentDayNumber]);

  const handleChooseOption = (option: DailyPrayerFocus) => {
    setSelectedTheme(option);
    setCustomPrompt(option.prayerPrompt);
  };

  const handleConfirm = () => {
    onSelectFocus({
      ...selectedTheme,
      dayNumber: currentDayNumber,
      prayerPrompt: customPrompt.trim() || selectedTheme.prayerPrompt,
      updatedAt: new Date().toISOString()
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="daily-focus-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-[#1C2A39]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            key="daily-focus-modal-sheet"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xl bg-[#F9F6F0] rounded-t-3xl sm:rounded-3xl border border-[#D4AF37]/30 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            {/* Mobile Sheet Drag Handle */}
            <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1.5 bg-[#7A8B7B]/30 rounded-full" />
            </div>

            {/* Header */}
            <div className="px-6 py-4 bg-[#1C2A39] text-[#F9F6F0] flex items-center justify-between shrink-0">
              <div className="space-y-0.5">
                <span className="text-[11px] uppercase tracking-widest text-[#D4AF37] font-semibold block">
                  Optional Daily Prayer Focus
                </span>
                <h2 className="font-serif-sacred text-xl sm:text-2xl font-bold">
                  Choose Today&apos;s Scripture Theme
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close daily focus modal"
                className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-[#F9F6F0]/80 hover:text-[#D4AF37] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
              <p className="text-xs sm:text-sm text-[#2B2B2B]/80 leading-relaxed">
                Pick one anchor scripture and theme to carry into prayer today. No pressure—choose whatever meets you honestly right where you are.
              </p>

              {/* Today's S.T.E.P. Theme Option */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#7A8B7B] block">
                  Today&apos;s S.T.E.P. Walk
                </span>
                <button
                  type="button"
                  onClick={() => handleChooseOption(stepOption)}
                  className={`w-full text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                    selectedTheme.themeTitle === stepOption.themeTitle &&
                    selectedTheme.source === 'step'
                      ? 'bg-white border-[#D4AF37] ring-2 ring-[#D4AF37]/30 shadow-sm'
                      : 'bg-white/80 border-[#D4AF37]/25 hover:border-[#D4AF37]/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#D4AF37]">
                        <Sun className="w-4 h-4 shrink-0" />
                        <span>
                          Day {currentDayNumber} · Week {weekData.weekNumber}
                        </span>
                      </div>
                      <h3 className="font-serif-sacred text-lg font-bold text-[#1C2A39]">
                        {weekData.monthTheme}
                      </h3>
                      <p className="font-serif-sacred italic text-sm text-[#2B2B2B]/85 leading-relaxed">
                        {dayEntry.scriptureText}
                      </p>
                      <span className="text-xs font-semibold text-[#7A8B7B] block">
                        — {dayEntry.scriptureRef}
                      </span>
                    </div>
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-1 ${
                        selectedTheme.themeTitle === stepOption.themeTitle &&
                        selectedTheme.source === 'step'
                          ? 'bg-[#D4AF37] text-[#1C2A39]'
                          : 'border border-[#7A8B7B]/40'
                      }`}
                    >
                      {selectedTheme.themeTitle === stepOption.themeTitle &&
                        selectedTheme.source === 'step' && <Check className="w-3.5 h-3.5" />}
                    </div>
                  </div>
                </button>
              </div>

              {/* 12 Scripture-Based Prayer Themes */}
              <div className="space-y-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#7A8B7B] block">
                  Scripture-Based Prayer Themes
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {scriptureThemes.map((theme, idx) => {
                    const isSelected =
                      selectedTheme.themeTitle === theme.themeTitle &&
                      selectedTheme.scriptureRef === theme.scriptureRef;
                    return (
                      <button
                        key={`prayer-theme-${theme.scriptureRef}-${idx}`}
                        type="button"
                        onClick={() => handleChooseOption(theme)}
                        className={`text-left p-4 rounded-2xl border transition-all flex flex-col justify-between gap-2 cursor-pointer min-h-[44px] ${
                          isSelected
                            ? 'bg-white border-[#D4AF37] ring-2 ring-[#D4AF37]/30 shadow-sm'
                            : 'bg-white/80 border-[#D4AF37]/20 hover:border-[#D4AF37]/60'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold text-[#1C2A39] leading-snug">
                              {theme.themeTitle}
                            </span>
                            {isSelected && (
                              <span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#1C2A39] flex items-center justify-center shrink-0">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <p className="font-serif-sacred italic text-sm text-[#2B2B2B]/80 line-clamp-3 leading-snug">
                            {theme.scriptureText}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#7A8B7B] pt-1">
                          <BookOpen className="w-3.5 h-3.5 text-[#D4AF37]" />
                          <span>{theme.scriptureRef}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Customize Focus Prayer Note */}
              <div className="bg-white rounded-2xl p-4 border border-[#D4AF37]/30 space-y-2">
                <label
                  htmlFor="daily-focus-prayer-prompt"
                  className="text-xs font-bold text-[#1C2A39] block"
                >
                  Personalize Today&apos;s Prayer Focus (Optional)
                </label>
                <textarea
                  id="daily-focus-prayer-prompt"
                  rows={3}
                  value={customPrompt}
                  onChange={(e) => setCustomPrompt(e.target.value)}
                  placeholder="Write a simple, honest prayer around this scripture..."
                  className="w-full text-sm p-3 rounded-xl border border-[#D4AF37]/30 bg-[#F9F6F0]/70 text-[#2B2B2B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 resize-none"
                />
              </div>
            </div>

            {/* Footer CTA */}
            <div className="px-5 py-4 bg-white border-t border-[#D4AF37]/20 flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#7A8B7B] hover:text-[#1C2A39] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="min-h-[44px] px-5 py-2.5 bg-[#1C2A39] hover:bg-[#25384d] text-[#D4AF37] font-semibold text-xs sm:text-sm rounded-xl shadow-sm transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Set Today&apos;s Focus</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
