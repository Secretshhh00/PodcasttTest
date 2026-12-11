import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clapperboard,
  Columns2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Flame,
  Glasses,
  Heart,
  Link2,
  MessageSquarePlus,
  Mic,
  MicOff,
  Monitor,
  Music2,
  Pause,
  Pin,
  Play,
  Plus,
  Radio,
  RotateCcw,
  ScanFace,
  Send,
  Shuffle,
  SkipForward,
  Smartphone,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Volume1,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  AMBIENT_AUDIO_PRESETS,
  AVATAR_PALETTE,
  CHAT_PHASES,
  COZY_PLAYLIST_PRESETS,
  DEFAULT_YOUTUBE_BGM_URL,
  GIFT_CATALOG,
  HOST_AVATAR_URL,
  SUGGESTED_SENDERS,
} from '../data/podcastData.ts';
import type {
  AspectMode,
  AudioPresetId,
  ChatMessage,
  ChatPhase,
  ChatScriptLine,
  ChatSpeed,
  FaceFilterState,
  GiftId,
  GuestStarState,
  HudScale,
  LiveState,
  ReactionKind,
} from '../types/live.ts';
import { GiftVisual } from './GiftVisual.tsx';

interface ControlDashboardProps {
  state: LiveState;
  studioMode: 'dashboard' | 'panel';
  isConnected: boolean;
  cloudConnected: boolean;
  remoteStageOnline: boolean;
  remotePanelOnline: boolean;
  onSetAspectMode: (mode: AspectMode) => void;
  onSetHudScale: (scale: HudScale) => void;
  onPatchState: (patch: Partial<LiveState>) => void;
  onUpdateFilter: (patch: Partial<FaceFilterState>) => void;
  onUpdateGuestStar: (patch: Partial<GuestStarState>) => void;
  onRegenerateGuestRoom: () => void;
  onResetStartingSoon: () => void;
  onToggleLive: (isLive: boolean) => void;
  onResetTimer: () => void;
  onPushChat: (message: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  onClearChat: () => void;
  onTriggerBurst: (kind: ReactionKind, count: number) => void;
  onSendGift: (giftId: GiftId, sender: string, senderColor: string) => void;
  onSetActiveQa: (qaId: string | null) => void;
  onAddQa: (author: string, topic: string, question: string) => void;
  onRemoveQa: (qaId: string) => void;
  onOpenInlineStage: () => void;
  onSwitchToPanelMode: () => void;
}

const SPEED_BASE_MS: Record<ChatSpeed, number> = {
  slow: 2800,
  natural: 1650,
  lively: 900,
};

function formatDuration(startedAt: number | null, now: number): string {
  if (!startedAt) return '00:00';
  const sec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export const ControlDashboard: React.FC<ControlDashboardProps> = ({
  state,
  studioMode,
  isConnected,
  cloudConnected,
  remoteStageOnline,
  remotePanelOnline,
  onSetAspectMode,
  onSetHudScale,
  onPatchState,
  onUpdateFilter,
  onUpdateGuestStar,
  onRegenerateGuestRoom,
  onResetStartingSoon,
  onToggleLive,
  onResetTimer,
  onPushChat,
  onClearChat,
  onTriggerBurst,
  onSendGift,
  onSetActiveQa,
  onAddQa,
  onRemoveQa,
  onOpenInlineStage,
  onSwitchToPanelMode,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [linkCopied, setLinkCopied] = useState(false);
  const [guestLinkCopied, setGuestLinkCopied] = useState(false);
  const [panelLinkCopied, setPanelLinkCopied] = useState(false);

  // Phased English Chat Sequencer (ON by default for lively natural flow!)
  const [activePhaseId, setActivePhaseId] = useState<string>(CHAT_PHASES[0].id);
  const [phaseCursors, setPhaseCursors] = useState<Record<string, number>>(() =>
    Object.fromEntries(CHAT_PHASES.map((p) => [p.id, 0])),
  );
  const [firedScriptIds, setFiredScriptIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [autoAdvancePhases, setAutoAdvancePhases] = useState(true);
  const [chatSpeed, setChatSpeed] = useState<ChatSpeed>('natural');

  // Sudden Random Gifts + Real-Life Ambient Viewer Hearts
  const [autoRandomGifts, setAutoRandomGifts] = useState(true);
  const [ambientHeartsOn, setAmbientHeartsOn] = useState(true);

  // Custom Chat Composer
  const [customUser, setCustomUser] = useState('starry_sky99');
  const [customReplyTo, setCustomReplyTo] = useState('');
  const [customText, setCustomText] = useState('');

  // Gift Sender Selection
  const [giftSender, setGiftSender] = useState(SUGGESTED_SENDERS[0].name);

  // New Q&A Composer
  const [qaAuthor, setQaAuthor] = useState('');
  const [qaTopic, setQaTopic] = useState('Manners');
  const [qaQuestion, setQaQuestion] = useState('');

  const [mobileSection, setMobileSection] = useState<'stage' | 'chat' | 'qa'>(
    'stage',
  );

  const cursorsRef = useRef(phaseCursors);
  cursorsRef.current = phaseCursors;
  const activePhaseRef = useRef(activePhaseId);
  activePhaseRef.current = activePhaseId;

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // If Device 3 (?mode=panel) connects remotely while Device 1 setup dashboard is open, pause auto-timers on setup tab to prevent double chat/gifts
  useEffect(() => {
    if (studioMode === 'dashboard' && remotePanelOnline) {
      setIsAutoPlaying(false);
      setAutoRandomGifts(false);
      setAmbientHeartsOn(false);
    }
  }, [remotePanelOnline, studioMode]);

  const currentPhase: ChatPhase = useMemo(
    () => CHAT_PHASES.find((p) => p.id === activePhaseId) ?? CHAT_PHASES[0],
    [activePhaseId],
  );

  const currentCursor = phaseCursors[currentPhase.id] ?? 0;

  const fireScriptLine = useCallback(
    (line: ChatScriptLine) => {
      onPushChat({
        username: line.username,
        text: line.text,
        replyTo: line.replyTo,
        badge: line.badge,
        avatarColor: line.avatarColor,
      });
      setFiredScriptIds((prev) => {
        const next = new Set(prev);
        next.add(line.id);
        return next;
      });
    },
    [onPushChat],
  );

  const fireNextInPhase = () => {
    const idx = phaseCursors[currentPhase.id] ?? 0;
    if (idx >= currentPhase.lines.length) {
      setPhaseCursors((prev) => ({ ...prev, [currentPhase.id]: 0 }));
      return;
    }
    const line = currentPhase.lines[idx];
    fireScriptLine(line);
    setPhaseCursors((prev) => ({ ...prev, [currentPhase.id]: idx + 1 }));
  };

  const fireNextBurst = (count = 5) => {
    const idx = phaseCursors[currentPhase.id] ?? 0;
    const end = Math.min(currentPhase.lines.length, idx + count);
    for (let i = idx; i < end; i++) {
      const line = currentPhase.lines[i];
      window.setTimeout(() => {
        fireScriptLine(line);
      }, (i - idx) * 240);
    }
    setPhaseCursors((prev) => ({ ...prev, [currentPhase.id]: end }));
  };

  // Organic variable-pacing natural chat stream
  useEffect(() => {
    if (!isAutoPlaying || !state.isLive) return;
    let timerId: number;

    const scheduleNext = () => {
      const base = SPEED_BASE_MS[chatSpeed];
      const jitter = base * (0.65 + Math.random() * 0.85);
      timerId = window.setTimeout(() => {
        const pId = activePhaseRef.current;
        const phaseIdx = CHAT_PHASES.findIndex((p) => p.id === pId);
        const phase = CHAT_PHASES[phaseIdx >= 0 ? phaseIdx : 0];
        const idx = cursorsRef.current[phase.id] ?? 0;

        if (idx < phase.lines.length) {
          const line = phase.lines[idx];
          fireScriptLine(line);
          setPhaseCursors((prev) => ({ ...prev, [phase.id]: idx + 1 }));
        } else if (autoAdvancePhases) {
          const nextPhase = CHAT_PHASES[(phaseIdx + 1) % CHAT_PHASES.length];
          setActivePhaseId(nextPhase.id);
          setPhaseCursors((prev) => ({ ...prev, [nextPhase.id]: 1 }));
          fireScriptLine(nextPhase.lines[0]);
        } else {
          setPhaseCursors((prev) => ({ ...prev, [phase.id]: 1 }));
          fireScriptLine(phase.lines[0]);
        }

        scheduleNext();
      }, jitter);
    };

    scheduleNext();
    return () => window.clearTimeout(timerId);
  }, [autoAdvancePhases, chatSpeed, fireScriptLine, isAutoPlaying, state.isLive]);

  // Real-life ambient background heart taps from live viewers
  useEffect(() => {
    if (!ambientHeartsOn || !state.isLive) return;
    let timerId: number;

    const scheduleHeart = () => {
      const delay = 2200 + Math.random() * 2400;
      timerId = window.setTimeout(() => {
        const amt = Math.random() < 0.72 ? 1 : 2;
        onTriggerBurst('heart', amt);
        scheduleHeart();
      }, delay);
    };

    scheduleHeart();
    return () => window.clearTimeout(timerId);
  }, [ambientHeartsOn, onTriggerBurst, state.isLive]);

  const triggerRandomGiftDrop = useCallback(() => {
    const senderObj =
      SUGGESTED_SENDERS[Math.floor(Math.random() * SUGGESTED_SENDERS.length)];
    const giftObj =
      GIFT_CATALOG[Math.floor(Math.random() * GIFT_CATALOG.length)];
    onSendGift(giftObj.id, senderObj.name, senderObj.color);

    if (giftObj.filterId) {
      window.setTimeout(() => {
        const reactor =
          SUGGESTED_SENDERS[
            Math.floor(Math.random() * SUGGESTED_SENDERS.length)
          ];
        onPushChat({
          username: reactor.name,
          text: `omg look at the ${giftObj.name.toLowerCase()} filter!! 😂✨`,
          avatarColor: reactor.color,
        });
      }, 950);
    }
  }, [onPushChat, onSendGift]);

  // Sudden random gifts arriving periodically during live performance
  useEffect(() => {
    if (!autoRandomGifts || !state.isLive) return;
    let timerId: number;

    const scheduleGift = () => {
      const delay = 9000 + Math.random() * 8500;
      timerId = window.setTimeout(() => {
        triggerRandomGiftDrop();
        scheduleGift();
      }, delay);
    };

    scheduleGift();
    return () => window.clearTimeout(timerId);
  }, [autoRandomGifts, state.isLive, triggerRandomGiftDrop]);

  const stagePath = `${import.meta.env.BASE_URL}?mode=stage&room=${state.guestStar.roomId}`;
  const guestInvitePath = `${import.meta.env.BASE_URL}?mode=guest&room=${state.guestStar.roomId}`;
  const panelPath = `${import.meta.env.BASE_URL}?mode=panel&room=${state.guestStar.roomId}`;

  const stageUrl = useMemo(() => {
    if (typeof window === 'undefined') return stagePath;
    return `${window.location.origin}${stagePath}`;
  }, [stagePath]);

  const guestInviteUrl = useMemo(() => {
    if (typeof window === 'undefined') return guestInvitePath;
    return `${window.location.origin}${guestInvitePath}`;
  }, [guestInvitePath]);

  const panelUrl = useMemo(() => {
    if (typeof window === 'undefined') return panelPath;
    return `${window.location.origin}${panelPath}`;
  }, [panelPath]);

  const handleCopyStageUrl = async () => {
    try {
      await navigator.clipboard.writeText(stageUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyGuestUrl = async () => {
    try {
      await navigator.clipboard.writeText(guestInviteUrl);
      setGuestLinkCopied(true);
      window.setTimeout(() => setGuestLinkCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyPanelUrl = async () => {
    try {
      await navigator.clipboard.writeText(panelUrl);
      setPanelLinkCopied(true);
      window.setTimeout(() => setPanelLinkCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCustomChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customText.trim()) return;
    const matched = SUGGESTED_SENDERS.find(
      (s) => s.name.toLowerCase() === customUser.trim().toLowerCase(),
    );
    const color =
      matched?.color ??
      AVATAR_PALETTE[
        Math.abs(customUser.trim().length) % AVATAR_PALETTE.length
      ];
    onPushChat({
      username: customUser.trim() || 'guest_listener',
      replyTo: customReplyTo.trim() || undefined,
      text: customText.trim(),
      avatarColor: color,
    });
    setCustomText('');
    setCustomReplyTo('');
  };

  const handleAddQaSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qaQuestion.trim()) return;
    onAddQa(qaAuthor || 'listener_live', qaTopic || 'Manners', qaQuestion);
    setQaAuthor('');
    setQaQuestion('');
  };

  const activeQa = useMemo(
    () => state.qaQueue.find((q) => q.id === state.activeQaId) ?? null,
    [state.activeQaId, state.qaQueue],
  );

  const selectedSenderColor = useMemo(() => {
    const found = SUGGESTED_SENDERS.find(
      (s) => s.name.toLowerCase() === giftSender.trim().toLowerCase(),
    );
    return found?.color ?? '#F59E0B';
  }, [giftSender]);

  const filterRemainingSec = useMemo(() => {
    if (!state.faceFilter.activeFilter || state.faceFilter.pinned) return null;
    if (!state.faceFilter.expiresAt) return null;
    return Math.max(0, Math.ceil((state.faceFilter.expiresAt - nowMs) / 1000));
  }, [nowMs, state.faceFilter]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#150D09] via-[#110A07] to-[#0D0705] text-[#F6ECE2] flex flex-col">
      {/* Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-[#D4A373]/14 bg-[#160E0A]/92 backdrop-blur-xl">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={HOST_AVATAR_URL}
              alt="podcastHorizon"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover ring-2 ring-[#D4A373]/60 shrink-0"
            />
            <span className="font-display font-bold text-base sm:text-lg tracking-tight text-[#FBF4EC] whitespace-nowrap shrink-0">
              podcastHorizon
            </span>
            {studioMode === 'panel' && (
              <>
                <span aria-hidden="true" className="text-[#7D614B]">
                  ·
                </span>
                <span className="text-xs font-semibold text-[#E6B88A] whitespace-nowrap shrink-0">
                  Device 3 · Panel
                </span>
              </>
            )}
          </div>

          <nav className="hidden md:flex items-center gap-3.5 text-xs text-[#B99E85] whitespace-nowrap shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[#F4E6D8] font-medium">
              <span
                className={`w-2 h-2 rounded-full ${
                  remoteStageOnline
                    ? 'bg-[#6BCB77] animate-pulse'
                    : isConnected || cloudConnected
                      ? 'bg-[#D4A373]'
                      : 'bg-[#7A5E48]'
                }`}
              />
              {remoteStageOnline
                ? 'Host Live Connected'
                : cloudConnected || isConnected
                  ? 'Cloud Sync Ready'
                  : 'Connecting Sync…'}
            </span>
            <span aria-hidden="true" className="text-[#6F5541]">
              ·
            </span>
            <span className="font-mono tabular-nums text-[#DEC7B0]">
              Room {state.guestStar.roomId}
            </span>
            <span aria-hidden="true" className="text-[#6F5541]">
              ·
            </span>
            <span className="font-mono tabular-nums text-[#DEC7B0]">
              {state.aspectMode} · {formatDuration(state.startedAt, nowMs)}
            </span>
            {studioMode === 'dashboard' && (
              <>
                <span aria-hidden="true" className="text-[#6F5541]">
                  ·
                </span>
                <button
                  type="button"
                  onClick={onSwitchToPanelMode}
                  className="text-[#E6B88A] hover:text-[#F5D6B3] underline-offset-4 hover:underline transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Remote Panel View
                </button>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenInlineStage}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#271912] hover:bg-[#342219] border border-[#D4A373]/20 text-[#FAF2EA] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Use this device/tab as Device 1 Host Live camera"
            >
              <Radio className="w-3.5 h-3.5 text-[#D66853]" />
              <span>Use as Host Cam</span>
            </button>
            <a
              href={stagePath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl bg-gradient-to-r from-[#C85A42] to-[#B0713E] hover:brightness-110 text-[#FFF8F2] text-xs font-semibold shadow-[0_6px_18px_rgba(184,74,57,0.32)] transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open Host Live (New Tab)</span>
              <span className="sm:hidden">Host Live</span>
            </a>
          </div>
        </div>
      </header>

      {studioMode === 'dashboard' && remotePanelOnline && (
        <div className="bg-[#D4A373]/12 border-b border-[#D4A373]/25 px-4 py-2 text-center text-xs text-[#F3D2AD]">
          Device 3 Remote Panel sedang aktif mengontrol room{' '}
          <strong className="font-mono">{state.guestStar.roomId}</strong> — auto-chat &amp; auto-gift di tab ini dijeda agar tidak ganda.
        </div>
      )}

      {/* Mobile Section Switcher */}
      <div className="lg:hidden px-4 pt-3">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#1A100C] border border-[#D4A373]/16">
          <button
            type="button"
            onClick={() => setMobileSection('stage')}
            className={`min-h-[40px] py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              mobileSection === 'stage'
                ? 'bg-[#D4A373] text-[#1A100B]'
                : 'text-[#C9AE94]'
            }`}
          >
            Stage & Gifts
          </button>
          <button
            type="button"
            onClick={() => setMobileSection('chat')}
            className={`min-h-[40px] py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              mobileSection === 'chat'
                ? 'bg-[#D4A373] text-[#1A100B]'
                : 'text-[#C9AE94]'
            }`}
          >
            Chat Flow
          </button>
          <button
            type="button"
            onClick={() => setMobileSection('qa')}
            className={`min-h-[40px] py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              mobileSection === 'qa'
                ? 'bg-[#D4A373] text-[#1A100B]'
                : 'text-[#C9AE94]'
            }`}
          >
            Q&A & Audio
          </button>
        </div>
      </div>

      {/* Main 3-Column Producer Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* COLUMN 1: Show Flow (Intro/Live/Outro), 3-Device Studio Links, Stage Controls, Love Spam & Gifts */}
        <section
          className={`lg:col-span-4 space-y-5 ${
            mobileSection === 'stage' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Broadcast Show Flow: Starting Soon Loop -> Mulai Live + Musik -> Animasi Penutup (Outro) */}
          <div className="rounded-2xl bg-gradient-to-br from-[#23150E] via-[#1B100B] to-[#160D09] border border-[#D4A373]/28 p-5 space-y-3.5 shadow-[inset_0_1px_0_rgba(255,235,214,0.08),0_14px_38px_rgba(6,3,1,0.42)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-base text-[#FBF4EC] inline-flex items-center gap-2">
                  <Clapperboard className="w-4 h-4 text-[#E6B88A]" />
                  <span>Show Flow · Intro &amp; Penutup</span>
                </h2>
                <p className="text-xs text-[#C9AE94] mt-0.5">
                  Loop Starting Soon hingga kamu klik Mulai Live (+ musik otomatis)
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 whitespace-nowrap ${
                  state.showScene === 'live'
                    ? 'text-[#F3A192]'
                    : state.showScene === 'outro'
                      ? 'text-[#E6B88A]'
                      : 'text-[#F5D6B3]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    state.showScene === 'live'
                      ? 'bg-[#C85A42] animate-pulse'
                      : state.showScene === 'outro'
                        ? 'bg-[#D4A373]'
                        : 'bg-[#E6B88A] animate-pulse'
                  }`}
                />
                <span>
                  {state.showScene === 'live'
                    ? 'On Air'
                    : state.showScene === 'outro'
                      ? 'Outro'
                      : 'Starting Soon'}
                </span>
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                onPatchState({
                  showScene: 'live',
                  isLive: true,
                  startedAt: Date.now(),
                  ambientAudio: {
                    ...state.ambientAudio,
                    enabled: true,
                    preset: state.ambientAudio.preset || 'youtube_track',
                    youtubeUrl:
                      state.ambientAudio.youtubeUrl || DEFAULT_YOUTUBE_BGM_URL,
                  },
                })
              }
              className={`w-full min-h-[44px] py-3 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer ${
                state.showScene === 'live'
                  ? 'bg-[#6BCB77]/15 border border-[#6BCB77]/35 text-[#B4F0BC] hover:bg-[#6BCB77]/22'
                  : 'bg-gradient-to-r from-[#C85A42] to-[#B0713E] hover:brightness-110 text-[#FFF8F2] shadow-[0_8px_24px_rgba(184,74,57,0.38)]'
              }`}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {state.showScene === 'live'
                  ? 'Live Sedang Berjalan · Reset Mulai'
                  : 'Mulai Live & Putar Musik Otomatis'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetStartingSoon();
                  setActivePhaseId(CHAT_PHASES[0].id);
                  setPhaseCursors(
                    Object.fromEntries(CHAT_PHASES.map((p) => [p.id, 0])),
                  );
                  setFiredScriptIds(new Set());
                }}
                className={`min-h-[40px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  state.showScene === 'starting_soon'
                    ? 'bg-[#D4A373]/18 border-[#D4A373]/45 text-[#F5D6B3]'
                    : 'bg-[#120B08] border-[#D4A373]/14 text-[#DEC7B0] hover:bg-[#231610]'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>Starting Soon (Reset)</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onPatchState({
                    showScene: 'outro',
                    isLive: false,
                    ambientAudio: {
                      ...state.ambientAudio,
                      enabled: false,
                    },
                  })
                }
                className={`min-h-[40px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  state.showScene === 'outro'
                    ? 'bg-[#D4A373]/18 border-[#D4A373]/45 text-[#F5D6B3]'
                    : 'bg-[#120B08] border-[#D4A373]/14 text-[#DEC7B0] hover:bg-[#231610]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#E6B88A]" />
                <span>Penutup (Outro)</span>
              </button>
            </div>
          </div>

          {/* 3-Device Studio Setup Hub (1 Host · 1 Guest · 1 Remote Panel) */}
          <div className="rounded-2xl bg-[#1A100C] border border-[#D4A373]/16 p-5 space-y-3.5 shadow-[inset_0_1px_0_rgba(255,235,214,0.05)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-base text-[#FBF4EC] inline-flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-[#E6B88A]" />
                  <span>3-Device Studio Setup</span>
                </h2>
                <p className="text-xs text-[#C9AE94] mt-0.5">
                  1 Host Live · 1 Guest Star · 1 Remote Control Panel
                </p>
              </div>
              <button
                type="button"
                onClick={onRegenerateGuestRoom}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#120B08] border border-[#D4A373]/18 text-[11px] font-mono tabular-nums text-[#DEC7B0] hover:text-[#FAF2EA] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                title="Generate new shared room code for all 3 devices"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Room: {state.guestStar.roomId}</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {/* Device 1: Host Live Camera Screen */}
              <div className="p-3 rounded-xl bg-[#120B08] border border-[#D4A373]/14 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        remoteStageOnline ? 'bg-[#6BCB77] animate-pulse' : 'bg-[#6F5541]'
                      }`}
                    />
                    <span className="text-xs font-semibold text-[#FBF4EC] truncate">
                      Device 1 · Host Live Camera
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[#B99E85] shrink-0">
                    {remoteStageOnline ? 'Online' : 'Standby'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onOpenInlineStage}
                    className="min-h-[36px] flex-1 py-1.5 px-3 rounded-lg bg-gradient-to-r from-[#C85A42] to-[#B0713E] hover:brightness-110 text-[#FFF8F2] text-[11px] font-semibold transition-all cursor-pointer truncate"
                  >
                    Jadikan Device Ini Host Live
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyStageUrl}
                    className="min-h-[36px] inline-flex items-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#271912] hover:bg-[#342219] border border-[#D4A373]/18 text-[#FAF2EA] text-[11px] font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {linkCopied ? (
                      <>
                        <Check className="w-3 h-3 text-[#8CC084]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Host Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Device 2: Guest Star Link */}
              <div className="p-3 rounded-xl bg-[#120B08] border border-[#D4A373]/14 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        state.guestStar.guestJoined
                          ? 'bg-[#6BCB77] animate-pulse'
                          : 'bg-[#6F5541]'
                      }`}
                    />
                    <span className="text-xs font-semibold text-[#FBF4EC] truncate">
                      Device 2 · Guest Star Camera
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[#B99E85] shrink-0">
                    {state.guestStar.guestJoined ? 'Joined' : 'Waiting'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyGuestUrl}
                    className="min-h-[36px] flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-[#D4A373] hover:bg-[#E0B589] text-[#1A100B] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {guestLinkCopied ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Guest Link Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Guest Link</span>
                      </>
                    )}
                  </button>
                  <a
                    href={guestInvitePath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] inline-flex items-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#271912] hover:bg-[#342219] border border-[#D4A373]/18 text-[#FAF2EA] text-[11px] font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open</span>
                  </a>
                </div>
              </div>

              {/* Device 3: Dedicated Remote Control Panel */}
              <div className="p-3 rounded-xl bg-[#120B08] border border-[#D4A373]/28 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        studioMode === 'panel' || remotePanelOnline
                          ? 'bg-[#6BCB77] animate-pulse'
                          : 'bg-[#D4A373]'
                      }`}
                    />
                    <span className="text-xs font-semibold text-[#F5D6B3] truncate">
                      Device 3 · Panel Kontrol Khusus
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[#E6B88A] shrink-0">
                    {studioMode === 'panel'
                      ? 'Aktif di Sini'
                      : remotePanelOnline
                        ? 'Online'
                        : 'Remote'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyPanelUrl}
                    className="min-h-[36px] flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-[#D4A373]/16 hover:bg-[#D4A373]/25 border border-[#D4A373]/35 text-[#F5D6B3] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {panelLinkCopied ? (
                      <>
                        <Check className="w-3 h-3 text-[#8CC084]" />
                        <span>Panel Link Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Panel Link (Device 3)</span>
                      </>
                    )}
                  </button>
                  <a
                    href={panelPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] inline-flex items-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#271912] hover:bg-[#342219] border border-[#D4A373]/18 text-[#FAF2EA] text-[11px] font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open</span>
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Output Tab, Framing & HUD Scale */}
          <div className="rounded-2xl bg-[#1A100C] border border-[#D4A373]/16 p-5 space-y-4 shadow-[inset_0_1px_0_rgba(255,235,214,0.05)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-base text-[#FBF4EC]">
                  Live Output & Framing
                </h2>
                <p className="text-xs text-[#C9AE94] mt-0.5">
                  Screen aspect, viewer dynamics & HUD size
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleLive(!state.isLive)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  state.isLive
                    ? 'bg-[#C85A42]/20 text-[#F5A897] border border-[#C85A42]/40 hover:bg-[#C85A42]/30'
                    : 'bg-[#6BCB77]/15 text-[#B4F0BC] border border-[#6BCB77]/35 hover:bg-[#6BCB77]/22'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{state.isLive ? 'On Air · Pause' : 'Go Live'}</span>
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[#DEC7B0] block">
                Live Screen Format
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#120B08] border border-[#D4A373]/14">
                <button
                  type="button"
                  onClick={() => onSetAspectMode('9:16')}
                  className={`min-h-[36px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    state.aspectMode === '9:16'
                      ? 'bg-[#D4A373] text-[#1A100B]'
                      : 'text-[#C9AE94] hover:text-[#FAF2EA]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>9:16 TikTok</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetAspectMode('16:9')}
                  className={`min-h-[36px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    state.aspectMode === '16:9'
                      ? 'bg-[#D4A373] text-[#1A100B]'
                      : 'text-[#C9AE94] hover:text-[#FAF2EA]'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>16:9 Laptop Wide</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[#DEC7B0] block">
                Comments & HUD Size
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#120B08] border border-[#D4A373]/14">
                {(['normal', 'large', 'xlarge'] as HudScale[]).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => onSetHudScale(sc)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                      state.hudScale === sc
                        ? 'bg-[#2C1D16] text-[#F5D6B3] border border-[#D4A373]/30'
                        : 'text-[#B99E85] hover:text-[#FAF2EA]'
                    }`}
                  >
                    {sc === 'xlarge' ? 'Extra Large' : sc}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="stream-title-input"
                  className="text-xs font-medium text-[#DEC7B0]"
                >
                  Stream Topic Title
                </label>
                <button
                  type="button"
                  onClick={onResetTimer}
                  className="inline-flex items-center gap-1 text-[11px] text-[#C9AE94] hover:text-[#FAF2EA] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Timer</span>
                </button>
              </div>
              <input
                id="stream-title-input"
                type="text"
                value={state.streamTitle}
                onChange={(e) => onPatchState({ streamTitle: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] focus:border-[#D4A373]/55 outline-none"
              />
            </div>

            <div className="pt-1 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#C9AE94]" />
                <span className="text-xs text-[#DEC7B0]">Base Viewers</span>
                <span className="font-mono tabular-nums text-xs font-semibold text-[#FAF2EA]">
                  {state.viewerCount}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onPatchState({
                      viewerCount: Math.max(20, state.viewerCount - 30),
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-[#120B08] border border-[#D4A373]/18 text-xs font-mono hover:bg-[#271912] transition-colors cursor-pointer"
                >
                  -30
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onPatchState({ viewerCount: state.viewerCount + 30 })
                  }
                  className="px-2.5 py-1 rounded-lg bg-[#120B08] border border-[#D4A373]/18 text-xs font-mono hover:bg-[#271912] transition-colors cursor-pointer"
                >
                  +30
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onPatchState({
                      viewerDriftEnabled: !state.viewerDriftEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                    state.viewerDriftEnabled
                      ? 'bg-[#D4A373]/16 border-[#D4A373]/35 text-[#F5D6B3]'
                      : 'bg-[#120B08] border-[#D4A373]/14 text-[#B99E85]'
                  }`}
                >
                  {state.viewerDriftEnabled ? 'Wave On' : 'Fixed'}
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-[#D4A373]/12 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DEC7B0]">
                  <Music2 className="w-3.5 h-3.5 text-[#E6B88A]" />
                  On-Screen Song Tag
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onPatchState({
                      nowPlaying: {
                        ...state.nowPlaying,
                        visible: !state.nowPlaying.visible,
                      },
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    state.nowPlaying.visible
                      ? 'bg-[#D4A373] text-[#1A100B]'
                      : 'bg-[#271912] text-[#DEC7B0] hover:bg-[#342219]'
                  }`}
                >
                  {state.nowPlaying.visible ? 'Visible on Live' : 'Hidden'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COZY_PLAYLIST_PRESETS.map((preset) => (
                  <button
                    key={preset.track}
                    type="button"
                    onClick={() =>
                      onPatchState({
                        nowPlaying: {
                          visible: true,
                          track: preset.track,
                          artist: preset.artist,
                        },
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                      state.nowPlaying.track === preset.track &&
                      state.nowPlaying.visible
                        ? 'bg-[#D4A373]/16 border-[#D4A373]/40 text-[#F5D6B3]'
                        : 'bg-[#120B08] border-[#D4A373]/14 text-[#B99E85] hover:text-[#FAF2EA]'
                    }`}
                  >
                    {preset.track}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-[#D4A373]/12 flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#B99E85] truncate">
                {stageUrl}
              </span>
              <button
                type="button"
                onClick={handleCopyStageUrl}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#120B08] border border-[#D4A373]/18 hover:bg-[#271912] text-[11px] text-[#FAF2EA] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                {linkCopied ? (
                  <>
                    <Check className="w-3 h-3 text-[#8CC084]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Guest Star (2-Device Split Camera) */}
          <div className="rounded-2xl bg-[#1A100C] border border-[#D4A373]/16 p-5 space-y-3.5 shadow-[inset_0_1px_0_rgba(255,235,214,0.05)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-base text-[#FBF4EC] inline-flex items-center gap-1.5">
                  <Columns2 className="w-4 h-4 text-[#D66853]" />
                  <span>Guest Star (2-Cam Split)</span>
                </h2>
                <p className="text-xs text-[#C9AE94] mt-0.5">
                  Send link to Device 2 &amp; keep{' '}
                  <span className="text-[#FAF2EA] font-medium">Live Output</span>{' '}
                  tab open so both faces connect live
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold shrink-0 whitespace-nowrap ${
                  state.guestStar.guestJoined && state.guestStar.enabled
                    ? 'text-[#8CC084]'
                    : state.guestStar.guestJoined && !state.guestStar.enabled
                      ? 'text-[#E6B88A]'
                      : state.guestStar.enabled
                        ? 'text-[#E6B88A]'
                        : 'text-[#B99E85]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    state.guestStar.guestJoined
                      ? 'bg-[#6BCB77] animate-pulse'
                      : state.guestStar.enabled
                        ? 'bg-[#D4A373] animate-pulse'
                        : 'bg-[#6F5541]'
                  }`}
                />
                <span>
                  {state.guestStar.guestJoined && state.guestStar.enabled
                    ? 'Guest Live (2-Cam)'
                    : state.guestStar.guestJoined && !state.guestStar.enabled
                      ? 'Terhubung (Solo Standby)'
                      : state.guestStar.enabled
                        ? 'Waiting'
                        : 'Solo'}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#120B08] border border-[#D4A373]/14">
              <button
                type="button"
                onClick={() => onUpdateGuestStar({ enabled: false })}
                className={`min-h-[36px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  !state.guestStar.enabled
                    ? 'bg-[#D4A373] text-[#1A100B]'
                    : 'text-[#C9AE94] hover:text-[#FAF2EA]'
                }`}
              >
                <span>Solo Camera</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateGuestStar({ enabled: true })}
                className={`min-h-[36px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  state.guestStar.enabled
                    ? 'bg-gradient-to-r from-[#C85A42] to-[#B0713E] text-[#FFF8F2]'
                    : 'text-[#C9AE94] hover:text-[#FAF2EA]'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>2-Cam Split</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="dashboard-guest-name"
                className="text-[11px] font-medium text-[#C9AE94] block"
              >
                Guest Star Label
              </label>
              <input
                id="dashboard-guest-name"
                type="text"
                maxLength={28}
                value={state.guestStar.guestName}
                onChange={(e) =>
                  onUpdateGuestStar({ guestName: e.target.value })
                }
                placeholder="Guest Star"
                className="w-full px-3 py-2 rounded-xl bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] outline-none focus:border-[#D4A373]/55"
              />
            </div>

            <p className="text-[11px] text-[#C9AE94] bg-[#120B08] border border-[#D4A373]/12 rounded-xl px-3 py-2.5 leading-relaxed">
              Gunakan kartu <strong className="text-[#FAF2EA]">3-Device Studio Setup</strong> di atas untuk menyalin link <strong className="text-[#E6B88A]">Guest Star (Device 2)</strong> atau <strong className="text-[#E6B88A]">Panel Kontrol (Device 3)</strong> dengan kode room yang sama (<span className="font-mono text-[#FAF2EA]">{state.guestStar.roomId}</span>).
            </p>

            {(state.guestStar.enabled || state.guestStar.guestJoined) && (
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateGuestStar({
                      guestMuted: !state.guestStar.guestMuted,
                    })
                  }
                  className={`min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    state.guestStar.guestMuted
                      ? 'bg-[#5E2A22]/85 border-[#C86B58]/40 text-[#FDE8E2]'
                      : 'bg-[#120B08] border-[#D4A373]/18 text-[#FAF2EA] hover:bg-[#271912]'
                  }`}
                >
                  {state.guestStar.guestMuted ? (
                    <>
                      <MicOff className="w-3.5 h-3.5" />
                      <span>Guest Muted</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 text-[#8CC084]" />
                      <span>Guest Mic Live</span>
                    </>
                  )}
                </button>

                {state.guestStar.guestJoined && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateGuestStar({ enabled: false, guestJoined: false });
                      onRegenerateGuestRoom();
                    }}
                    className="min-h-[38px] px-3 py-2 rounded-xl bg-[#5E2A22]/75 hover:bg-[#703228] border border-[#C86B58]/35 text-xs font-semibold text-[#FDE8E2] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    End Guest
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Real-Life Love Spam & Ambient Viewer Reactions */}
          <div className="rounded-2xl bg-[#1A100C] border border-[#D4A373]/16 p-5 space-y-3.5 shadow-[inset_0_1px_0_rgba(255,235,214,0.05)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-base text-[#FBF4EC]">
                  Love Spam & Reactions
                </h2>
                <p className="text-xs text-[#C9AE94] mt-0.5">
                  Organic ambient taps + instant bursts (or double-tap stage)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAmbientHeartsOn((v) => !v)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  ambientHeartsOn
                    ? 'bg-[#C85A42]/18 border-[#C85A42]/40 text-[#F5A897]'
                    : 'bg-[#120B08] border-[#D4A373]/14 text-[#B99E85]'
                }`}
              >
                {ambientHeartsOn ? 'Ambient Hearts On' : 'Ambient Off'}
              </button>
            </div>

            <div className="flex items-center justify-between text-xs text-[#C9AE94]">
              <span>Live heart counter</span>
              <span className="font-mono tabular-nums text-[#FAF2EA] font-semibold">
                {state.likeCount.toLocaleString()} likes
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onTriggerBurst('heart', 1)}
                className="flex flex-col items-center justify-center gap-1 py-3 px-2 rounded-xl bg-[#120B08] border border-[#D4A373]/14 hover:border-[#C85A42]/55 hover:bg-[#C85A42]/10 active:scale-95 transition-all cursor-pointer"
              >
                <Heart className="w-4 h-4 text-[#D66853] fill-[#D66853]" />
                <span className="text-xs font-medium text-[#FAF2EA]">Tap +1</span>
              </button>

              <button
                type="button"
                onClick={() => onTriggerBurst('heart', 12)}
                className="flex flex-col items-center justify-center gap-1 py-3 px-2 rounded-xl bg-[#C85A42]/16 border border-[#C85A42]/38 hover:bg-[#C85A42]/24 active:scale-95 transition-all cursor-pointer"
              >
                <Zap className="w-4 h-4 text-[#F3A192]" />
                <span className="text-xs font-semibold text-[#FAF2EA]">
                  Burst +12
                </span>
              </button>

              <button
                type="button"
                onClick={() => onTriggerBurst('heart', 35)}
                className="flex flex-col items-center justify-center gap-1 py-3 px-2 rounded-xl bg-gradient-to-br from-[#C85A42] to-[#9E3F2C] hover:brightness-110 text-[#FFF8F2] shadow-sm active:scale-95 transition-all cursor-pointer"
              >
                <Heart className="w-4 h-4 fill-white" />
                <span className="text-xs font-bold">Spam +35</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onTriggerBurst('sparkle', 8)}
                className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-[#120B08] border border-[#D4A373]/14 hover:bg-[#271912] text-xs text-[#DEC7B0] active:scale-95 transition-all cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#E6B88A]" />
                <span>Sparkles</span>
              </button>
              <button
                type="button"
                onClick={() => onTriggerBurst('clap', 8)}
                className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-[#120B08] border border-[#D4A373]/14 hover:bg-[#271912] text-xs text-[#DEC7B0] active:scale-95 transition-all cursor-pointer"
              >
                <span>🙌</span>
                <span>Applause</span>
              </button>
              <button
                type="button"
                onClick={() => onTriggerBurst('fire', 8)}
                className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-[#120B08] border border-[#D4A373]/14 hover:bg-[#271912] text-xs text-[#DEC7B0] active:scale-95 transition-all cursor-pointer"
              >
                <Flame className="w-3.5 h-3.5 text-[#E6B88A]" />
                <span>Hype</span>
              </button>
            </div>
          </div>

          {/* Gifts + Face-Tracked Wearable AR Filters */}
          <div className="rounded-2xl bg-[#1A100C] border border-[#D4A373]/16 p-5 space-y-4 shadow-[inset_0_1px_0_rgba(255,235,214,0.05)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-base text-[#FBF4EC]">
                  Gifts & Face-Tracked Filters
                </h2>
                <p className="text-xs text-[#C9AE94] mt-0.5">
                  Detects host face & follows head movement automatically
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAutoRandomGifts((v) => !v)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  autoRandomGifts
                    ? 'bg-[#D4A373]/18 border-[#D4A373]/40 text-[#F5D6B3]'
                    : 'bg-[#120B08] border-[#D4A373]/14 text-[#B99E85]'
                }`}
              >
                {autoRandomGifts ? 'Auto Gifts On' : 'Auto Off'}
              </button>
            </div>

            <button
              type="button"
              onClick={triggerRandomGiftDrop}
              className="w-full min-h-[40px] py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#D4A373] to-[#C85A42] hover:brightness-110 text-[#1A100B] text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Drop Sudden Random Gift Now</span>
            </button>

            <div className="p-3 rounded-xl bg-[#120B08] border border-[#D4A373]/14 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FAF2EA]">
                  <Glasses className="w-3.5 h-3.5 text-[#E6B88A]" />
                  {state.faceFilter.activeFilter ? (
                    <span>
                      Active:{' '}
                      <strong className="text-[#F5D6B3]">
                        {state.faceFilter.activeFilter.replace('_', ' ')}
                      </strong>
                      {filterRemainingSec !== null &&
                        ` · ${filterRemainingSec}s`}
                    </span>
                  ) : (
                    <span className="text-[#B99E85]">No AR filter worn</span>
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateFilter({
                        faceTrackingEnabled:
                          !state.faceFilter.faceTrackingEnabled,
                      })
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                      state.faceFilter.faceTrackingEnabled
                        ? 'bg-[#6BCB77]/18 text-[#B4F0BC]'
                        : 'bg-[#271912] text-[#B99E85]'
                    }`}
                    title="Toggle real-time camera face detection"
                  >
                    <ScanFace className="w-3 h-3" />
                    <span>
                      {state.faceFilter.faceTrackingEnabled
                        ? 'Face AI'
                        : 'Manual'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateFilter({
                        pinned: !state.faceFilter.pinned,
                        expiresAt: !state.faceFilter.pinned
                          ? null
                          : Date.now() + 14000,
                      })
                    }
                    className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                      state.faceFilter.pinned
                        ? 'bg-[#D4A373] text-[#1A100B]'
                        : 'bg-[#271912] text-[#DEC7B0]'
                    }`}
                  >
                    {state.faceFilter.pinned ? 'Pinned' : 'Pin'}
                  </button>
                  {state.faceFilter.activeFilter && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFilter({
                          activeFilter: null,
                          activatedBy: null,
                          expiresAt: null,
                        })
                      }
                      className="px-2 py-1 rounded text-[10px] font-semibold bg-[#5E2A22]/85 text-[#FDE8E2] hover:bg-[#703228] transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[10px] text-[#C9AE94]">
                <label className="space-y-1">
                  <span>Nudge Y ({Math.round(state.faceFilter.offsetY)}%)</span>
                  <input
                    type="range"
                    min={-25}
                    max={25}
                    value={state.faceFilter.offsetY}
                    onChange={(e) =>
                      onUpdateFilter({ offsetY: Number(e.target.value) })
                    }
                    className="w-full accent-[#D4A373] cursor-pointer"
                  />
                </label>
                <label className="space-y-1">
                  <span>Nudge X ({Math.round(state.faceFilter.offsetX)}%)</span>
                  <input
                    type="range"
                    min={-25}
                    max={25}
                    value={state.faceFilter.offsetX}
                    onChange={(e) =>
                      onUpdateFilter({ offsetX: Number(e.target.value) })
                    }
                    className="w-full accent-[#D4A373] cursor-pointer"
                  />
                </label>
                <label className="space-y-1">
                  <span>Scale ({state.faceFilter.scale.toFixed(1)}x)</span>
                  <input
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.05}
                    value={state.faceFilter.scale}
                    onChange={(e) =>
                      onUpdateFilter({ scale: Number(e.target.value) })
                    }
                    className="w-full accent-[#D4A373] cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gift-sender-input"
                className="text-[11px] font-medium text-[#C9AE94]"
              >
                Gift Sender Handle
              </label>
              <input
                id="gift-sender-input"
                type="text"
                value={giftSender}
                onChange={(e) => setGiftSender(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] outline-none focus:border-[#D4A373]/55"
              />
              <div className="flex flex-wrap gap-1 pt-0.5">
                {SUGGESTED_SENDERS.slice(0, 6).map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setGiftSender(s.name)}
                    className={`px-2 py-0.5 rounded-md text-[11px] transition-colors cursor-pointer ${
                      giftSender === s.name
                        ? 'bg-[#D4A373]/18 text-[#F5D6B3] border border-[#D4A373]/38'
                        : 'bg-[#120B08] text-[#B99E85] border border-[#D4A373]/12 hover:text-[#FAF2EA]'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {GIFT_CATALOG.map((gift) => {
                const liveCombo = state.activeGifts.find(
                  (g) =>
                    g.giftId === gift.id &&
                    g.sender.toLowerCase() === giftSender.trim().toLowerCase(),
                );
                return (
                  <button
                    key={gift.id}
                    type="button"
                    onClick={() =>
                      onSendGift(
                        gift.id,
                        giftSender.trim() || 'aya_gabriella',
                        selectedSenderColor,
                      )
                    }
                    className={`relative flex flex-col items-center gap-1 p-2.5 rounded-xl bg-[#120B08] border transition-all active:scale-95 cursor-pointer ${
                      gift.filterId
                        ? 'border-[#D4A373]/28 hover:border-[#D4A373]/60'
                        : 'border-[#D4A373]/14 hover:border-[#D4A373]/35'
                    }`}
                  >
                    {gift.filterId && (
                      <span className="absolute top-1.5 left-1.5 text-[9px] font-bold uppercase text-[#E6B88A]">
                        AR
                      </span>
                    )}
                    {liveCombo && (
                      <span className="absolute top-1.5 right-1.5 font-mono tabular-nums text-[10px] font-bold text-[#E6B88A]">
                        x{liveCombo.comboCount}
                      </span>
                    )}
                    <GiftVisual giftId={gift.id} className="w-9 h-9" />
                    <span className="text-[11px] font-medium text-[#FAF2EA] truncate max-w-full">
                      {gift.name}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-[#E6B88A]/90">
                      {gift.coins}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* COLUMN 2: Lively Phased English Chat Stream Sequencer */}
        <section
          className={`lg:col-span-4 space-y-5 ${
            mobileSection === 'chat' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="rounded-2xl bg-[#1A100C] border border-[#D4A373]/16 p-5 space-y-4 shadow-[inset_0_1px_0_rgba(255,235,214,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-base text-[#FBF4EC]">
                  Lively English Chat Stream
                </h2>
                <p className="text-xs text-[#C9AE94] mt-0.5">
                  Organic audience chatter across 4 manners chapters
                </p>
              </div>
              <button
                type="button"
                onClick={onClearChat}
                className="text-[11px] text-[#B99E85] hover:text-[#F3A192] transition-colors cursor-pointer shrink-0"
              >
                Clear Chat
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {CHAT_PHASES.map((phase) => {
                const isSelected = phase.id === currentPhase.id;
                const doneCount = phase.lines.filter((l) =>
                  firedScriptIds.has(l.id),
                ).length;
                return (
                  <button
                    key={phase.id}
                    type="button"
                    onClick={() => setActivePhaseId(phase.id)}
                    className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#D4A373]/16 border-[#D4A373]/42 text-[#FBF4EC]'
                        : 'bg-[#120B08] border-[#D4A373]/12 text-[#B99E85] hover:text-[#FAF2EA]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span
                        className={
                          isSelected ? 'text-[#E6B88A] font-semibold' : ''
                        }
                      >
                        {phase.indexLabel}
                      </span>
                      <span>
                        {doneCount}/{phase.lines.length}
                      </span>
                    </div>
                    <div className="text-xs font-medium mt-0.5 truncate">
                      {phase.title}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-3 rounded-xl bg-[#120B08] border border-[#D4A373]/14 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setIsAutoPlaying((a) => !a)}
                  className={`min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    isAutoPlaying
                      ? 'bg-[#D4A373] text-[#1A100B]'
                      : 'bg-[#271912] hover:bg-[#342219] text-[#FAF2EA]'
                  }`}
                >
                  {isAutoPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Chat Flowing · Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume Crowd Chat</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={fireNextInPhase}
                  className="min-h-[38px] inline-flex items-center gap-1.5 py-2 px-3 rounded-lg bg-gradient-to-r from-[#C85A42] to-[#B0713E] hover:brightness-110 text-[#FFF8F2] text-xs font-semibold transition-all cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Next</span>
                </button>

                <button
                  type="button"
                  onClick={() => fireNextBurst(5)}
                  className="min-h-[38px] py-2 px-2.5 rounded-lg bg-[#271912] hover:bg-[#342219] text-[#FAF2EA] text-xs font-medium transition-colors cursor-pointer"
                  title="Send next 5 lines quickly"
                >
                  +5
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPhaseCursors((prev) => ({
                      ...prev,
                      [currentPhase.id]: 0,
                    }))
                  }
                  className="min-h-[38px] p-2 rounded-lg bg-[#1F130E] hover:bg-[#2E1D15] text-[#C9AE94] hover:text-[#FAF2EA] transition-colors cursor-pointer"
                  title="Reset phase cursor"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] gap-2">
                <div className="flex items-center gap-1">
                  {(['slow', 'natural', 'lively'] as ChatSpeed[]).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setChatSpeed(spd)}
                      className={`px-2 py-0.5 rounded capitalize transition-colors cursor-pointer ${
                        chatSpeed === spd
                          ? 'bg-[#2C1D16] text-[#F5D6B3] font-medium'
                          : 'text-[#9F836A] hover:text-[#DEC7B0]'
                      }`}
                    >
                      {spd}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setAutoAdvancePhases((v) => !v)}
                  className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                    autoAdvancePhases
                      ? 'bg-[#6BCB77]/16 text-[#B4F0BC]'
                      : 'bg-[#1F130E] text-[#B99E85]'
                  }`}
                >
                  {autoAdvancePhases ? 'Auto Next Topic' : 'Loop This Topic'}
                </button>
              </div>
            </div>

            <div className="max-h-[420px] overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
              {currentPhase.lines.map((line, idx) => {
                const isNext = idx === currentCursor;
                const isSent = firedScriptIds.has(line.id);
                return (
                  <button
                    key={line.id}
                    type="button"
                    onClick={() => {
                      fireScriptLine(line);
                      if (idx >= currentCursor) {
                        setPhaseCursors((prev) => ({
                          ...prev,
                          [currentPhase.id]: idx + 1,
                        }));
                      }
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer group ${
                      isNext
                        ? 'bg-[#D4A373]/14 border-[#D4A373]/48'
                        : isSent
                          ? 'bg-[#120B08]/60 border-[#D4A373]/8 opacity-60 hover:opacity-100'
                          : 'bg-[#120B08] border-[#D4A373]/14 hover:border-[#D4A373]/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className="font-semibold"
                        style={{ color: line.avatarColor }}
                      >
                        {line.username}
                      </span>
                      <span className="text-[10px] font-mono text-[#9F836A] group-hover:text-[#E6B88A]">
                        {isNext ? 'NEXT' : isSent ? 'Sent · Resend' : 'Fire'}
                      </span>
                    </div>
                    <p className="text-xs text-[#F4E6D8] mt-1 leading-snug">
                      {line.replyTo && (
                        <span className="text-[#E6B88A] mr-1">
                          @{line.replyTo}
                        </span>
                      )}
                      {line.text}
                    </p>
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={handleCustomChatSubmit}
              className="pt-3 border-t border-[#D4A373]/12 space-y-2.5"
            >
              <span className="text-xs font-medium text-[#DEC7B0] inline-flex items-center gap-1.5">
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#E6B88A]" />
                Custom Live Chat
              </span>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={customUser}
                  onChange={(e) => setCustomUser(e.target.value)}
                  placeholder="Username"
                  className="px-2.5 py-1.5 rounded-lg bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] placeholder:text-[#8E7058] outline-none focus:border-[#D4A373]/55"
                />
                <input
                  type="text"
                  value={customReplyTo}
                  onChange={(e) => setCustomReplyTo(e.target.value)}
                  placeholder="@replyTo (optional)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] placeholder:text-[#8E7058] outline-none focus:border-[#D4A373]/55"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  placeholder="Type natural English comment…"
                  className="flex-1 px-3 py-2 rounded-xl bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] placeholder:text-[#8E7058] outline-none focus:border-[#D4A373]/55"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-[#D4A373] hover:bg-[#E0B589] text-[#1A100B] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* COLUMN 3: Chill Podcast Audio & Manual-Cue Q&A Spotlight */}
        <section
          className={`lg:col-span-4 space-y-5 ${
            mobileSection === 'qa' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Chill Podcast Audio */}
          <div className="rounded-2xl bg-[#1A100C] border border-[#D4A373]/16 p-5 space-y-3.5 shadow-[inset_0_1px_0_rgba(255,235,214,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-base text-[#FBF4EC]">
                  Chill Podcast Audio
                </h2>
                <p className="text-xs text-[#C9AE94] mt-0.5">
                  {state.showScene !== 'live'
                    ? 'Otomatis mulai saat klik Mulai Live (tidak bentrok dengan Starting Soon)'
                    : studioMode === 'panel'
                      ? 'Memutar musik santai langsung di Device 1 (Host Live)'
                      : 'Lo-fi beats, acoustic Rhodes & calming rain beds'}
                </p>
              </div>
              <button
                type="button"
                disabled={state.showScene !== 'live'}
                onClick={() =>
                  onPatchState({
                    ambientAudio: {
                      ...state.ambientAudio,
                      enabled: !state.ambientAudio.enabled,
                    },
                  })
                }
                title={
                  state.showScene !== 'live'
                    ? 'Mulai Live terlebih dahulu agar musik tidak bentrok dengan Starting Soon'
                    : 'Play / Pause musik live'
                }
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors shrink-0 whitespace-nowrap ${
                  state.showScene !== 'live'
                    ? 'bg-[#120B08] text-[#8E7058] border border-[#D4A373]/14 cursor-not-allowed'
                    : state.ambientAudio.enabled
                      ? 'bg-[#D4A373] text-[#1A100B] cursor-pointer'
                      : 'bg-[#271912] hover:bg-[#342219] text-[#FAF2EA] border border-[#D4A373]/18 cursor-pointer'
                }`}
              >
                {state.showScene !== 'live' ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>Siap Saat Live</span>
                  </>
                ) : state.ambientAudio.enabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Playing</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>Play Audio</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {AMBIENT_AUDIO_PRESETS.map((preset) => {
                const selected = state.ambientAudio.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onPatchState({
                        ambientAudio: {
                          ...state.ambientAudio,
                          enabled: state.showScene === 'live',
                          preset: preset.id as AudioPresetId,
                        },
                      })
                    }
                    className={`text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#D4A373]/14 border-[#D4A373]/42 text-[#FBF4EC]'
                        : 'bg-[#120B08] border-[#D4A373]/12 text-[#DEC7B0] hover:border-[#D4A373]/28'
                    }`}
                  >
                    <div className="text-xs font-medium">{preset.label}</div>
                    <div className="text-[11px] text-[#B99E85]">
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>

            {state.ambientAudio.preset === 'youtube_track' && (
              <div className="p-3 rounded-xl bg-[#120B08] border border-[#D4A373]/25 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="youtube-bgm-url"
                    className="text-[11px] font-medium text-[#E6B88A]"
                  >
                    Link Musik YouTube
                  </label>
                  {state.ambientAudio.youtubeUrl !== DEFAULT_YOUTUBE_BGM_URL && (
                    <button
                      type="button"
                      onClick={() =>
                        onPatchState({
                          ambientAudio: {
                            ...state.ambientAudio,
                            youtubeUrl: DEFAULT_YOUTUBE_BGM_URL,
                          },
                        })
                      }
                      className="text-[10px] text-[#E6B88A] hover:underline cursor-pointer"
                    >
                      Reset Default
                    </button>
                  )}
                </div>
                <input
                  id="youtube-bgm-url"
                  type="url"
                  value={state.ambientAudio.youtubeUrl || DEFAULT_YOUTUBE_BGM_URL}
                  onChange={(e) =>
                    onPatchState({
                      ambientAudio: {
                        ...state.ambientAudio,
                        youtubeUrl: e.target.value,
                      },
                    })
                  }
                  placeholder="https://youtu.be/G5tnusLb7bc"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A100C] border border-[#D4A373]/18 text-[11px] text-[#FAF2EA] outline-none focus:border-[#D4A373]/55"
                />
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#DEC7B0] font-mono tabular-nums">
                  Volume Musik ({Math.round(state.ambientAudio.volume * 100)}%)
                </span>

                <button
                  type="button"
                  onClick={() =>
                    onPatchState({
                      ambientAudio: {
                        ...state.ambientAudio,
                        sfxEnabled: !state.ambientAudio.sfxEnabled,
                      },
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer shrink-0 ${
                    state.ambientAudio.sfxEnabled
                      ? 'bg-[#6BCB77]/16 border-[#6BCB77]/32 text-[#B4F0BC]'
                      : 'bg-[#120B08] border-[#D4A373]/14 text-[#B99E85]'
                  }`}
                >
                  {state.ambientAudio.sfxEnabled ? 'Gift Chime On' : 'Chime Off'}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPatchState({
                      ambientAudio: {
                        ...state.ambientAudio,
                        volume: Math.max(
                          0,
                          Number((state.ambientAudio.volume - 0.1).toFixed(2)),
                        ),
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#120B08] border border-[#D4A373]/18 hover:bg-[#271912] text-xs font-semibold text-[#FAF2EA] transition-colors cursor-pointer shrink-0"
                  title="Kecilin volume (-10%)"
                >
                  <Volume1 className="w-3.5 h-3.5 text-[#E6B88A]" />
                  <span>-</span>
                </button>

                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={state.ambientAudio.volume}
                  onChange={(e) =>
                    onPatchState({
                      ambientAudio: {
                        ...state.ambientAudio,
                        volume: Number(e.target.value),
                      },
                    })
                  }
                  aria-label="Volume musik"
                  className="flex-1 accent-[#D4A373] cursor-pointer"
                />

                <button
                  type="button"
                  onClick={() =>
                    onPatchState({
                      ambientAudio: {
                        ...state.ambientAudio,
                        volume: Math.min(
                          1,
                          Number((state.ambientAudio.volume + 0.1).toFixed(2)),
                        ),
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#120B08] border border-[#D4A373]/18 hover:bg-[#271912] text-xs font-semibold text-[#FAF2EA] transition-colors cursor-pointer shrink-0"
                  title="Perbesar volume (+10%)"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[#E6B88A]" />
                  <span>+</span>
                </button>
              </div>
            </div>
          </div>

          {/* Manual Q&A Spotlight Controller */}
          <div className="rounded-2xl bg-[#1A100C] border border-[#D4A373]/16 p-5 space-y-4 shadow-[inset_0_1px_0_rgba(255,235,214,0.05)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-base text-[#FBF4EC]">
                  Q&A Spotlight (Manual Cue)
                </h2>
                <p className="text-xs text-[#C9AE94] mt-0.5">
                  Questions stay hidden until you push them on air
                </p>
              </div>
              {activeQa && (
                <button
                  type="button"
                  onClick={() => onSetActiveQa(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5E2A22]/80 border border-[#C86B58]/40 text-[#FDE8E2] hover:bg-[#703228] text-xs font-semibold transition-colors cursor-pointer shrink-0"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Hide Q&A</span>
                </button>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-[#120B08] border border-[#D4A373]/14">
              {activeQa ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#E6B88A] font-medium">
                    <span className="inline-flex items-center gap-1">
                      <Pin className="w-3 h-3" />
                      Showing on Live · @{activeQa.author}
                    </span>
                    <span className="text-[#B99E85]">{activeQa.topic}</span>
                  </div>
                  <p className="text-xs text-[#FBF4EC] leading-relaxed">
                    {activeQa.question}
                  </p>
                </div>
              ) : (
                <div className="text-xs text-[#B99E85]">
                  No Q&A card currently visible on Live Output.
                </div>
              )}
            </div>

            <div className="space-y-2 max-h-[260px] overflow-y-auto custom-scrollbar pr-1">
              {state.qaQueue.map((item) => {
                const isOnLive = state.activeQaId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-xl border transition-colors space-y-2 ${
                      isOnLive
                        ? 'bg-[#D4A373]/14 border-[#D4A373]/48'
                        : 'bg-[#120B08] border-[#D4A373]/12'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#DEC7B0] font-medium">
                        @{item.author} · {item.topic}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveQa(item.id)}
                        className="text-[#8E7058] hover:text-[#F3A192] transition-colors cursor-pointer"
                        title="Remove question"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-[#FAF2EA] leading-relaxed">
                      {item.question}
                    </p>
                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          onSetActiveQa(isOnLive ? null : item.id)
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          isOnLive
                            ? 'bg-[#D4A373] text-[#1A100B]'
                            : 'bg-[#271912] hover:bg-[#342219] text-[#FAF2EA]'
                        }`}
                      >
                        {isOnLive ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>On Live · Hide</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Show on Live</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleAddQaSubmit}
              className="pt-3 border-t border-[#D4A373]/12 space-y-2.5"
            >
              <span className="text-xs font-medium text-[#DEC7B0] block">
                Queue New Q&A Question
              </span>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={qaAuthor}
                  onChange={(e) => setQaAuthor(e.target.value)}
                  placeholder="Listener @handle"
                  className="px-2.5 py-1.5 rounded-lg bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] placeholder:text-[#8E7058] outline-none focus:border-[#D4A373]/55"
                />
                <input
                  type="text"
                  value={qaTopic}
                  onChange={(e) => setQaTopic(e.target.value)}
                  placeholder="Topic (e.g. Empathy)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] placeholder:text-[#8E7058] outline-none focus:border-[#D4A373]/55"
                />
              </div>
              <textarea
                rows={2}
                value={qaQuestion}
                onChange={(e) => setQaQuestion(e.target.value)}
                placeholder="Type an audience question for the host…"
                className="w-full px-3 py-2 rounded-xl bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] placeholder:text-[#8E7058] outline-none focus:border-[#D4A373]/55 resize-none"
              />
              <button
                type="submit"
                className="w-full min-h-[38px] py-2 px-3 rounded-xl bg-[#271912] hover:bg-[#342219] border border-[#D4A373]/20 text-[#FAF2EA] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add to Q&A Queue</span>
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
};
