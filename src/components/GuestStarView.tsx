import React, { useState } from 'react';
import {
  Camera,
  CameraOff,
  FlipHorizontal2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RefreshCw,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HOST_AVATAR_URL } from '../data/podcastData.ts';
import {
  useCameraStream,
  type CameraQualityPreset,
} from '../hooks/useCameraStream.ts';
import {
  useGuestDevicePeer,
  type RelayQualityMode,
} from '../hooks/useGuestStarPeer.ts';
import { VideoStreamPlayer } from './VideoStreamPlayer.tsx';

interface GuestStarViewProps {
  roomId: string;
}

const QUALITY_MAP_TO_RELAY: Record<CameraQualityPreset, RelayQualityMode> = {
  fullhd: 'ultra',
  hd: 'hd',
  standard: 'balanced',
};

const QUALITY_LABELS: { id: CameraQualityPreset; label: string }[] = [
  { id: 'fullhd', label: 'HD+ Tajam' },
  { id: 'hd', label: 'HD Normal' },
  { id: 'standard', label: 'Hemat' },
];

export const GuestStarView: React.FC<GuestStarViewProps> = ({ roomId }) => {
  const camera = useCameraStream({
    autoStart: true,
    audio: true,
    fallbackToVideoOnly: true,
    initialQuality: 'fullhd',
  });

  const [guestName, setGuestName] = useState('Guest Star');
  const [hostAudioMuted, setHostAudioMuted] = useState(false);
  const [splitPreview, setSplitPreview] = useState(true);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const peer = useGuestDevicePeer({
    roomId,
    localStream: camera.status === 'active' ? camera.stream : null,
    guestName,
    camOff: camera.status !== 'active',
    micMuted: camera.micMuted,
    mirrored: camera.mirrored,
    videoQuality: QUALITY_MAP_TO_RELAY[camera.qualityPreset],
  });

  const isJoinedOrConnecting =
    peer.status === 'connecting' ||
    peer.status === 'waiting_stage' ||
    peer.status === 'connected';

  const statusLabel =
    peer.status === 'connected'
      ? 'ON AIR · Guest Star Live'
      : peer.status === 'waiting_stage'
        ? 'Waiting for Host Live Output (?mode=stage) to open…'
        : peer.status === 'connecting'
          ? 'Connecting to podcastHorizon…'
          : peer.status === 'kicked'
            ? 'Session ended by Host'
            : peer.status === 'error'
              ? 'Connection error · Tap Join to retry'
              : 'Greenroom · Ready to Join';

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#150D09] via-[#110A07] to-[#0D0705] text-[#F6ECE2] flex flex-col">
      {/* Top Guest Star Header (Clean 1-row contract) */}
      <header className="sticky top-0 z-30 border-b border-[#D4A373]/14 bg-[#160E0A]/92 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full overflow-hidden ring-2 ring-[#D4A373]/70 shrink-0 bg-[#2C1B12] flex items-center justify-center">
              {!avatarFailed ? (
                <img
                  src={HOST_AVATAR_URL}
                  alt="podcastHorizon"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs font-bold text-[#F5D6B3]">pH</span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm sm:text-base font-display font-bold text-[#FBF4EC] truncate">
                <span className="truncate">{peer.stageInfo.hostName}</span>
                <span aria-hidden="true" className="text-[#8E7058] font-normal">
                  ·
                </span>
                <span className="text-xs font-semibold text-[#E6B88A] whitespace-nowrap shrink-0">
                  Guest Star
                </span>
              </div>
              <p className="text-[11px] text-[#B99E85] truncate">
                {peer.stageInfo.streamTitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs shrink-0">
            <span className="hidden sm:inline font-mono tabular-nums text-[#C9AE94]">
              Room {roomId}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${
                peer.status === 'connected'
                  ? 'text-[#F3A192]'
                  : peer.status === 'waiting_stage' || peer.status === 'connecting'
                    ? 'text-[#E6B88A]'
                    : 'text-[#C9AE94]'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  peer.status === 'connected'
                    ? 'bg-[#C85A42] animate-pulse'
                    : peer.status === 'waiting_stage' ||
                        peer.status === 'connecting'
                      ? 'bg-[#D4A373] animate-pulse'
                      : 'bg-[#7A5E48]'
                }`}
              />
              <span>{peer.status === 'connected' ? 'LIVE' : 'Device 2'}</span>
            </span>
          </div>
        </div>
      </header>

      {/* Main Guest Star Stage */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-5 flex flex-col gap-4 justify-between">
        {/* Status Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-[#1A100C] border border-[#D4A373]/16 text-xs shadow-[inset_0_1px_0_rgba(255,235,214,0.05)]">
          <div className="flex items-center gap-2.5 text-[#F4E6D8]">
            <Radio
              className={`w-4 h-4 shrink-0 ${
                peer.status === 'connected'
                  ? 'text-[#D66853]'
                  : 'text-[#E6B88A]'
              }`}
            />
            <span className="font-medium">{statusLabel}</span>
            {camera.actualResolution && camera.status === 'active' && (
              <>
                <span aria-hidden="true" className="hidden sm:inline text-[#7D614B]">
                  ·
                </span>
                <span className="hidden sm:inline font-mono tabular-nums text-[11px] text-[#8CC084]">
                  {camera.actualResolution.width}×{camera.actualResolution.height}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            {peer.stageInfo.guestMutedByHost && peer.status === 'connected' && (
              <span className="text-[11px] font-semibold text-[#F3A192]">
                Muted by Host
              </span>
            )}

            {peer.status === 'connected' && (
              <button
                type="button"
                onClick={() => setSplitPreview((v) => !v)}
                className="text-[11px] font-semibold text-[#E6B88A] hover:text-[#F5D6B3] underline-offset-4 hover:underline cursor-pointer whitespace-nowrap"
              >
                {splitPreview ? 'Focus Self View' : 'Show 2-Cam Split'}
              </button>
            )}
          </div>
        </div>

        {/* Camera Viewport (Explicit responsive height so 2-cam grid never collapses) */}
        <div className="relative h-[56vh] min-h-[360px] max-h-[600px] rounded-3xl overflow-hidden bg-[#160E0A] ring-1 ring-[#D4A373]/25 shadow-[0_24px_70px_rgba(6,3,1,0.78)]">
          {peer.status === 'connected' && splitPreview ? (
            <div className="w-full h-full grid grid-cols-2">
              {/* Left: Host Feed */}
              <div className="relative h-full min-h-0 overflow-hidden bg-[#140C09] border-r-[1.5px] border-[#D4A373]/28">
                {peer.hostStream || peer.hostFallbackFrame ? (
                  <VideoStreamPlayer
                    stream={peer.hostStream}
                    fallbackFrame={peer.hostFallbackFrame}
                    onDecodedVideoChange={peer.setHostHasDecodedVideo}
                    connectingLabel="Menghubungkan kamera Host…"
                    muted={hostAudioMuted}
                    unmuteLabel="Unmute Host"
                    unmuteButtonClassName="top-12 left-3"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center bg-gradient-to-br from-[#23150F] to-[#130B08]">
                    <Sparkles className="w-7 h-7 text-[#E6B88A] animate-pulse" />
                    <span className="text-xs font-semibold text-[#FBF4EC]">
                      {peer.stageInfo.hostName}
                    </span>
                    <span className="text-[11px] text-[#B99E85]">
                      Connecting Host video…
                    </span>
                  </div>
                )}
                <div className="absolute bottom-3 left-3 z-20 px-3 py-1 rounded-full bg-[#221610]/85 backdrop-blur-md border border-[#D4A373]/25 text-[11px] font-semibold text-[#FAF2EA]">
                  {peer.stageInfo.hostName} · Host
                </div>
              </div>

              {/* Right: Guest Star Self Feed */}
              <div className="relative h-full min-h-0 overflow-hidden bg-[#140C09]">
                {camera.status === 'active' ? (
                  <VideoStreamPlayer
                    stream={camera.stream}
                    muted
                    mirrored={camera.mirrored}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center bg-gradient-to-br from-[#23150F] to-[#130B08]">
                    <CameraOff className="w-7 h-7 text-[#A98C73]" />
                    <span className="text-xs text-[#E8D6C3]">Camera Off</span>
                  </div>
                )}
                <div className="absolute bottom-3 right-3 z-20 px-3 py-1 rounded-full bg-[#221610]/85 backdrop-blur-md border border-[#D4A373]/28 text-[11px] font-semibold text-[#F5D6B3]">
                  {guestName.trim() || 'Guest Star'} (You)
                </div>
              </div>

              {/* Center Equalizer Indicator */}
              <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-2.5 py-1.5 rounded-lg bg-[#221610]/85 backdrop-blur-md border border-[#D4A373]/28 flex items-end gap-[3px]">
                <span className="w-[2px] h-2.5 bg-[#FAF2EA] rounded-full animate-pulse" />
                <span className="w-[2px] h-3.5 bg-[#E6B88A] rounded-full animate-pulse" />
                <span className="w-[2px] h-2 bg-[#FAF2EA] rounded-full animate-pulse" />
              </div>
            </div>
          ) : (
            <div className="relative w-full h-full bg-[#140C09]">
              {camera.status === 'active' ? (
                <VideoStreamPlayer
                  stream={camera.stream}
                  muted
                  mirrored={camera.mirrored}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center bg-gradient-to-br from-[#23150F] to-[#120B08]">
                  <div className="w-16 h-16 rounded-full bg-[#2B1B13] border border-[#D4A373]/25 flex items-center justify-center">
                    <CameraOff className="w-7 h-7 text-[#C9AE94]" />
                  </div>
                  {camera.status === 'requesting' ? (
                    <p className="text-xs text-[#E8D6C3]">
                      Requesting camera & microphone permission…
                    </p>
                  ) : camera.status === 'error' ? (
                    <div className="space-y-3 max-w-xs">
                      <p className="text-xs text-[#F3A192] leading-relaxed">
                        {camera.errorMessage}
                      </p>
                      <button
                        type="button"
                        onClick={() => camera.startCamera()}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#C85A42] to-[#A64430] hover:brightness-110 text-white text-xs font-semibold cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry Camera</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-[#B99E85]">
                      Camera is off. Turn on camera below to appear on stage.
                    </p>
                  )}
                </div>
              )}

              <div className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-[#221610]/85 backdrop-blur-md border border-[#D4A373]/28 text-xs font-semibold text-[#FBF4EC]">
                {guestName.trim() || 'Guest Star'}
              </div>

              {peer.status === 'connected' &&
                (peer.hostStream || peer.hostFallbackFrame) && (
                  <div className="absolute top-3 right-3 z-20 w-28 sm:w-36 aspect-[9/16] rounded-2xl overflow-hidden ring-2 ring-[#D4A373]/75 shadow-[0_14px_34px_rgba(6,3,1,0.75)] bg-[#140C09]">
                    <VideoStreamPlayer
                      stream={peer.hostStream}
                      fallbackFrame={peer.hostFallbackFrame}
                      onDecodedVideoChange={peer.setHostHasDecodedVideo}
                      connectingLabel="Menghubungkan…"
                      muted={hostAudioMuted}
                      unmuteLabel="Unmute"
                      unmuteButtonClassName="top-2 left-1/2 -translate-x-1/2 scale-90"
                    />
                    <div className="absolute bottom-1.5 inset-x-1.5 z-20 text-center text-[10px] font-semibold bg-[#211510]/85 border border-[#D4A373]/25 rounded-full py-0.5 text-[#FAF2EA] truncate">
                      {peer.stageInfo.hostName}
                    </div>
                  </div>
                )}
            </div>
          )}
        </div>

        {/* Bottom Device 2 Controls */}
        <div className="rounded-2xl bg-[#1A100C] border border-[#D4A373]/16 p-4 sm:p-5 space-y-4 shadow-[inset_0_1px_0_rgba(255,235,214,0.06)]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div className="space-y-1.5">
              <label
                htmlFor="guest-star-name-input"
                className="text-[11px] font-medium text-[#C9AE94] block"
              >
                Your Guest Star Display Name
              </label>
              <input
                id="guest-star-name-input"
                type="text"
                maxLength={28}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Guest Star"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] placeholder:text-[#8E7058] outline-none focus:border-[#D4A373]/55"
              />
            </div>

            {camera.devices.length > 1 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="guest-camera-select"
                  className="text-[11px] font-medium text-[#C9AE94] block"
                >
                  Camera Source
                </label>
                <select
                  id="guest-camera-select"
                  value={camera.selectedDeviceId}
                  onChange={(e) => camera.switchDevice(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#120B08] border border-[#D4A373]/18 text-xs text-[#FAF2EA] outline-none cursor-pointer focus:border-[#D4A373]/55"
                >
                  {camera.devices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#D4A373]/12">
            <span className="text-[11px] font-medium text-[#C9AE94]">
              Ketajaman Video Guest Star
            </span>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#120B08] border border-[#D4A373]/14">
              {QUALITY_LABELS.map((q) => {
                const active = camera.qualityPreset === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => camera.setQualityPreset(q.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#D4A373] text-[#1A100B]'
                        : 'text-[#B99E85] hover:text-[#FAF2EA]'
                    }`}
                  >
                    {q.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={camera.toggleCamera}
                className={`min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  camera.status === 'active'
                    ? 'bg-[#2A1B14] border-[#D4A373]/22 text-[#FAF2EA] hover:bg-[#362319]'
                    : 'bg-[#5E2A22]/85 border-[#C86B58]/40 text-[#FDE8E2]'
                }`}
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

              <button
                type="button"
                onClick={camera.toggleMic}
                className={`min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  !camera.micMuted
                    ? 'bg-[#2A1B14] border-[#D4A373]/22 text-[#FAF2EA] hover:bg-[#362319]'
                    : 'bg-[#5E2A22]/85 border-[#C86B58]/40 text-[#FDE8E2]'
                }`}
              >
                {!camera.micMuted ? (
                  <>
                    <Mic className="w-4 h-4 text-[#E6B88A]" />
                    <span>Mic On</span>
                  </>
                ) : (
                  <>
                    <MicOff className="w-4 h-4 text-[#F3A192]" />
                    <span>Muted</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => camera.setMirrored((m) => !m)}
                className={`min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  camera.mirrored
                    ? 'bg-[#D4A373]/18 border-[#D4A373]/40 text-[#F5D6B3]'
                    : 'bg-[#120B08] border-[#D4A373]/14 text-[#C9AE94]'
                }`}
                title="Mirror camera"
              >
                <FlipHorizontal2 className="w-4 h-4" />
                <span className="hidden sm:inline">Mirror</span>
              </button>

              {peer.status === 'connected' && (
                <button
                  type="button"
                  onClick={() => setHostAudioMuted((m) => !m)}
                  className={`min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    !hostAudioMuted
                      ? 'bg-[#120B08] border-[#D4A373]/18 text-[#FAF2EA]'
                      : 'bg-[#D4A373]/18 border-[#D4A373]/40 text-[#F5D6B3]'
                  }`}
                  title="Mute Host audio (prevents echo if in same room)"
                >
                  {hostAudioMuted ? (
                    <>
                      <VolumeX className="w-4 h-4 text-[#E6B88A]" />
                      <span className="hidden sm:inline">Host Muted</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-4 h-4 text-[#8CC084]" />
                      <span className="hidden sm:inline">Host Sound</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {!isJoinedOrConnecting ? (
              <button
                type="button"
                onClick={peer.joinLive}
                className="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#C85A42] to-[#B0713E] hover:brightness-110 text-[#FFF8F2] text-xs sm:text-sm font-bold shadow-[0_8px_24px_rgba(184,74,57,0.38)] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
              >
                <Users className="w-4 h-4" />
                <span>Join Live as Guest Star</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={peer.leaveLive}
                className="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#5E2A22]/85 hover:bg-[#703228] border border-[#C86B58]/45 text-[#FDE8E2] text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap"
              >
                <PhoneOff className="w-4 h-4" />
                <span>Leave Live</span>
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
