import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Camera,
  CameraOff,
  Check,
  Copy,
  Eye,
  Heart,
  MessageCircle,
  MicOff,
  Music2,
  Pin,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  UserPlus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  COZY_BACKDROP_URL,
  HOST_AVATAR_URL,
  INTRO_STARTING_SOON_VIDEO_URL,
  OUTRO_THANK_YOU_VIDEO_URL,
  SUGGESTED_SENDERS,
} from '../data/podcastData.ts';
import type {
  ChatMessage,
  FaceFilterState,
  GuestStarState,
  HudScale,
  LiveState,
  ReactionBurst,
  ReactionKind,
} from '../types/live.ts';
import { useCameraStream } from '../hooks/useCameraStream.ts';
import { useFaceTracker } from '../hooks/useFaceTracker.ts';
import { useStageGuestPeer } from '../hooks/useGuestStarPeer.ts';
import { enterFullscreen, isFullscreenActive } from '../utils/fullscreen.ts';
import { youtubeAudioEngine } from '../utils/youtubeAudio.ts';
import { FaceFilterOverlay } from './FaceFilterOverlay.tsx';
import { GiftVisual } from './GiftVisual.tsx';
import { ReactionOverlay, type TapHeartPop } from './ReactionOverlay.tsx';
import { VideoStreamPlayer } from './VideoStreamPlayer.tsx';

interface LiveStageViewProps {
  state: LiveState;
  recentBursts: ReactionBurst[];
  onTriggerBurst: (kind: ReactionKind, count: number) => void;
  onPushChat: (message: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  onUpdateFilter: (patch: Partial<FaceFilterState>) => void;
  onUpdateGuestStar: (patch: Partial<GuestStarState>) => void;
  onToggleAudio?: () => void;
}

const TAP_COLORS = ['#FF3B5C', '#FF6B8B', '#F59E0B', '#F472B6'];

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toString();
}

function formatDuration(startedAt: number | null, now: number): string {
  if (!startedAt) return '00:00';
  const totalSec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${mm}:${ss}`;
  return `${mm}:${ss}`;
}

const SCALE_STYLES: Record<
  HudScale,
  {
    hostAvatar: string;
    hostName: string;
    hostMeta: string;
    liveBadge: string;
    viewerBadge: string;
    titleText: string;
    chatAvatar: string;
    chatText: string;
    chatBubble: string;
    qaText: string;
    qaHeader: string;
    giftSender: string;
    giftSub: string;
    giftCombo: string;
    giftSvg: string;
    inputHeight: string;
    actionBtn: string;
  }
> = {
  normal: {
    hostAvatar: 'w-9 h-9',
    hostName: 'text-sm',
    hostMeta: 'text-[11px]',
    liveBadge: 'text-xs px-3 py-1.5',
    viewerBadge: 'text-xs px-3 py-1.5',
    titleText: 'text-xs px-3 py-1',
    chatAvatar: 'w-6 h-6 text-[11px]',
    chatText: 'text-[13px] leading-[1.35]',
    chatBubble: 'px-3 py-1.5 rounded-xl',
    qaText: 'text-sm',
    qaHeader: 'text-xs',
    giftSender: 'text-xs',
    giftSub: 'text-[11px]',
    giftCombo: 'text-xl',
    giftSvg: 'w-11 h-11',
    inputHeight: 'h-10 text-xs',
    actionBtn: 'w-10 h-10',
  },
  large: {
    hostAvatar: 'w-10 h-10 sm:w-11 sm:h-11',
    hostName: 'text-sm sm:text-base',
    hostMeta: 'text-[11px] sm:text-xs',
    liveBadge: 'text-xs sm:text-sm px-3.5 py-1.5',
    viewerBadge: 'text-xs sm:text-sm px-3.5 py-1.5',
    titleText: 'text-xs sm:text-sm px-3.5 py-1.5',
    chatAvatar: 'w-6 h-6 sm:w-7 sm:h-7 text-[11px] sm:text-xs',
    chatText: 'text-[14px] sm:text-[15px] leading-[1.38]',
    chatBubble: 'px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-2xl',
    qaText: 'text-[14px] sm:text-[15px] leading-snug',
    qaHeader: 'text-xs sm:text-[13px]',
    giftSender: 'text-sm',
    giftSub: 'text-xs',
    giftCombo: 'text-2xl',
    giftSvg: 'w-11 h-11 sm:w-12 sm:h-12',
    inputHeight: 'h-11 sm:h-12 text-xs sm:text-sm',
    actionBtn: 'w-11 h-11 sm:w-12 sm:h-12',
  },
  xlarge: {
    hostAvatar: 'w-12 h-12',
    hostName: 'text-lg',
    hostMeta: 'text-[13px]',
    liveBadge: 'text-sm px-4 py-2',
    viewerBadge: 'text-sm px-4 py-2',
    titleText: 'text-sm px-4 py-1.5',
    chatAvatar: 'w-8 h-8 text-xs',
    chatText: 'text-base sm:text-[17px] leading-[1.4]',
    chatBubble: 'px-4 py-2.5 rounded-2xl',
    qaText: 'text-base sm:text-lg leading-snug',
    qaHeader: 'text-xs sm:text-sm',
    giftSender: 'text-base',
    giftSub: 'text-xs sm:text-sm',
    giftCombo: 'text-3xl',
    giftSvg: 'w-14 h-14',
    inputHeight: 'h-12 text-sm sm:text-base',
    actionBtn: 'w-12 h-12',
  },
};

interface SceneVideoPlayerProps {
  src: string;
  active: boolean;
  muted: boolean;
  unlockSignal: number;
  className: string;
}

const SceneVideoPlayer: React.FC<SceneVideoPlayerProps> = ({
  src,
  active,
  muted,
  unlockSignal,
  className,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (!active) {
      el.muted = true;
      el.pause();
      return;
    }

    el.muted = muted;
    el.volume = 0.85;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (!el) return;
        // Fallback to muted autoplay if browser blocks unmuted video before interaction
        el.muted = true;
        el.play().catch(() => undefined);
      });
    }
  }, [active, muted, unlockSignal, src]);

  useEffect(() => {
    return () => {
      const el = videoRef.current;
      if (el) {
        el.muted = true;
        el.pause();
      }
    };
  }, []);

  return (
    <video
      ref={videoRef}
      src={src}
      autoPlay
      loop
      muted={muted}
      playsInline
      className={className}
    />
  );
};

export const LiveStageView: React.FC<LiveStageViewProps> = ({
  state,
  recentBursts,
  onTriggerBurst,
  onPushChat,
  onUpdateFilter,
  onUpdateGuestStar,
  onToggleAudio,
}) => {
  const stageRootRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const camera = useCameraStream({
    autoStart: true,
    audio: true,
    fallbackToVideoOnly: true,
  });
  const isFaceTrackingActive =
    camera.status === 'active' &&
    Boolean(state.faceFilter.activeFilter && state.faceFilter.faceTrackingEnabled);

  const faceTracker = useFaceTracker({
    videoEl: camera.videoEl,
    active: isFaceTrackingActive,
    mirrored: camera.mirrored,
  });

  const [guestMicMutedSelf, setGuestMicMutedSelf] = useState(false);
  const [guestInviteCopied, setGuestInviteCopied] = useState(false);
  const [ytAudioBlocked, setYtAudioBlocked] = useState(false);
  const [sceneVideoMuted, setSceneVideoMuted] = useState(false);
  const [sceneUnlockSignal, setSceneUnlockSignal] = useState(0);
  const autoSwitchedForGuestRef = useRef(false);
  const wasFullscreenRef = useRef(isFullscreenActive());
  const userExitedFullscreenRef = useRef(false);

  useEffect(() => {
    return youtubeAudioEngine.subscribeBlocked(setYtAudioBlocked);
  }, []);

  useEffect(() => {
    const syncFullscreenState = () => {
      const active = isFullscreenActive();
      if (wasFullscreenRef.current && !active) {
        userExitedFullscreenRef.current = true;
      }
      wasFullscreenRef.current = active;
    };

    document.addEventListener('fullscreenchange', syncFullscreenState);
    document.addEventListener('webkitfullscreenchange', syncFullscreenState);

    const tryAutoFullscreen = () => {
      if (userExitedFullscreenRef.current || isFullscreenActive()) return;
      void enterFullscreen(document.documentElement);
    };

    // Attempt immediately on mount (works when launched from user gesture or permitted contexts)
    tryAutoFullscreen();

    // If opened in a fresh tab where browser blocks initial fullscreen, enter on first interaction
    window.addEventListener('pointerdown', tryAutoFullscreen, { capture: true });
    window.addEventListener('keydown', tryAutoFullscreen, { capture: true });

    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreenState);
      document.removeEventListener('webkitfullscreenchange', syncFullscreenState);
      window.removeEventListener('pointerdown', tryAutoFullscreen, {
        capture: true,
      });
      window.removeEventListener('keydown', tryAutoFullscreen, {
        capture: true,
      });
    };
  }, []);

  useEffect(() => {
    if (
      camera.status === 'active' &&
      !userExitedFullscreenRef.current &&
      !isFullscreenActive()
    ) {
      void enterFullscreen(document.documentElement);
    }
  }, [camera.status]);

  const stageGuestPeer = useStageGuestPeer({
    roomId: state.guestStar.roomId,
    localStream: camera.status === 'active' ? camera.stream : null,
    hostName: state.hostName,
    streamTitle: state.streamTitle,
    isLive: state.isLive,
    guestMuted: state.guestStar.guestMuted,
    guestName: state.guestStar.guestName,
    onGuestConnected: () => {
      if (!autoSwitchedForGuestRef.current) {
        autoSwitchedForGuestRef.current = true;
        onUpdateGuestStar({
          enabled: true,
          guestJoined: true,
          guestCamOff: false,
        });
      } else {
        onUpdateGuestStar({
          guestJoined: true,
          guestCamOff: false,
        });
      }
    },
    onGuestDisconnected: () => {
      autoSwitchedForGuestRef.current = false;
      setGuestMicMutedSelf(false);
      onUpdateGuestStar({
        guestJoined: false,
        guestCamOff: false,
      });
    },
    onGuestMeta: (meta) => {
      setGuestMicMutedSelf(meta.micMuted);
      onUpdateGuestStar({
        guestName: meta.name || 'Guest Star',
        guestCamOff: meta.camOff,
        guestMirrored: meta.mirrored,
      });
    },
  });

  const [controlsVisible, setControlsVisible] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [displayViewers, setDisplayViewers] = useState(state.viewerCount);
  const [quickComment, setQuickComment] = useState('');
  const [imgAvatarFailed, setImgAvatarFailed] = useState(false);
  const [imgBackdropFailed, setImgBackdropFailed] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [tapPops, setTapPops] = useState<TapHeartPop[]>([]);

  const hideTimerRef = useRef<number | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const sz = SCALE_STYLES[state.hudScale ?? 'large'];

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setDisplayViewers(state.viewerCount);
  }, [state.viewerCount]);

  // Noticeable organic TikTok-like viewer fluctuations (+ / -)
  useEffect(() => {
    if (!state.viewerDriftEnabled || !state.isLive) return;
    let timeoutId: number;

    const scheduleNext = () => {
      const delay = 1400 + Math.random() * 1600;
      timeoutId = window.setTimeout(() => {
        setDisplayViewers((prev) => {
          const swing = Math.floor(Math.random() * 15) - 6;
          const minFloor = Math.max(12, Math.round(state.viewerCount * 0.78));
          const maxCeil = Math.round(state.viewerCount * 1.28) + 18;
          return Math.min(maxCeil, Math.max(minFloor, prev + swing));
        });
        scheduleNext();
      }, delay);
    };

    scheduleNext();
    return () => window.clearTimeout(timeoutId);
  }, [state.isLive, state.viewerCount, state.viewerDriftEnabled]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [state.chatMessages]);

  const bumpControls = () => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3200);
  };

  useEffect(() => {
    bumpControls();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const activeQa = useMemo(
    () => state.qaQueue.find((q) => q.id === state.activeQaId) ?? null,
    [state.activeQaId, state.qaQueue],
  );

  const handleQuickSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickComment.trim();
    if (!trimmed) return;
    onPushChat({
      username: 'podcastHorizon',
      badge: 'host',
      text: trimmed,
      avatarColor: '#F59E0B',
    });
    setQuickComment('');
  };

  const guestInviteUrl = useMemo(() => {
    if (typeof window === 'undefined') {
      return `${import.meta.env.BASE_URL}?mode=guest&room=${state.guestStar.roomId}`;
    }
    return `${window.location.origin}${import.meta.env.BASE_URL}?mode=guest&room=${state.guestStar.roomId}`;
  }, [state.guestStar.roomId]);

  const handleCopyGuestInvite = async () => {
    try {
      await navigator.clipboard.writeText(guestInviteUrl);
      setGuestInviteCopied(true);
      window.setTimeout(() => setGuestInviteCopied(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleStageShare = async () => {
    onTriggerBurst('sparkle', 5);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  // Real-life TikTok double-tap anywhere on live video to pop floating hearts & unlock audio
  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (state.showScene === 'live' && state.ambientAudio.enabled) {
      youtubeAudioEngine.unlock();
    } else {
      setSceneUnlockSignal((n) => n + 1);
    }
    const target = e.target as HTMLElement;
    if (target.closest('button, input, form, select, a')) return;

    if (state.showScene !== 'live') return;

    const now = Date.now();
    const isDoubleTap = now - lastTapTimeRef.current < 340;
    lastTapTimeRef.current = now;

    if (isDoubleTap && frameRef.current) {
      const rect = frameRef.current.getBoundingClientRect();
      const popId = `tap-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const nextPop: TapHeartPop = {
        id: popId,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        color: TAP_COLORS[Math.floor(Math.random() * TAP_COLORS.length)],
        rotate: (Math.random() - 0.5) * 28,
      };
      setTapPops((prev) => [...prev.slice(-10), nextPop]);
      window.setTimeout(() => {
        setTapPops((prev) => prev.filter((p) => p.id !== popId));
      }, 780);
      onTriggerBurst('heart', 2);
    }
  };

  const isPortrait = state.aspectMode === '9:16';
  const showScene = state.showScene ?? 'live';
  const hasGuestMedia = Boolean(
    stageGuestPeer.guestStream ||
      stageGuestPeer.guestFallbackFrame ||
      state.guestStar.guestJoined,
  );
  const keepGuestMounted = state.guestStar.enabled || hasGuestMedia;

  const frameClass = isPortrait
    ? 'relative h-[min(94vh,900px)] aspect-[9/16] max-w-[96vw] rounded-[32px] overflow-hidden bg-[#18100C] ring-1 ring-[#D4A373]/35 shadow-[0_32px_100px_rgba(6,3,1,0.95),0_0_0_1px_rgba(255,235,214,0.06)]'
    : 'relative w-full h-full overflow-hidden bg-[#18100C]';

  // Responsive laptop 16:9 chat sizing vs mobile 9:16 sizing
  const chatMaxHeightClass = isPortrait
    ? 'max-h-[clamp(210px,36vh,340px)]'
    : 'max-h-[clamp(160px,31vh,290px)]';

  const bottomLeftContainerClass = isPortrait
    ? 'absolute inset-x-0 bottom-0 z-20 px-4 pb-4 flex flex-col justify-end'
    : 'absolute left-4 sm:left-6 bottom-4 sm:bottom-5 z-20 w-[min(86vw,460px)] lg:w-[clamp(340px,36vw,490px)] flex flex-col justify-end';

  return (
    <div
      ref={stageRootRef}
      onMouseMove={bumpControls}
      onTouchStart={() => {
        bumpControls();
        if (state.showScene === 'live' && state.ambientAudio.enabled) {
          youtubeAudioEngine.unlock();
        } else {
          setSceneUnlockSignal((n) => n + 1);
        }
      }}
      className="relative w-screen h-screen bg-gradient-to-br from-[#140C08] via-[#1B110C] to-[#0E0805] flex items-center justify-center overflow-hidden select-none"
    >
      {isPortrait && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[680px] h-[680px] rounded-full bg-[#D4A373]/12 blur-[155px]" />
          <div className="absolute top-1/3 left-1/2 -translate-x-1/3 w-[440px] h-[440px] rounded-full bg-[#8A4E2E]/18 blur-[130px]" />
        </div>
      )}

      {/* Refined Cozy Espresso Host Dock (Cam On/Off & Audio On/Off only) */}
      <div
        className={`fixed top-4 right-4 z-50 flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#20140E]/90 backdrop-blur-xl border border-[#D4A373]/30 shadow-[inset_0_1px_0_rgba(255,235,214,0.08),0_14px_36px_rgba(6,3,1,0.65)] transition-opacity duration-300 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={camera.toggleCamera}
          className={`min-h-[40px] flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            camera.status === 'active'
              ? 'bg-[#362319] text-[#FBF2E8] border border-[#D4A373]/25 hover:bg-[#432B1F]'
              : 'bg-[#5E2A22]/80 text-[#FDE8E2] border border-[#C86B58]/40 hover:bg-[#6E3228]'
          }`}
          title={camera.status === 'active' ? 'Matikan Kamera' : 'Nyalakan Kamera'}
        >
          {camera.status === 'active' ? (
            <>
              <Camera className="w-4 h-4 text-[#E6B88A]" />
              <span>Cam On</span>
            </>
          ) : (
            <>
              <CameraOff className="w-4 h-4 text-[#F3A192]" />
              <span>Cam Off</span>
            </>
          )}
        </button>

        {(showScene !== 'live' || onToggleAudio) && (() => {
          const isSceneAudioActive =
            showScene === 'live' ? state.ambientAudio.enabled : !sceneVideoMuted;
          return (
            <button
              type="button"
              onClick={() => {
                if (showScene === 'live') {
                  onToggleAudio?.();
                } else {
                  setSceneVideoMuted((m) => !m);
                  setSceneUnlockSignal((n) => n + 1);
                }
              }}
              className={`min-h-[40px] flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                isSceneAudioActive
                  ? 'bg-gradient-to-r from-[#8E5A35] to-[#6B4024] text-[#FFF5EA] border border-[#E6B88A]/45 shadow-[0_4px_14px_rgba(142,90,53,0.4)] hover:brightness-110'
                  : 'bg-[#2C1D16] text-[#D7BFA9] border border-[#D4A373]/18 hover:bg-[#38251C]'
              }`}
              title="Audio On / Off"
            >
              {isSceneAudioActive ? (
                <>
                  <Volume2 className="w-4 h-4 text-[#F8D8B0]" />
                  <span>Audio On</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4 text-[#B99D84]" />
                  <span>Audio Off</span>
                </>
              )}
            </button>
          );
        })()}
      </div>

      {/* Main Broadcast Stage Canvas (9:16 TikTok or 16:9 Laptop Widescreen) */}
      <div ref={frameRef} onClick={handleStageTap} className={frameClass}>
        {/* Layer 1: Persistent Camera Container (Host stays mounted & Guest Star stays connected even in Solo Cam!) */}
        <div className="absolute inset-0 flex bg-[#18100C]">
          {/* Left / Full Host Camera Pane */}
          <div
            className={`relative h-full overflow-hidden bg-[#18100C] transition-all duration-300 ${
              state.guestStar.enabled
                ? 'w-1/2 border-r-[2px] border-[#2E1E16]'
                : 'w-full'
            }`}
          >
            {camera.status === 'active' ? (
              <video
                ref={camera.attachVideoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={(e) => {
                  e.currentTarget.play().catch(() => undefined);
                }}
                className={`w-full h-full object-cover ${
                  camera.mirrored ? '-scale-x-100' : ''
                }`}
              />
            ) : (
              <div className="relative w-full h-full">
                {!imgBackdropFailed ? (
                  <img
                    src={COZY_BACKDROP_URL}
                    alt="podcastHorizon cozy studio backdrop"
                    referrerPolicy="no-referrer"
                    onError={() => setImgBackdropFailed(true)}
                    className="w-full h-full object-cover opacity-80"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#1B1512] via-[#101219] to-[#090A0F]" />
                )}
                <div className="absolute inset-0 bg-black/35 backdrop-blur-[1px] flex flex-col items-center justify-center p-6 text-center">
                  {camera.status === 'requesting' && (
                    <div className="px-4 py-3 rounded-2xl bg-[#1C110C]/85 backdrop-blur-md border border-[#D4A373]/25 text-sm text-[#F6ECE2] max-w-xs shadow-[inset_0_1px_0_rgba(255,235,214,0.08)]">
                      Waiting for camera permission…
                    </div>
                  )}
                  {camera.status === 'error' && (
                    <div className="px-5 py-4 rounded-2xl bg-[#1C110C]/90 backdrop-blur-md border border-[#D4A373]/25 max-w-xs space-y-3 shadow-[inset_0_1px_0_rgba(255,235,214,0.08),0_12px_28px_rgba(0,0,0,0.5)]">
                      <p className="text-xs text-[#E8D5C4] leading-relaxed">
                        {camera.errorMessage}
                      </p>
                      <button
                        type="button"
                        onClick={() => camera.startCamera()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#C85A42] to-[#B0713E] hover:brightness-110 text-[#FFF8F2] text-xs font-semibold transition-all shadow-[0_6px_16px_rgba(200,90,66,0.3)] cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Enable Camera</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Face-Tracked Wearable AR Gift Filters inside Host Pane */}
            <FaceFilterOverlay
              faceFilter={state.faceFilter}
              facePose={faceTracker.pose}
              isPortrait={isPortrait}
              onDragAdjust={(offsetX, offsetY) =>
                onUpdateFilter({ offsetX, offsetY })
              }
            />
          </div>

          {/* Right Guest Star Pane: stays mounted while joined so switching Solo Cam <-> 2-Cam is instant & never drops Guest */}
          {keepGuestMounted && (
            <div
              aria-hidden={!state.guestStar.enabled}
              className={
                state.guestStar.enabled
                  ? 'relative h-full w-1/2 opacity-100 overflow-hidden bg-[#18100C] transition-all duration-300'
                  : 'absolute right-0 top-0 h-full w-0 opacity-0 pointer-events-none overflow-hidden'
              }
            >
              {(stageGuestPeer.guestStream ||
                stageGuestPeer.guestFallbackFrame) &&
              !state.guestStar.guestCamOff ? (
                <VideoStreamPlayer
                  stream={stageGuestPeer.guestStream}
                  fallbackFrame={stageGuestPeer.guestFallbackFrame}
                  onDecodedVideoChange={stageGuestPeer.setGuestHasDecodedVideo}
                  connectingLabel="Menghubungkan video kamera Guest Star…"
                  muted={state.guestStar.guestMuted}
                  mirrored={state.guestStar.guestMirrored}
                  unmuteLabel="Tap to Unmute Guest"
                  unmuteButtonClassName="top-16 right-3"
                />
              ) : (stageGuestPeer.guestStream ||
                  stageGuestPeer.guestFallbackFrame) &&
                state.guestStar.guestCamOff ? (
                <div className="w-full h-full bg-gradient-to-br from-[#261812] via-[#1B110C] to-[#120B08] flex flex-col items-center justify-center p-4 text-center gap-2.5">
                  <div className="w-16 h-16 rounded-full bg-[#D4A373]/18 border border-[#D4A373]/40 flex items-center justify-center text-lg font-display font-bold text-[#F6DEC0]">
                    {(state.guestStar.guestName || 'GS')
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                  <div className="text-xs font-semibold text-[#FBF4EC]">
                    {state.guestStar.guestName || 'Guest Star'}
                  </div>
                  <div className="inline-flex items-center gap-1 text-[11px] text-[#CDB299]">
                    <CameraOff className="w-3.5 h-3.5" />
                    <span>Camera Paused</span>
                  </div>
                </div>
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#261812] via-[#1A100C] to-[#120B08] flex flex-col items-center justify-center p-4 text-center gap-3">
                  <div className="w-14 h-14 rounded-full bg-[#2E1E16] border border-[#D4A373]/35 flex items-center justify-center relative">
                    <UserPlus className="w-6 h-6 text-[#E6B88A]" />
                    <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#D4A373] animate-ping" />
                  </div>
                  <div className="space-y-1 max-w-[180px]">
                    <div className="text-xs font-display font-bold text-[#FBF4EC]">
                      {state.guestStar.guestName || 'Guest Star'}
                    </div>
                    <p className="text-[11px] text-[#CDB299] leading-snug">
                      Waiting for Device 2 to join via Guest Star link…
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyGuestInvite}
                    className="relative z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#2E1E16] hover:bg-[#3B261C] border border-[#D4A373]/30 text-[11px] font-medium text-[#F2CDA3] transition-colors cursor-pointer"
                  >
                    {guestInviteCopied ? (
                      <>
                        <Check className="w-3 h-3 text-[#8CC084]" />
                        <span>Guest Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Guest Link</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* TikTok-Style Guest Star Name Badge (Bottom-Right of Guest Pane, above action buttons) */}
              {state.guestStar.enabled && (
                <div
                  className={`absolute right-3 sm:right-4 z-20 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#211510]/82 backdrop-blur-md border border-[#D4A373]/28 text-xs font-semibold text-[#FAF2EA] shadow-lg max-w-[85%] ${
                    isPortrait ? 'bottom-[74px]' : 'bottom-[76px]'
                  }`}
                >
                  {state.guestStar.guestMuted || guestMicMutedSelf ? (
                    <MicOff className="w-3 h-3 text-[#E57D68] shrink-0" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-[#8CC084] shrink-0" />
                  )}
                  <span className="truncate">
                    {state.guestStar.guestName || 'Guest Star'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Center Top Equalizer Bars Badge on Vertical Divider */}
          {state.guestStar.enabled && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-20 px-2.5 py-1.5 rounded-lg bg-[#221610]/80 backdrop-blur-md border border-[#D4A373]/28 flex items-end gap-[3px] ${
                isPortrait ? 'top-[76px]' : 'top-4'
              }`}
            >
              <span className="w-[2px] h-2.5 bg-[#F4DFC8]/85 rounded-full animate-pulse" />
              <span className="w-[2px] h-4 bg-[#FBF4EC] rounded-full animate-pulse" />
              <span className="w-[2px] h-2 bg-[#D4A373] rounded-full animate-pulse" />
              <span className="w-[2px] h-3.5 bg-[#F4DFC8]/90 rounded-full animate-pulse" />
            </div>
          )}
        </div>

        {/* Measured Warm Espresso Top & Bottom Scrims */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-[#120A07]/85 via-[#120A07]/35 to-transparent z-10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-[#120A07]/90 via-[#120A07]/42 to-transparent z-10"
        />

        {/* Layer 2: Top Broadcast HUD (Warm Cocoa & Caramel Theme) */}
        <div className="relative z-20 px-4 sm:px-5 pt-4 flex items-start justify-between gap-3">
          <div className="flex flex-col gap-2 min-w-0">
            <div className="inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full bg-[#241711]/84 backdrop-blur-xl border border-[#D4A373]/30 shadow-[inset_0_1px_0_rgba(255,235,214,0.08),0_10px_28px_rgba(10,5,3,0.48)] max-w-full">
              <div
                className={`relative ${sz.hostAvatar} rounded-full overflow-hidden shrink-0 ring-2 ring-[#D4A373]`}
              >
                {!imgAvatarFailed ? (
                  <img
                    src={HOST_AVATAR_URL}
                    alt="podcastHorizon host avatar"
                    referrerPolicy="no-referrer"
                    onError={() => setImgAvatarFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-[#6B4228] flex items-center justify-center text-xs font-bold text-[#FAF2EA]">
                    pH
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-display font-bold ${sz.hostName} text-[#FBF4EC] truncate`}
                  >
                    {state.hostName}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#E6B88A]">
                    Host
                  </span>
                </div>
                <div
                  className={`flex items-center gap-1.5 ${sz.hostMeta} text-[#DEC7B0] font-mono tabular-nums`}
                >
                  <span>{formatCompact(state.likeCount)} likes</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDuration(state.startedAt, nowMs)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-start gap-1.5 pl-1">
              <div
                className={`rounded-xl bg-[#241711]/80 backdrop-blur-md border border-[#D4A373]/24 shadow-[inset_0_1px_0_rgba(255,235,214,0.06)] font-medium text-[#F5E6D6] max-w-[320px] truncate ${sz.titleText}`}
              >
                {state.streamTitle}
              </div>

              <AnimatePresence>
                {state.nowPlaying.visible && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#4E301F]/80 backdrop-blur-md border border-[#D4A373]/35 text-xs text-[#F7E6D4] max-w-[320px]"
                  >
                    <Music2 className="w-3.5 h-3.5 text-[#E6B88A] shrink-0" />
                    <span className="truncate">
                      {state.nowPlaying.track} · {state.nowPlaying.artist}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Right: Top Viewers Avatars + Fluctuating Viewer Count + LIVE Badge */}
          <div className="flex items-center gap-2 shrink-0 pt-0.5">
            <div className="hidden sm:flex items-center -space-x-2 pr-0.5">
              {SUGGESTED_SENDERS.slice(0, 3).map((viewer) => (
                <div
                  key={viewer.name}
                  className="w-7 h-7 rounded-full border-2 border-[#231610] flex items-center justify-center text-[10px] font-bold text-white shadow"
                  style={{ backgroundColor: viewer.color }}
                  title={viewer.name}
                >
                  {viewer.name.slice(0, 1).toUpperCase()}
                </div>
              ))}
            </div>

            <div
              className={`inline-flex items-center gap-1.5 rounded-full bg-[#241711]/84 backdrop-blur-xl border border-[#D4A373]/28 shadow-[inset_0_1px_0_rgba(255,235,214,0.06)] font-mono tabular-nums text-[#FBF4EC] ${sz.viewerBadge}`}
            >
              <Eye className="w-4 h-4 text-[#DFC4AA]" />
              <motion.span
                key={displayViewers}
                initial={{ opacity: 0.75, y: -2 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
              >
                {displayViewers}
              </motion.span>
            </div>

            <div
              className={`inline-flex items-center gap-1.5 rounded-full font-bold tracking-wide uppercase ${sz.liveBadge} ${
                state.isLive
                  ? 'bg-[#B84A39] text-[#FFF7F2] border border-[#E28876]/35 shadow-[0_0_22px_rgba(184,74,57,0.45)]'
                  : 'bg-[#2B1D16]/90 text-[#DEC7B0] border border-[#D4A373]/22'
              }`}
            >
              {state.isLive && (
                <span className="w-2 h-2 rounded-full bg-[#FFF7F2] animate-pulse" />
              )}
              <span>{state.isLive ? 'LIVE' : 'STANDBY'}</span>
            </div>
          </div>
        </div>

        {/* Layer 3: Animated Gift Combo Banners */}
        <div
          className={`relative z-30 px-4 sm:px-5 mt-4 flex flex-col gap-2.5 pointer-events-none ${
            isPortrait ? 'max-w-[90%]' : 'max-w-[440px]'
          }`}
        >
          <AnimatePresence mode="popLayout">
            {state.activeGifts.map((gift) => (
              <motion.div
                key={gift.id}
                layout
                initial={{ opacity: 0, x: -48, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -32, scale: 0.92 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className="inline-flex items-center gap-3 pl-2 pr-4 py-2 rounded-full backdrop-blur-md border border-[#D4A373]/28 shadow-2xl w-fit"
                style={{
                  background: `linear-gradient(90deg, ${gift.accentHex}42 0%, rgba(34,22,16,0.9) 72%)`,
                }}
              >
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                  style={{ backgroundColor: gift.senderColor }}
                >
                  {gift.sender.slice(0, 2).toUpperCase()}
                </div>

                <div className="min-w-0">
                  <div
                    className={`${sz.giftSender} font-semibold text-[#FBF4EC] truncate max-w-[160px]`}
                  >
                    {gift.sender}
                  </div>
                  <div className={`${sz.giftSub} text-[#E8CDB0] truncate`}>
                    sent {gift.giftName}
                  </div>
                </div>

                <motion.div
                  key={`vis-${gift.comboCount}`}
                  initial={{ scale: 1.3, rotate: -6 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                  className="shrink-0"
                >
                  <GiftVisual giftId={gift.giftId} className={sz.giftSvg} />
                </motion.div>

                <motion.div
                  key={`combo-${gift.comboCount}`}
                  initial={{ scale: 1.55, y: -2 }}
                  animate={{ scale: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 18 }}
                  className={`font-display font-extrabold italic ${sz.giftCombo} text-[#F3C892] drop-shadow-[0_2px_8px_rgba(212,163,115,0.5)] font-mono tabular-nums pl-0.5`}
                >
                  x{gift.comboCount}
                </motion.div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {/* Layer 4: Responsive Bottom Chat + Q&A Overlay */}
        <div className={bottomLeftContainerClass}>
          {/* Manual-Cue Q&A Spotlight Card (Warm Mocha Card) */}
          <AnimatePresence>
            {activeQa && (
              <motion.div
                key={activeQa.id}
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className={`mb-3 rounded-2xl bg-[#221610]/92 backdrop-blur-xl border border-[#D4A373]/45 shadow-[0_16px_42px_rgba(10,5,2,0.72)] overflow-hidden ${
                  isPortrait ? 'mr-14' : ''
                }`}
              >
                <div
                  className={`px-3.5 py-2 bg-gradient-to-r from-[#7D4E2D]/40 to-[#4B2C1B]/35 border-b border-[#D4A373]/22 flex items-center justify-between gap-2 ${sz.qaHeader}`}
                >
                  <div className="flex items-center gap-1.5 font-semibold text-[#F0C99B]">
                    <Pin className="w-3.5 h-3.5" />
                    <span>Q&amp;A Spotlight · @{activeQa.author}</span>
                  </div>
                  <span className="text-[#DFC7AE]">{activeQa.topic}</span>
                </div>
                <div className={`px-3.5 py-2.5 font-medium text-[#FDF6EE] ${sz.qaText}`}>
                  {activeQa.question}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Scrolling English Chat Stream */}
          <div
            ref={chatScrollRef}
            className={`chat-mask ${chatMaxHeightClass} overflow-y-auto no-scrollbar space-y-2 mb-3 ${
              isPortrait ? 'pr-14' : 'pr-2'
            }`}
          >
            {state.chatMessages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className={`flex items-start gap-2.5 bg-[#1F140F]/72 backdrop-blur-md border border-[#D4A373]/14 ${sz.chatBubble} w-fit max-w-full`}
              >
                <span
                  className={`mt-0.5 ${sz.chatAvatar} rounded-full shrink-0 flex items-center justify-center font-bold text-white`}
                  style={{ backgroundColor: msg.avatarColor }}
                >
                  {msg.username.slice(0, 1).toUpperCase()}
                </span>

                <p className={`${sz.chatText} text-[#F9EFE5] break-words`}>
                  {msg.badge === 'host' && (
                    <span className="mr-1.5 text-[11px] font-bold text-[#E6B88A] uppercase tracking-wide">
                      Host
                    </span>
                  )}
                  {msg.badge === 'mod' && (
                    <span className="mr-1.5 text-[11px] font-bold text-[#A5D6A7] uppercase tracking-wide">
                      Mod
                    </span>
                  )}
                  {msg.badge === 'top_fan' && (
                    <span className="mr-1.5 text-[11px] font-bold text-[#F3C892] uppercase tracking-wide">
                      Top Fan
                    </span>
                  )}
                  {msg.badge === 'gifter' && (
                    <span className="mr-1.5 text-[11px] font-bold text-[#F2B5D4] uppercase tracking-wide">
                      Gifter
                    </span>
                  )}
                  <span
                    className="font-semibold mr-1.5"
                    style={{ color: msg.avatarColor }}
                  >
                    {msg.username}
                  </span>
                  {msg.replyTo && (
                    <span className="text-[#E6B88A] font-medium mr-1.5">
                      @{msg.replyTo}
                    </span>
                  )}
                  <span className="text-[#FBF4EC]/95">{msg.text}</span>
                </p>
              </motion.div>
            ))}
          </div>

          {/* Bottom Comment Input (Unified in 9:16; Left-anchored in 16:9 laptop view) */}
          <div className="flex items-center gap-2.5">
            <form
              onSubmit={handleQuickSend}
              className={`flex-1 flex items-center gap-2.5 px-4 rounded-full bg-[#241711]/82 backdrop-blur-md border border-[#D4A373]/28 ${sz.inputHeight}`}
            >
              <MessageCircle className="w-4 h-4 text-[#C9AE94] shrink-0" />
              <input
                type="text"
                value={quickComment}
                onChange={(e) => setQuickComment(e.target.value)}
                placeholder="Host reply in chat…"
                className="w-full bg-transparent text-[#FBF4EC] placeholder:text-[#B99E85] outline-none"
              />
              {quickComment.trim() && (
                <button
                  type="submit"
                  className="text-[#E6B88A] hover:text-[#F5D6B3] transition-colors cursor-pointer"
                  aria-label="Send comment"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>

            {isPortrait && (
              <>
                <button
                  type="button"
                  onClick={() => onTriggerBurst('sparkle', 6)}
                  className={`${sz.actionBtn} rounded-full bg-[#241711]/82 backdrop-blur-md border border-[#D4A373]/28 flex items-center justify-center text-[#E6B88A] hover:bg-[#342219] active:scale-95 transition-all cursor-pointer shrink-0`}
                  title="Send Sparkles"
                >
                  <Sparkles className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={handleStageShare}
                  className={`${sz.actionBtn} rounded-full bg-[#241711]/82 backdrop-blur-md border border-[#D4A373]/28 flex items-center justify-center text-[#F5E6D6] hover:bg-[#342219] active:scale-95 transition-all cursor-pointer shrink-0`}
                  title={shareCopied ? 'Link copied!' : 'Copy stage link'}
                >
                  {shareCopied ? (
                    <Check className="w-5 h-5 text-[#8CC084]" />
                  ) : (
                    <Share2 className="w-5 h-5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onTriggerBurst('heart', 1)}
                  className={`${sz.actionBtn} rounded-full bg-gradient-to-br from-[#C85A42] to-[#9E3F2C] hover:brightness-110 flex items-center justify-center text-[#FFF6F0] shadow-[0_4px_18px_rgba(184,74,57,0.45)] active:scale-90 transition-all cursor-pointer shrink-0`}
                  title="Tap Love"
                >
                  <Heart className="w-5 h-5 fill-current" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* 16:9 Laptop Bottom-Right Reaction Buttons (Right beneath rising hearts stream) */}
        {!isPortrait && (
          <div className="absolute right-5 bottom-5 z-20 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onTriggerBurst('sparkle', 6)}
              className={`${sz.actionBtn} rounded-full bg-[#241711]/82 backdrop-blur-md border border-[#D4A373]/28 flex items-center justify-center text-[#E6B88A] hover:bg-[#342219] active:scale-95 transition-all cursor-pointer shrink-0`}
              title="Send Sparkles"
            >
              <Sparkles className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleStageShare}
              className={`${sz.actionBtn} rounded-full bg-[#241711]/82 backdrop-blur-md border border-[#D4A373]/28 flex items-center justify-center text-[#F5E6D6] hover:bg-[#342219] active:scale-95 transition-all cursor-pointer shrink-0`}
              title={shareCopied ? 'Link copied!' : 'Copy stage link'}
            >
              {shareCopied ? (
                <Check className="w-5 h-5 text-[#8CC084]" />
              ) : (
                <Share2 className="w-5 h-5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onTriggerBurst('heart', 1)}
              className={`${sz.actionBtn} rounded-full bg-gradient-to-br from-[#C85A42] to-[#9E3F2C] hover:brightness-110 flex items-center justify-center text-[#FFF6F0] shadow-[0_4px_18px_rgba(184,74,57,0.45)] active:scale-90 transition-all cursor-pointer shrink-0`}
              title="Tap Love"
            >
              <Heart className="w-5 h-5 fill-current" />
            </button>
          </div>
        )}

        {/* Layer 5: Floating Love & Reaction Particles + Screen Double-Tap Pops */}
        <ReactionOverlay bursts={recentBursts} tapPops={tapPops} />

        {/* Tap-to-unmute BGM helper when browser autoplay policy blocks remote audio start during Live */}
        {ytAudioBlocked &&
          showScene === 'live' &&
          state.ambientAudio.enabled && (
            <button
              type="button"
              onClick={() => youtubeAudioEngine.unlock()}
              className="absolute top-20 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#D4A373] hover:bg-[#E0B589] text-[#1A100B] text-xs font-bold shadow-[0_12px_32px_rgba(10,5,2,0.55)] cursor-pointer"
            >
              <Volume2 className="w-4 h-4" />
              <span>Tap untuk Aktifkan Musik</span>
            </button>
          )}

        {/* Layer 6: Clean Broadcast Intro (Starting Soon Loop) & Animated Outro Transition (Thanks for Listening) */}
        <AnimatePresence mode="wait">
          {showScene === 'starting_soon' && (
            <motion.div
              key="scene-starting-soon"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 1.05, filter: 'blur(8px)' }}
              transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 z-40 bg-[#1B110C] overflow-hidden flex items-center justify-center"
            >
              {isPortrait && (
                <video
                  src={INTRO_STARTING_SOON_VIDEO_URL}
                  autoPlay
                  loop
                  muted
                  playsInline
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-65"
                />
              )}
              <SceneVideoPlayer
                src={INTRO_STARTING_SOON_VIDEO_URL}
                active={showScene === 'starting_soon'}
                muted={sceneVideoMuted}
                unlockSignal={sceneUnlockSignal}
                className={
                  isPortrait
                    ? 'relative z-10 w-full h-full object-contain drop-shadow-[0_24px_60px_rgba(10,5,2,0.85)]'
                    : 'relative z-10 w-full h-full object-cover'
                }
              />
            </motion.div>
          )}

          {showScene === 'outro' && (
            <motion.div
              key="scene-outro"
              initial={{ opacity: 0, scale: 1.09, filter: 'blur(10px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 z-40 bg-[#1B110C] overflow-hidden flex items-center justify-center"
            >
              {/* Cinematic Warm Caramel Shimmer Curtain Wipe on Transition into Outro */}
              <motion.div
                aria-hidden="true"
                initial={{ x: '-110%', opacity: 0.85 }}
                animate={{ x: '130%', opacity: 0 }}
                transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none absolute inset-y-0 w-2/3 z-30 bg-gradient-to-r from-transparent via-[#E6B88A]/35 to-transparent skew-x-[-14deg]"
              />

              {isPortrait && (
                <video
                  src={OUTRO_THANK_YOU_VIDEO_URL}
                  autoPlay
                  loop
                  muted
                  playsInline
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-65"
                />
              )}
              <SceneVideoPlayer
                src={OUTRO_THANK_YOU_VIDEO_URL}
                active={showScene === 'outro'}
                muted={sceneVideoMuted}
                unlockSignal={sceneUnlockSignal}
                className={
                  isPortrait
                    ? 'relative z-10 w-full h-full object-contain drop-shadow-[0_24px_60px_rgba(10,5,2,0.85)]'
                    : 'relative z-10 w-full h-full object-cover'
                }
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
