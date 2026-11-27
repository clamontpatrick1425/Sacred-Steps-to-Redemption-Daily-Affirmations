import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Sparkles,
  Award,
  BookOpen,
  Check,
  EyeOff,
  Eye,
  HeartHandshake,
  Trash2,
  RotateCcw
} from 'lucide-react';
import { DailyPrayerFocus, PrayerCategory, PrayerItem } from '../../types';
import { getDayByNumber, getWeekForDay } from '../../data/weeksData';
import { storageService } from '../../services/storageService';
import { sacredAudio } from '../../services/audioService';
import { DailyFocusModal } from './DailyFocusModal';

interface PrayerViewProps {
  currentDayNumber: number;
}

const PRIMARY_CATEGORIES: PrayerCategory[] = [
  'Healing',
  'Family',
  'Recovery',
  'Gratitude',
  'Peace',
  'Courage'
];

export const PrayerView: React.FC<PrayerViewProps> = ({ currentDayNumber }) => {
  const [prayers, setPrayers] = useState<PrayerItem[]>(() => storageService.getPrayers());
  const [savedFocus, setSavedFocus] = useState<DailyPrayerFocus | null>(() =>
    storageService.getDailyPrayerFocus()
  );
  const [isFocusVisible, setIsFocusVisible] = useState<boolean>(() =>
    storageService.getPrayerFocusVisible()
  );
  const [isFocusModalOpen, setIsFocusModalOpen] = useState<boolean>(false);

  // Composer state
  const [newPrayerRequest, setNewPrayerRequest] = useState<string>('');
  const [newPrayerCategory, setNewPrayerCategory] = useState<PrayerCategory>('Healing');
  const [composerFeedback, setComposerFeedback] = useState<string | null>(null);

  // Filter & Management state
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<'All' | PrayerCategory>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'answered'>('all');

  // Answered Testimony inline state
  const [answeringPrayerId, setAnsweringPrayerId] = useState<string | null>(null);
  const [testimonyText, setTestimonyText] = useState<string>('');

  // Inline Delete confirmation state (no window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setPrayers(storageService.getPrayers());
    setSavedFocus(storageService.getDailyPrayerFocus());
    setIsFocusVisible(storageService.getPrayerFocusVisible());
  }, []);

  // Derive default S.T.E.P.-based focus from today's active day
  const dayEntry = getDayByNumber(currentDayNumber);
  const weekData = getWeekForDay(currentDayNumber);

  const defaultStepFocus: DailyPrayerFocus = useMemo(
    () => ({
      dayNumber: currentDayNumber,
      themeTitle: `Day ${currentDayNumber} S.T.E.P. · ${weekData.monthTheme}`,
      scriptureRef: dayEntry.scriptureRef,
      scriptureText: dayEntry.scriptureText,
      prayerPrompt: `Lord, let Your truth anchor me today: "${dayEntry.embrace}" Help me walk this small step with honest grace.`,
      source: 'step',
      updatedAt: new Date().toISOString()
    }),
    [currentDayNumber, weekData.monthTheme, dayEntry.scriptureRef, dayEntry.scriptureText, dayEntry.embrace]
  );

  const activeFocus = savedFocus || defaultStepFocus;

  // Include any legacy categories ('Sobriety', 'Relationships') in filter bar only if present in user prayers
  const availableCategories: PrayerCategory[] = useMemo(() => {
    const extras: PrayerCategory[] = [];
    prayers.forEach((p) => {
      if (!PRIMARY_CATEGORIES.includes(p.category) && !extras.includes(p.category)) {
        extras.push(p.category);
      }
    });
    return [...PRIMARY_CATEGORIES, ...extras];
  }, [prayers]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: prayers.length };
    prayers.forEach((p) => {
      counts[p.category] = (counts[p.category] || 0) + 1;
    });
    return counts;
  }, [prayers]);

  const filteredPrayers = useMemo(() => {
    return prayers.filter((p) => {
      const matchesCat =
        selectedCategoryFilter === 'All' || p.category === selectedCategoryFilter;
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'open' && !p.isAnswered) ||
        (statusFilter === 'answered' && p.isAnswered);
      return matchesCat && matchesStatus;
    });
  }, [prayers, selectedCategoryFilter, statusFilter]);

  const openCount = prayers.filter((p) => !p.isAnswered).length;
  const answeredCount = prayers.filter((p) => p.isAnswered).length;

  const handleCreatePrayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrayerRequest.trim()) return;

    const item: PrayerItem = {
      id: 'p_' + Date.now(),
      date: new Date().toISOString().split('T')[0],
      request: newPrayerRequest.trim(),
      category: newPrayerCategory,
      isAnswered: false
    };

    const updated = [item, ...prayers];
    setPrayers(updated);
    storageService.savePrayers(updated);
    setNewPrayerRequest('');
    setSelectedCategoryFilter('All');
    setStatusFilter('all');
    setComposerFeedback(`Prayer added under ${newPrayerCategory}.`);
    sacredAudio.playSacredChime();
    setTimeout(() => setComposerFeedback(null), 3500);
  };

  const handleCategoryChange = (prayerId: string, nextCategory: PrayerCategory) => {
    const updated = prayers.map((p) =>
      p.id === prayerId ? { ...p, category: nextCategory } : p
    );
    setPrayers(updated);
    storageService.savePrayers(updated);
  };

  const handleRecordTestimony = (prayerId: string) => {
    if (!testimonyText.trim()) return;
    const updated = prayers.map((p) =>
      p.id === prayerId
        ? {
            ...p,
            isAnswered: true,
            testimony: testimonyText.trim(),
            answeredDate: new Date().toISOString().split('T')[0]
          }
        : p
    );
    setPrayers(updated);
    storageService.savePrayers(updated);
    setAnsweringPrayerId(null);
    setTestimonyText('');
    sacredAudio.playSacredChime();
  };

  const handleDeletePrayer = (prayerId: string) => {
    const updated = prayers.filter((p) => p.id !== prayerId);
    setPrayers(updated);
    storageService.savePrayers(updated);
    setConfirmDeleteId(null);
  };

  const handleSelectDailyFocus = (focus: DailyPrayerFocus) => {
    storageService.saveDailyPrayerFocus(focus);
    setSavedFocus(focus);
    setIsFocusVisible(true);
    sacredAudio.playSacredChime();
  };

  const handleToggleFocusVisible = (visible: boolean) => {
    storageService.setPrayerFocusVisible(visible);
    setIsFocusVisible(visible);
  };

  const handleResetToStepFocus = () => {
    storageService.clearDailyPrayerFocus();
    setSavedFocus(null);
    setIsFocusVisible(true);
    storageService.setPrayerFocusVisible(true);
  };

  const handleSeedComposerFromFocus = () => {
    setNewPrayerRequest(activeFocus.prayerPrompt);
    const el = document.getElementById('daily-prayer-textarea');
    if (el) {
      el.focus();
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="pb-28">
      {/* Editorial Sanctuary Header */}
      <div className="bg-[#1C2A39] text-[#F9F6F0] px-5 py-6 border-b border-[#D4AF37]/20">
        <div className="max-w-xl mx-auto space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs uppercase tracking-widest text-[#D4AF37] font-semibold">
              Daily Prayer Sanctuary
            </span>
            <span className="text-xs text-[#F9F6F0]/75">
              {openCount} open · {answeredCount} answered
            </span>
          </div>
          <h1 className="font-serif-sacred text-2xl sm:text-3xl font-bold">
            Bring Today Honestly Before God
          </h1>
          <p className="text-xs sm:text-sm text-[#F9F6F0]/80 leading-relaxed">
            I keep this quiet place simple. Write what weighs on your heart, sort your prayers by what matters today, and remember how God met you along the way.
          </p>
        </div>
      </div>

      <div className="max-w-xl mx-auto px-4 mt-5 space-y-6">
        {/* SECTION 1: OPTIONAL DAILY PRAYER FOCUS */}
        {isFocusVisible ? (
          <section className="bg-white rounded-2xl border border-[#D4AF37]/35 p-5 shadow-xs space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7A8B7B]">
                  <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>
                    Optional Daily Focus ·{' '}
                    {savedFocus?.source === 'scripture-theme'
                      ? 'Selected Scripture Theme'
                      : `Day ${currentDayNumber} S.T.E.P.`}
                  </span>
                </div>
                <h2 className="font-serif-sacred text-xl font-bold text-[#1C2A39]">
                  {activeFocus.themeTitle}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsFocusModalOpen(true)}
                  className="min-h-[44px] px-3.5 py-2 bg-[#1C2A39] hover:bg-[#25384d] text-[#D4AF37] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Add Daily Focus</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleFocusVisible(false)}
                  aria-label="Hide optional daily focus"
                  title="Hide optional daily focus"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#7A8B7B] hover:text-[#1C2A39] hover:bg-[#F9F6F0] transition-colors cursor-pointer"
                >
                  <EyeOff className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="bg-[#F9F6F0] rounded-xl p-4 space-y-2 border border-[#D4AF37]/20">
              <p className="font-serif-sacred italic text-base text-[#1C2A39] leading-relaxed">
                {activeFocus.scriptureText}
              </p>
              <span className="text-xs font-semibold text-[#7A8B7B] block">
                — {activeFocus.scriptureRef}
              </span>
            </div>

            <p className="font-script-sacred text-xl text-[#1C2A39] leading-snug">
              “{activeFocus.prayerPrompt}”
            </p>

            <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
              <button
                type="button"
                onClick={handleSeedComposerFromFocus}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 text-[#1C2A39] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <HeartHandshake className="w-4 h-4 text-[#D4AF37]" />
                <span>Pray This Into My List</span>
              </button>

              {savedFocus && (
                <button
                  type="button"
                  onClick={handleResetToStepFocus}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium text-[#7A8B7B] hover:text-[#1C2A39] flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Use Day {currentDayNumber} S.T.E.P.</span>
                </button>
              )}
            </div>
          </section>
        ) : (
          <div className="bg-white/80 rounded-2xl border border-[#D4AF37]/25 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs text-[#7A8B7B]">
              Daily S.T.E.P. prayer focus is tucked away for now.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleToggleFocusVisible(true)}
                className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold text-[#1C2A39] hover:bg-[#F9F6F0] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-[#7A8B7B]" />
                <span>Show Focus</span>
              </button>
              <button
                type="button"
                onClick={() => setIsFocusModalOpen(true)}
                className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-[#1C2A39] text-[#D4AF37] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Daily Focus</span>
              </button>
            </div>
          </div>
        )}

        {/* SECTION 2: WRITE A DAILY PRAYER REQUEST */}
        <form
          onSubmit={handleCreatePrayer}
          className="bg-white rounded-2xl border border-[#D4AF37]/30 p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif-sacred text-xl font-bold text-[#1C2A39]">
              Write a Prayer Request
            </h2>
            {composerFeedback && (
              <span className="text-xs font-semibold text-[#7A8B7B] flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-[#7A8B7B]" />
                <span>{composerFeedback}</span>
              </span>
            )}
          </div>

          <textarea
            id="daily-prayer-textarea"
            value={newPrayerRequest}
            onChange={(e) => setNewPrayerRequest(e.target.value)}
            rows={3}
            required
            placeholder="Say it plain. What are we asking God to carry with us today?..."
            className="w-full text-sm p-3.5 rounded-xl border border-[#D4AF37]/30 bg-[#F9F6F0]/60 text-[#2B2B2B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 resize-none"
          />

          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#7A8B7B] block">
              Category
            </span>
            <div className="flex flex-wrap gap-2">
              {PRIMARY_CATEGORIES.map((category) => {
                const isSelected = newPrayerCategory === category;
                return (
                  <button
                    key={`composer-cat-${category}`}
                    type="button"
                    onClick={() => setNewPrayerCategory(category)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'bg-[#1C2A39] text-[#D4AF37] shadow-xs'
                        : 'bg-[#F9F6F0] text-[#2B2B2B]/80 border border-[#D4AF37]/20 hover:border-[#D4AF37]'
                    }`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[44px] py-2.5 px-4 bg-[#D4AF37] hover:bg-[#c29f31] text-[#1C2A39] font-semibold text-sm rounded-xl shadow-xs transition-all active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Save to Prayer List</span>
          </button>
        </form>

        {/* SECTION 3: FILTER & MANAGE PRAYERS */}
        <section className="space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-serif-sacred text-xl font-bold text-[#1C2A39]">
                My Prayers &amp; Answered Mercy
              </h2>

              {/* Status Filter */}
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-[#D4AF37]/25">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'open', label: 'Open' },
                  { id: 'answered', label: 'Answered' }
                ].map((st) => (
                  <button
                    key={`status-filter-${st.id}`}
                    type="button"
                    onClick={() => setStatusFilter(st.id as 'all' | 'open' | 'answered')}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      statusFilter === st.id
                        ? 'bg-[#1C2A39] text-[#D4AF37]'
                        : 'text-[#7A8B7B] hover:text-[#1C2A39]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Category Filter Buttons */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
              <button
                type="button"
                onClick={() => setSelectedCategoryFilter('All')}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategoryFilter === 'All'
                    ? 'bg-[#1C2A39] text-[#D4AF37]'
                    : 'bg-white text-[#2B2B2B]/80 border border-[#D4AF37]/20 hover:border-[#D4AF37]'
                }`}
              >
                All ({categoryCounts.All || 0})
              </button>
              {availableCategories.map((cat) => {
                const count = categoryCounts[cat] || 0;
                const isActive = selectedCategoryFilter === cat;
                return (
                  <button
                    key={`filter-cat-${cat}`}
                    type="button"
                    onClick={() => setSelectedCategoryFilter(cat)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#1C2A39] text-[#D4AF37]'
                        : 'bg-white text-[#2B2B2B]/80 border border-[#D4AF37]/20 hover:border-[#D4AF37]'
                    }`}
                  >
                    {cat} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prayer List */}
          {filteredPrayers.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#D4AF37]/25 p-6 text-center space-y-2">
              <p className="font-serif-sacred text-lg font-bold text-[#1C2A39]">
                Quiet here for this filter.
              </p>
              <p className="text-xs text-[#7A8B7B] leading-relaxed">
                Whenever something rises in your heart for {selectedCategoryFilter === 'All' ? 'today' : selectedCategoryFilter}, write it above and leave it in God&apos;s hands.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPrayers.map((prayer, pIdx) => (
                <article
                  key={`prayer-card-${prayer.id || pIdx}-${pIdx}`}
                  className={`bg-white rounded-2xl p-4 sm:p-5 border transition-all shadow-xs space-y-3 ${
                    prayer.isAnswered
                      ? 'border-[#D4AF37]/60 bg-[#F9F6F0]/40'
                      : 'border-[#D4AF37]/25'
                  }`}
                >
                  {/* Top Metadata & Actions */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-xs">
                      <label htmlFor={`cat-select-${prayer.id}`} className="sr-only">
                        Category for prayer
                      </label>
                      <select
                        id={`cat-select-${prayer.id}`}
                        value={prayer.category}
                        onChange={(e) =>
                          handleCategoryChange(prayer.id, e.target.value as PrayerCategory)
                        }
                        className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#F9F6F0] border border-[#D4AF37]/30 text-xs font-semibold text-[#1C2A39] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 cursor-pointer"
                      >
                        {availableCategories.map((catOption) => (
                          <option key={`opt-${prayer.id}-${catOption}`} value={catOption}>
                            {catOption}
                          </option>
                        ))}
                      </select>
                      <span className="text-[#7A8B7B]">· {prayer.date}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      {prayer.isAnswered ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-[#1C2A39]">
                          <Award className="w-4 h-4 text-[#D4AF37]" />
                          <span>Answered</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAnsweringPrayerId(
                              answeringPrayerId === prayer.id ? null : prayer.id
                            );
                            setTestimonyText('');
                          }}
                          className="min-h-[44px] px-2.5 text-xs font-semibold text-[#1C2A39] hover:text-[#D4AF37] underline underline-offset-4 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Record Answer
                        </button>
                      )}

                      {confirmDeleteId === prayer.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeletePrayer(prayer.id)}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#1C2A39] text-[#F9F6F0] text-xs font-semibold cursor-pointer"
                          >
                            Release
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[36px] px-2 py-1 text-xs text-[#7A8B7B] cursor-pointer"
                          >
                            Keep
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(prayer.id)}
                          aria-label="Remove prayer"
                          title="Release prayer"
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#7A8B7B] hover:text-[#1C2A39] hover:bg-[#F9F6F0] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Prayer Body */}
                  <p className="text-sm text-[#2B2B2B] leading-relaxed">{prayer.request}</p>

                  {/* Answered Testimony */}
                  {prayer.isAnswered && prayer.testimony && (
                    <div className="p-3.5 bg-[#F9F6F0] rounded-xl border border-[#D4AF37]/30 space-y-1">
                      <span className="text-[11px] font-bold text-[#7A8B7B] uppercase tracking-wider block">
                        God&apos;s Faithfulness · {prayer.answeredDate}
                      </span>
                      <p className="font-serif-sacred text-base italic text-[#1C2A39] leading-relaxed">
                        “{prayer.testimony}”
                      </p>
                    </div>
                  )}

                  {/* Inline Answer Form */}
                  {answeringPrayerId === prayer.id && (
                    <div className="pt-3 border-t border-[#D4AF37]/20 space-y-2.5">
                      <label
                        htmlFor={`testimony-input-${prayer.id}`}
                        className="text-xs font-bold text-[#1C2A39] block"
                      >
                        How did God meet or answer this prayer?
                      </label>
                      <textarea
                        id={`testimony-input-${prayer.id}`}
                        value={testimonyText}
                        onChange={(e) => setTestimonyText(e.target.value)}
                        rows={2}
                        placeholder="Write what happened—even small mercies count..."
                        className="w-full text-xs sm:text-sm p-3 rounded-xl border border-[#D4AF37]/35 bg-[#F9F6F0]/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 resize-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRecordTestimony(prayer.id)}
                          className="min-h-[44px] px-4 py-2 bg-[#D4AF37] hover:bg-[#c29f31] text-[#1C2A39] font-semibold text-xs rounded-xl whitespace-nowrap cursor-pointer"
                        >
                          Save Testimony
                        </button>
                        <button
                          type="button"
                          onClick={() => setAnsweringPrayerId(null)}
                          className="min-h-[44px] px-3 py-2 text-xs text-[#7A8B7B] hover:text-[#1C2A39] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Add Daily Focus Modal */}
      <DailyFocusModal
        isOpen={isFocusModalOpen}
        currentDayNumber={currentDayNumber}
        activeFocus={activeFocus}
        onClose={() => setIsFocusModalOpen(false)}
        onSelectFocus={handleSelectDailyFocus}
      />
    </div>
  );
};
