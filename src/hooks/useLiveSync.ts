import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CHAT_PHASES,
  DEFAULT_YOUTUBE_BGM_URL,
  GIFT_CATALOG,
  INITIAL_QA_QUEUE,
} from '../data/podcastData.ts';
import type {
  ActiveGift,
  AspectMode,
  ChatMessage,
  FaceFilterState,
  GiftId,
  GuestStarState,
  HudScale,
  LiveState,
  ReactionBurst,
  ReactionKind,
  QaItem,
  SyncClientAction,
  SyncServerMessage,
} from '../types/live.ts';
import { ambientAudioEngine } from '../utils/ambientAudio.ts';
import { CloudRelayClient } from '../utils/cloudRelay.ts';
import { youtubeAudioEngine } from '../utils/youtubeAudio.ts';

export type SyncRole = 'dashboard' | 'panel' | 'stage';

const CHANNEL_NAME = 'podcasthorizon-sync-v1';
const AUDIO_LEADER_CHANNEL = 'podcasthorizon-audio-leader';
const STORAGE_KEY = 'podcasthorizon-state-v2';
const COMBO_WINDOW_MS = 4500;
const FILTER_DURATION_MS = 14000;

type CloudSyncEnvelope =
  | {
      kind: 'sync:hello';
      senderId: string;
      role: SyncRole;
      initial?: boolean;
    }
  | {
      kind: 'sync:snapshot';
      senderId: string;
      role: SyncRole;
      targetId: string;
      state: LiveState;
    }
  | {
      kind: 'sync:action';
      senderId: string;
      action: SyncClientAction;
    };

function makeEventId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function sanitizeRoomId(roomId: string): string {
  return roomId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'hz-live';
}

function getSyncTopic(roomId: string): string {
  return `podcasthorizon/v1/room/${sanitizeRoomId(roomId)}/sync`;
}

const DEFAULT_STATE: LiveState = {
  hostName: 'podcastHorizon',
  streamTitle: 'Manners & Magic Words · Cozy Talk',
  aspectMode: '9:16',
  hudScale: 'large',
  showScene: 'starting_soon',
  isLive: false,
  startedAt: null,
  viewerCount: 342,
  viewerDriftEnabled: true,
  likeCount: 12480,
  activeQaId: null,
  qaQueue: [...INITIAL_QA_QUEUE],
  chatMessages: CHAT_PHASES[0].lines.slice(0, 5).map((line, idx) => ({
    id: `seed-${line.id}`,
    username: line.username,
    text: line.text,
    replyTo: line.replyTo,
    badge: line.badge,
    avatarColor: line.avatarColor,
    timestamp: Date.now() - (5 - idx) * 3500,
  })),
  activeGifts: [],
  faceFilter: {
    activeFilter: null,
    activatedBy: null,
    expiresAt: null,
    pinned: false,
    faceTrackingEnabled: true,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
  },
  nowPlaying: {
    visible: false,
    track: 'Cozy Podcast BGM',
    artist: 'podcastHorizon · Live Mix',
  },
  ambientAudio: {
    enabled: false,
    preset: 'youtube_track',
    youtubeUrl: DEFAULT_YOUTUBE_BGM_URL,
    volume: 0.45,
    sfxEnabled: true,
  },
  guestStar: {
    enabled: false,
    roomId: `hz-${Math.random().toString(36).slice(2, 6)}`,
    guestName: 'Guest Star',
    guestJoined: false,
    guestMuted: false,
    guestCamOff: false,
    guestMirrored: true,
  },
};

function getRoomIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const r = new URLSearchParams(window.location.search).get('room');
  return r && r.trim() ? r.trim() : null;
}

function loadInitialState(): LiveState {
  const urlRoomId = getRoomIdFromUrl();
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return urlRoomId
        ? {
            ...DEFAULT_STATE,
            guestStar: { ...DEFAULT_STATE.guestStar, roomId: urlRoomId },
          }
        : DEFAULT_STATE;
    }
    const parsed = JSON.parse(raw) as Partial<LiveState>;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_STATE;
    const now = Date.now();
    const rawFilter = parsed.faceFilter
      ? { ...DEFAULT_STATE.faceFilter, ...parsed.faceFilter }
      : DEFAULT_STATE.faceFilter;
    const filterExpired =
      !rawFilter.pinned &&
      rawFilter.activeFilter !== null &&
      rawFilter.expiresAt !== null &&
      rawFilter.expiresAt <= now;
    const mergedGuestStar: GuestStarState = parsed.guestStar
      ? {
          ...DEFAULT_STATE.guestStar,
          ...parsed.guestStar,
          // Never assume stale live WebRTC connection from previous browser session
          guestJoined: false,
          roomId:
            urlRoomId ||
            parsed.guestStar.roomId ||
            DEFAULT_STATE.guestStar.roomId,
        }
      : {
          ...DEFAULT_STATE.guestStar,
          roomId: urlRoomId || DEFAULT_STATE.guestStar.roomId,
        };
    const resolvedShowScene = parsed.showScene ?? DEFAULT_STATE.showScene;
    const mergedAmbientAudio = parsed.ambientAudio
      ? { ...DEFAULT_STATE.ambientAudio, ...parsed.ambientAudio }
      : DEFAULT_STATE.ambientAudio;
    if (resolvedShowScene !== 'live') {
      mergedAmbientAudio.enabled = false;
    }
    return {
      ...DEFAULT_STATE,
      ...parsed,
      activeGifts: Array.isArray(parsed.activeGifts)
        ? parsed.activeGifts.filter((g) => g.expiresAt > now)
        : DEFAULT_STATE.activeGifts,
      faceFilter: filterExpired
        ? {
            ...rawFilter,
            activeFilter: null,
            activatedBy: null,
            expiresAt: null,
          }
        : rawFilter,
      nowPlaying: parsed.nowPlaying
        ? { ...DEFAULT_STATE.nowPlaying, ...parsed.nowPlaying }
        : DEFAULT_STATE.nowPlaying,
      ambientAudio: mergedAmbientAudio,
      guestStar: mergedGuestStar,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function reduceLocalState(prev: LiveState, action: SyncClientAction): LiveState {
  const now = Date.now();
  const prunedGifts = prev.activeGifts.filter((g) => g.expiresAt > now);
  const filterExpired =
    !prev.faceFilter.pinned &&
    prev.faceFilter.activeFilter !== null &&
    prev.faceFilter.expiresAt !== null &&
    prev.faceFilter.expiresAt <= now;

  const baseFilter = filterExpired
    ? {
        ...prev.faceFilter,
        activeFilter: null,
        activatedBy: null,
        expiresAt: null,
      }
    : prev.faceFilter;

  switch (action.type) {
    case 'state:patch': {
      const nextShowScene = action.patch.showScene ?? prev.showScene;
      const nextAmbientBase = action.patch.ambientAudio
        ? { ...prev.ambientAudio, ...action.patch.ambientAudio }
        : prev.ambientAudio;
      const nextAmbientAudio =
        nextShowScene !== 'live'
          ? { ...nextAmbientBase, enabled: false }
          : nextAmbientBase;

      return {
        ...prev,
        ...action.patch,
        activeGifts: prunedGifts,
        faceFilter: action.patch.faceFilter
          ? { ...baseFilter, ...action.patch.faceFilter }
          : baseFilter,
        nowPlaying: action.patch.nowPlaying
          ? { ...prev.nowPlaying, ...action.patch.nowPlaying }
          : prev.nowPlaying,
        ambientAudio: nextAmbientAudio,
        guestStar: action.patch.guestStar
          ? { ...prev.guestStar, ...action.patch.guestStar }
          : prev.guestStar,
      };
    }
    case 'show:reset_starting_soon':
      return {
        ...prev,
        showScene: 'starting_soon',
        isLive: false,
        startedAt: null,
        activeQaId: null,
        activeGifts: [],
        chatMessages: CHAT_PHASES[0].lines.slice(0, 5).map((line, idx) => ({
          id: `seed-${line.id}`,
          username: line.username,
          text: line.text,
          replyTo: line.replyTo,
          badge: line.badge,
          avatarColor: line.avatarColor,
          timestamp: now - (5 - idx) * 3500,
        })),
        faceFilter: {
          ...prev.faceFilter,
          activeFilter: null,
          activatedBy: null,
          expiresAt: null,
          pinned: false,
        },
        nowPlaying: {
          ...prev.nowPlaying,
          visible: false,
        },
        ambientAudio: {
          ...prev.ambientAudio,
          enabled: false,
        },
      };
    case 'stream:toggle_live': {
      const enteringLiveFromIntro =
        action.isLive && prev.showScene === 'starting_soon';
      return {
        ...prev,
        activeGifts: prunedGifts,
        faceFilter: baseFilter,
        showScene: action.isLive ? 'live' : prev.showScene,
        isLive: action.isLive,
        startedAt: action.isLive ? prev.startedAt ?? now : null,
        ambientAudio: enteringLiveFromIntro
          ? { ...prev.ambientAudio, enabled: true }
          : prev.ambientAudio,
      };
    }
    case 'stream:reset_timer':
      return {
        ...prev,
        activeGifts: prunedGifts,
        faceFilter: baseFilter,
        startedAt: now,
      };
    case 'chat:push': {
      if (prev.chatMessages.some((m) => m.id === action.message.id)) {
        return { ...prev, activeGifts: prunedGifts, faceFilter: baseFilter };
      }
      return {
        ...prev,
        activeGifts: prunedGifts,
        faceFilter: baseFilter,
        chatMessages: [...prev.chatMessages, action.message].slice(-80),
      };
    }
    case 'chat:clear':
      return {
        ...prev,
        activeGifts: prunedGifts,
        faceFilter: baseFilter,
        chatMessages: [],
      };
    case 'reaction:burst':
      return {
        ...prev,
        activeGifts: prunedGifts,
        faceFilter: baseFilter,
        likeCount: prev.likeCount + action.likeIncrement,
      };
    case 'gift:send': {
      const giftDef = GIFT_CATALOG.find((g) => g.id === action.giftId);
      if (!giftDef) return prev;
      const existingIdx = prunedGifts.findIndex(
        (g) =>
          g.giftId === action.giftId &&
          g.sender.toLowerCase() === action.sender.toLowerCase(),
      );
      let nextGifts: ActiveGift[];
      if (existingIdx >= 0) {
        const current = prunedGifts[existingIdx];
        nextGifts = [...prunedGifts];
        nextGifts[existingIdx] = {
          ...current,
          comboCount: current.comboCount + 1,
          updatedAt: now,
          expiresAt: now + COMBO_WINDOW_MS,
        };
      } else {
        const newGift: ActiveGift = {
          id: `${action.giftId}-${action.sender}-${now}`,
          giftId: giftDef.id,
          giftName: giftDef.name,
          sender: action.sender,
          senderColor: action.senderColor,
          coins: giftDef.coins,
          comboCount: 1,
          accentHex: giftDef.accentHex,
          tier: giftDef.tier,
          filterId: giftDef.filterId,
          updatedAt: now,
          expiresAt: now + COMBO_WINDOW_MS,
        };
        nextGifts = [...prunedGifts.slice(-2), newGift];
      }

      const nextFaceFilter = giftDef.filterId
        ? {
            ...baseFilter,
            activeFilter: giftDef.filterId,
            activatedBy: action.sender,
            expiresAt: baseFilter.pinned ? null : now + FILTER_DURATION_MS,
          }
        : baseFilter;

      return {
        ...prev,
        activeGifts: nextGifts,
        faceFilter: nextFaceFilter,
        likeCount: prev.likeCount + giftDef.coins * 3,
      };
    }
    case 'filter:update':
      return {
        ...prev,
        activeGifts: prunedGifts,
        faceFilter: {
          ...baseFilter,
          ...action.patch,
        },
      };
    case 'guest:update':
      return {
        ...prev,
        activeGifts: prunedGifts,
        faceFilter: baseFilter,
        guestStar: {
          ...prev.guestStar,
          ...action.patch,
        },
      };
    case 'qa:set_active':
      return {
        ...prev,
        activeGifts: prunedGifts,
        faceFilter: baseFilter,
        activeQaId: action.qaId,
      };
    case 'qa:add':
      if (prev.qaQueue.some((q) => q.id === action.item.id)) {
        return { ...prev, activeGifts: prunedGifts, faceFilter: baseFilter };
      }
      return {
        ...prev,
        activeGifts: prunedGifts,
        faceFilter: baseFilter,
        qaQueue: [action.item, ...prev.qaQueue],
      };
    case 'qa:remove':
      return {
        ...prev,
        activeGifts: prunedGifts,
        faceFilter: baseFilter,
        qaQueue: prev.qaQueue.filter((q) => q.id !== action.qaId),
        activeQaId: prev.activeQaId === action.qaId ? null : prev.activeQaId,
      };
    default:
      return prev;
  }
}

export function useLiveSync(options?: {
  role?: SyncRole;
  defaultAudioLeader?: boolean;
}) {
  const role: SyncRole = options?.role ?? 'dashboard';
  const [state, setState] = useState<LiveState>(loadInitialState);
  const [recentBursts, setRecentBursts] = useState<ReactionBurst[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [remoteStageOnline, setRemoteStageOnline] = useState(false);
  const [remotePanelOnline, setRemotePanelOnline] = useState(false);
  const [isAudioLeader, setIsAudioLeader] = useState(
    options?.defaultAudioLeader ?? false,
  );

  // Sync audio leadership default when switching modes inside the same tab
  useEffect(() => {
    setIsAudioLeader(options?.defaultAudioLeader ?? false);
  }, [options?.defaultAudioLeader]);

  // Persist snapshot for newly opened tabs on static hosting (e.g. GitHub Pages)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota / privacy errors
    }
  }, [state]);

  // Keep ?room= query param aligned when on panel or stage mode
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const currentMode = url.searchParams.get('mode');
    if (currentMode === 'stage' || currentMode === 'panel') {
      if (url.searchParams.get('room') !== state.guestStar.roomId) {
        url.searchParams.set('room', state.guestStar.roomId);
        window.history.replaceState({}, '', url.toString());
      }
    }
  }, [state.guestStar.roomId]);

  const tabIdRef = useRef<string>(makeEventId());
  const wsRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const audioBcRef = useRef<BroadcastChannel | null>(null);
  const cloudSyncRef = useRef<CloudRelayClient | null>(null);
  const seenEventsRef = useRef<Set<string>>(new Set());
  const stateRef = useRef<LiveState>(state);
  stateRef.current = state;
  const roleRef = useRef<SyncRole>(role);
  roleRef.current = role;
  const audioLeaderRef = useRef(isAudioLeader);
  audioLeaderRef.current = isAudioLeader;
  const remoteStageSeenAtRef = useRef(0);
  const remotePanelSeenAtRef = useRef(0);
  const adoptedStageSnapshotRef = useRef(false);
  const adoptedPanelSnapshotRef = useRef(false);

  const claimAudioLeader = useCallback(() => {
    setIsAudioLeader(true);
    try {
      audioBcRef.current?.postMessage({ leaderTabId: tabIdRef.current });
    } catch {
      // Ignore
    }
  }, []);

  const markSeen = useCallback((eventId: string): boolean => {
    if (seenEventsRef.current.has(eventId)) return false;
    seenEventsRef.current.add(eventId);
    if (seenEventsRef.current.size > 500) {
      const first = seenEventsRef.current.values().next().value;
      if (first) seenEventsRef.current.delete(first);
    }
    return true;
  }, []);

  const handleIncomingAction = useCallback(
    (action: SyncClientAction, authoritativeState?: LiveState) => {
      if (!markSeen(action.eventId)) return;

      if (action.type === 'show:reset_starting_soon') {
        setRecentBursts([]);
        ambientAudioEngine.stop();
        youtubeAudioEngine.stop(true);
      }

      if (action.type === 'reaction:burst') {
        setRecentBursts((prev) => [...prev.slice(-14), action.burst]);
      }

      if (
        action.type === 'gift:send' &&
        audioLeaderRef.current &&
        stateRef.current.ambientAudio.sfxEnabled
      ) {
        ambientAudioEngine.playGiftChime(stateRef.current.ambientAudio.volume);
      }

      if (authoritativeState) {
        setState(authoritativeState);
      } else {
        setState((prev) => reduceLocalState(prev, action));
      }
    },
    [markSeen],
  );

  // Audio leader broadcast listener (prevents duplicate audio across tabs on same device)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(AUDIO_LEADER_CHANNEL);
    audioBcRef.current = ch;
    ch.onmessage = (e: MessageEvent<{ leaderTabId: string }>) => {
      if (e.data?.leaderTabId && e.data.leaderTabId !== tabIdRef.current) {
        setIsAudioLeader(false);
        ambientAudioEngine.stop();
        youtubeAudioEngine.stop();
      }
    };
    return () => {
      ch.close();
      audioBcRef.current = null;
    };
  }, []);

  // Sync chill podcast audio (YouTube BGM link or built-in synth) ONLY while showScene === 'live'
  useEffect(() => {
    const shouldPlayLiveBgm =
      isAudioLeader &&
      state.showScene === 'live' &&
      state.ambientAudio.enabled;

    if (!shouldPlayLiveBgm) {
      ambientAudioEngine.stop();
      youtubeAudioEngine.stop(state.showScene === 'starting_soon');
      return;
    }
    if (state.ambientAudio.preset === 'youtube_track') {
      ambientAudioEngine.stop();
      youtubeAudioEngine.update(
        true,
        state.ambientAudio.youtubeUrl,
        state.ambientAudio.volume,
      );
    } else {
      youtubeAudioEngine.stop();
      ambientAudioEngine.update(
        true,
        state.ambientAudio.preset,
        state.ambientAudio.volume,
      );
    }
  }, [
    isAudioLeader,
    state.showScene,
    state.ambientAudio.enabled,
    state.ambientAudio.preset,
    state.ambientAudio.youtubeUrl,
    state.ambientAudio.volume,
  ]);

  useEffect(() => {
    return () => {
      ambientAudioEngine.stop();
      youtubeAudioEngine.stop();
    };
  }, []);

  // Same-device BroadcastChannel + Node /ws Sync
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      bcRef.current = channel;
      channel.onmessage = (event: MessageEvent<SyncClientAction>) => {
        if (event.data && event.data.eventId) {
          handleIncomingAction(event.data);
        }
      };
    }

    let reconnectTimer: number | null = null;
    let disposed = false;
    let hasConnectedWs = false;
    let initialFailures = 0;

    const connectWs = () => {
      if (disposed) return;
      if (window.location.hostname.endsWith('.github.io')) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        hasConnectedWs = true;
        initialFailures = 0;
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as SyncServerMessage;
          if (msg.type === 'state:full') {
            setState(msg.state);
          } else if (msg.type === 'event:broadcast') {
            handleIncomingAction(msg.action, msg.state);
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        wsRef.current = null;
        if (disposed) return;
        if (!hasConnectedWs) {
          initialFailures += 1;
          if (initialFailures >= 2) return;
        }
        reconnectTimer = window.setTimeout(connectWs, 1500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
      if (channel) channel.close();
    };
  }, [handleIncomingAction]);

  // Cross-device Cloud WSS Sync (allows Device 3 Remote Panel <-> Device 1 Host Live across any network / GitHub Pages)
  useEffect(() => {
    const roomId = state.guestStar.roomId;
    const syncTopic = getSyncTopic(roomId);
    adoptedStageSnapshotRef.current = false;
    adoptedPanelSnapshotRef.current = false;
    const greetedPeers = new Set<string>();
    let followUpTimer: number | null = null;

    const client = new CloudRelayClient({
      subscribeTopic: syncTopic,
      onStatusChange: (open) => {
        setCloudConnected(open);
        if (open) {
          client.publish(syncTopic, {
            kind: 'sync:hello',
            senderId: tabIdRef.current,
            role: roleRef.current,
            initial: true,
          } satisfies CloudSyncEnvelope);
          followUpTimer = window.setTimeout(() => {
            if (client.isOpen()) {
              client.publish(syncTopic, {
                kind: 'sync:hello',
                senderId: tabIdRef.current,
                role: roleRef.current,
              } satisfies CloudSyncEnvelope);
            }
          }, 1500);
        }
      },
      onMessage: (raw) => {
        const msg = raw as CloudSyncEnvelope;
        if (!msg || typeof msg !== 'object') return;
        if (msg.senderId === tabIdRef.current) return;

        if (msg.kind === 'sync:hello') {
          if (msg.role === 'stage') {
            remoteStageSeenAtRef.current = Date.now();
            setRemoteStageOnline(true);
          } else if (msg.role === 'panel') {
            remotePanelSeenAtRef.current = Date.now();
            setRemotePanelOnline(true);
          }

          const isNewPeer = !greetedPeers.has(msg.senderId);
          greetedPeers.add(msg.senderId);

          if (isNewPeer || msg.initial) {
            const panelIsActive =
              Date.now() - remotePanelSeenAtRef.current < 18000;
            if (
              roleRef.current === 'stage' &&
              (msg.role === 'panel' || msg.role === 'dashboard')
            ) {
              client.publish(syncTopic, {
                kind: 'sync:snapshot',
                senderId: tabIdRef.current,
                role: roleRef.current,
                targetId: msg.senderId,
                state: stateRef.current,
              } satisfies CloudSyncEnvelope);
            } else if (
              msg.role === 'stage' &&
              msg.initial &&
              (roleRef.current === 'panel' ||
                (roleRef.current === 'dashboard' && !panelIsActive))
            ) {
              client.publish(syncTopic, {
                kind: 'sync:snapshot',
                senderId: tabIdRef.current,
                role: roleRef.current,
                targetId: msg.senderId,
                state: stateRef.current,
              } satisfies CloudSyncEnvelope);
            }
          }
          return;
        }

        if (msg.kind === 'sync:snapshot') {
          if (msg.role === 'stage') {
            remoteStageSeenAtRef.current = Date.now();
            setRemoteStageOnline(true);
          } else if (msg.role === 'panel') {
            remotePanelSeenAtRef.current = Date.now();
            setRemotePanelOnline(true);
          }

          if (msg.targetId !== tabIdRef.current) return;

          if (roleRef.current === 'panel' || roleRef.current === 'dashboard') {
            if (msg.role === 'stage' && !adoptedStageSnapshotRef.current) {
              adoptedStageSnapshotRef.current = true;
              setState(msg.state);
            }
          } else if (roleRef.current === 'stage') {
            if (msg.role === 'dashboard' && adoptedPanelSnapshotRef.current) {
              return;
            }
            if (msg.role === 'panel') {
              adoptedPanelSnapshotRef.current = true;
            }
            setState((prev) => ({
              ...msg.state,
              guestStar: prev.guestStar.guestJoined
                ? {
                    ...msg.state.guestStar,
                    guestJoined: true,
                    guestCamOff: prev.guestStar.guestCamOff,
                    guestMirrored: prev.guestStar.guestMirrored,
                    guestName: prev.guestStar.guestName,
                  }
                : msg.state.guestStar,
            }));
          }
          return;
        }

        if (msg.kind === 'sync:action' && msg.action) {
          handleIncomingAction(msg.action);
        }
      },
    });

    cloudSyncRef.current = client;

    const heartbeatTimer = window.setInterval(() => {
      if (client.isOpen()) {
        client.publish(syncTopic, {
          kind: 'sync:hello',
          senderId: tabIdRef.current,
          role: roleRef.current,
        } satisfies CloudSyncEnvelope);
      }
      const now = Date.now();
      setRemoteStageOnline(now - remoteStageSeenAtRef.current < 18000);
      setRemotePanelOnline(now - remotePanelSeenAtRef.current < 18000);
    }, 6500);

    return () => {
      if (followUpTimer !== null) window.clearTimeout(followUpTimer);
      window.clearInterval(heartbeatTimer);
      client.close();
      cloudSyncRef.current = null;
      setCloudConnected(false);
    };
  }, [handleIncomingAction, state.guestStar.roomId]);

  // Prune expired gift banners & timed wearable filters smoothly
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setState((prev) => {
        const hasExpiredGift = prev.activeGifts.some((g) => g.expiresAt <= now);
        const hasExpiredFilter =
          !prev.faceFilter.pinned &&
          prev.faceFilter.activeFilter !== null &&
          prev.faceFilter.expiresAt !== null &&
          prev.faceFilter.expiresAt <= now;

        if (!hasExpiredGift && !hasExpiredFilter) {
          return prev;
        }
        return {
          ...prev,
          activeGifts: prev.activeGifts.filter((g) => g.expiresAt > now),
          faceFilter: hasExpiredFilter
            ? {
                ...prev.faceFilter,
                activeFilter: null,
                activatedBy: null,
                expiresAt: null,
              }
            : prev.faceFilter,
        };
      });
    }, 350);
    return () => window.clearInterval(timer);
  }, []);

  const dispatch = useCallback(
    (action: SyncClientAction) => {
      markSeen(action.eventId);

      if (action.type === 'show:reset_starting_soon') {
        setRecentBursts([]);
        ambientAudioEngine.stop();
        youtubeAudioEngine.stop(true);
      }

      if (action.type === 'reaction:burst') {
        setRecentBursts((prev) => [...prev.slice(-14), action.burst]);
      }

      if (
        action.type === 'gift:send' &&
        audioLeaderRef.current &&
        stateRef.current.ambientAudio.sfxEnabled
      ) {
        ambientAudioEngine.playGiftChime(stateRef.current.ambientAudio.volume);
      }

      const currentRoom = stateRef.current.guestStar.roomId;
      setState((prev) => reduceLocalState(prev, action));

      try {
        bcRef.current?.postMessage(action);
      } catch {
        // Ignore BroadcastChannel errors
      }

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(action));
      }

      if (cloudSyncRef.current?.isOpen()) {
        cloudSyncRef.current.publish(getSyncTopic(currentRoom), {
          kind: 'sync:action',
          senderId: tabIdRef.current,
          action,
        } satisfies CloudSyncEnvelope);
      }
    },
    [markSeen],
  );

  const setAspectMode = useCallback(
    (aspectMode: AspectMode) => {
      dispatch({
        type: 'state:patch',
        eventId: makeEventId(),
        patch: { aspectMode },
      });
    },
    [dispatch],
  );

  const setHudScale = useCallback(
    (hudScale: HudScale) => {
      dispatch({
        type: 'state:patch',
        eventId: makeEventId(),
        patch: { hudScale },
      });
    },
    [dispatch],
  );

  const patchState = useCallback(
    (patch: Partial<LiveState>) => {
      // On local dashboard, reclaim audio leadership on same browser; on remote Device 3 panel, let Device 1 Host play audio
      if (patch.ambientAudio && roleRef.current === 'dashboard') {
        claimAudioLeader();
      }
      dispatch({
        type: 'state:patch',
        eventId: makeEventId(),
        patch,
      });
    },
    [claimAudioLeader, dispatch],
  );

  const updateFaceFilter = useCallback(
    (patch: Partial<FaceFilterState>) => {
      dispatch({
        type: 'filter:update',
        eventId: makeEventId(),
        patch,
      });
    },
    [dispatch],
  );

  const updateGuestStar = useCallback(
    (patch: Partial<GuestStarState>) => {
      dispatch({
        type: 'guest:update',
        eventId: makeEventId(),
        patch,
      });
    },
    [dispatch],
  );

  const regenerateGuestRoom = useCallback(() => {
    const nextRoom = `hz-${Math.random().toString(36).slice(2, 6)}`;
    dispatch({
      type: 'guest:update',
      eventId: makeEventId(),
      patch: {
        roomId: nextRoom,
        guestJoined: false,
      },
    });
  }, [dispatch]);

  const resetStartingSoon = useCallback(() => {
    dispatch({
      type: 'show:reset_starting_soon',
      eventId: makeEventId(),
    });
  }, [dispatch]);

  const toggleLive = useCallback(
    (isLive: boolean) => {
      dispatch({
        type: 'stream:toggle_live',
        eventId: makeEventId(),
        isLive,
      });
    },
    [dispatch],
  );

  const resetTimer = useCallback(() => {
    dispatch({
      type: 'stream:reset_timer',
      eventId: makeEventId(),
    });
  }, [dispatch]);

  const pushChat = useCallback(
    (message: Omit<ChatMessage, 'id' | 'timestamp'> & { id?: string }) => {
      const fullMessage: ChatMessage = {
        ...message,
        id: message.id ?? `msg-${makeEventId()}`,
        timestamp: Date.now(),
      };
      dispatch({
        type: 'chat:push',
        eventId: makeEventId(),
        message: fullMessage,
      });
    },
    [dispatch],
  );

  const clearChat = useCallback(() => {
    dispatch({
      type: 'chat:clear',
      eventId: makeEventId(),
    });
  }, [dispatch]);

  const triggerBurst = useCallback(
    (kind: ReactionKind, count: number) => {
      const burst: ReactionBurst = {
        id: `burst-${makeEventId()}`,
        kind,
        count,
        timestamp: Date.now(),
      };
      dispatch({
        type: 'reaction:burst',
        eventId: makeEventId(),
        burst,
        likeIncrement: count,
      });
    },
    [dispatch],
  );

  const sendGift = useCallback(
    (giftId: GiftId, sender: string, senderColor: string) => {
      dispatch({
        type: 'gift:send',
        eventId: makeEventId(),
        giftId,
        sender,
        senderColor,
      });
    },
    [dispatch],
  );

  const setActiveQa = useCallback(
    (qaId: string | null) => {
      dispatch({
        type: 'qa:set_active',
        eventId: makeEventId(),
        qaId,
      });
    },
    [dispatch],
  );

  const addQaItem = useCallback(
    (author: string, topic: string, question: string) => {
      const item: QaItem = {
        id: `qa-${makeEventId()}`,
        author: author.trim() || 'anonymous_listener',
        topic: topic.trim() || 'Manners',
        question: question.trim(),
        createdAt: Date.now(),
      };
      dispatch({
        type: 'qa:add',
        eventId: makeEventId(),
        item,
      });
      return item;
    },
    [dispatch],
  );

  const removeQaItem = useCallback(
    (qaId: string) => {
      dispatch({
        type: 'qa:remove',
        eventId: makeEventId(),
        qaId,
      });
    },
    [dispatch],
  );

  return {
    state,
    recentBursts,
    isConnected: wsConnected || cloudConnected,
    cloudConnected,
    remoteStageOnline,
    remotePanelOnline,
    setAspectMode,
    setHudScale,
    patchState,
    updateFaceFilter,
    updateGuestStar,
    regenerateGuestRoom,
    resetStartingSoon,
    toggleLive,
    resetTimer,
    pushChat,
    clearChat,
    triggerBurst,
    sendGift,
    setActiveQa,
    addQaItem,
    removeQaItem,
  };
}
