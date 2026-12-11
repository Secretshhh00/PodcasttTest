/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ControlDashboard } from './components/ControlDashboard.tsx';
import { GuestStarView } from './components/GuestStarView.tsx';
import { LiveStageView } from './components/LiveStageView.tsx';
import { useLiveSync } from './hooks/useLiveSync.ts';
import { enterFullscreen, exitFullscreen } from './utils/fullscreen.ts';

type AppMode = 'dashboard' | 'panel' | 'stage' | 'guest';

function resolveInitialMode(): AppMode {
  if (typeof window === 'undefined') return 'dashboard';
  const params = new URLSearchParams(window.location.search);
  const m = params.get('mode');
  if (m === 'stage') return 'stage';
  if (m === 'guest') return 'guest';
  if (m === 'panel') return 'panel';
  return 'dashboard';
}

function resolveRoomParam(): string | null {
  if (typeof window === 'undefined') return null;
  const r = new URLSearchParams(window.location.search).get('room');
  return r && r.trim() ? r.trim() : null;
}

export default function App() {
  const [mode, setMode] = useState<AppMode>(resolveInitialMode);
  const [urlRoomId, setUrlRoomId] = useState<string | null>(resolveRoomParam);

  useEffect(() => {
    const onPopState = () => {
      const next = resolveInitialMode();
      setMode(next);
      setUrlRoomId(resolveRoomParam());
      if (next !== 'stage') {
        void exitFullscreen();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (mode === 'guest') {
    return <GuestStarView roomId={urlRoomId || 'hz-live'} />;
  }

  return <OperatorStudioApp mode={mode} setMode={setMode} />;
}

function OperatorStudioApp({
  mode,
  setMode,
}: {
  mode: 'dashboard' | 'panel' | 'stage';
  setMode: (m: AppMode) => void;
}) {
  // Play chill ambient audio on Device 1 Host Stage (or local dashboard if open on same device; BroadcastChannel prevents duplicate audio)
  const {
    state,
    recentBursts,
    isConnected,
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
  } = useLiveSync({
    role: mode,
    defaultAudioLeader: mode === 'dashboard' || mode === 'stage',
  });

  const switchMode = (nextMode: 'dashboard' | 'panel' | 'stage') => {
    if (nextMode === 'stage') {
      void enterFullscreen(document.documentElement);
    } else {
      void exitFullscreen();
    }
    setMode(nextMode);
    const url = new URL(window.location.href);
    if (nextMode === 'stage' || nextMode === 'panel') {
      url.searchParams.set('mode', nextMode);
      url.searchParams.set('room', state.guestStar.roomId);
    } else {
      url.searchParams.delete('mode');
      url.searchParams.delete('room');
    }
    window.history.pushState({}, '', url.toString());
  };

  if (mode === 'stage') {
    return (
      <LiveStageView
        state={state}
        recentBursts={recentBursts}
        onTriggerBurst={triggerBurst}
        onPushChat={pushChat}
        onUpdateFilter={updateFaceFilter}
        onUpdateGuestStar={updateGuestStar}
        onToggleAudio={() =>
          patchState({
            ambientAudio: {
              ...state.ambientAudio,
              enabled: !state.ambientAudio.enabled,
            },
          })
        }
      />
    );
  }

  return (
    <ControlDashboard
      state={state}
      studioMode={mode}
      isConnected={isConnected}
      cloudConnected={cloudConnected}
      remoteStageOnline={remoteStageOnline}
      remotePanelOnline={remotePanelOnline}
      onSetAspectMode={setAspectMode}
      onSetHudScale={setHudScale}
      onPatchState={patchState}
      onUpdateFilter={updateFaceFilter}
      onUpdateGuestStar={updateGuestStar}
      onRegenerateGuestRoom={regenerateGuestRoom}
      onResetStartingSoon={resetStartingSoon}
      onToggleLive={toggleLive}
      onResetTimer={resetTimer}
      onPushChat={pushChat}
      onClearChat={clearChat}
      onTriggerBurst={triggerBurst}
      onSendGift={sendGift}
      onSetActiveQa={setActiveQa}
      onAddQa={addQaItem}
      onRemoveQa={removeQaItem}
      onOpenInlineStage={() => switchMode('stage')}
      onSwitchToPanelMode={() => switchMode('panel')}
    />
  );
}
