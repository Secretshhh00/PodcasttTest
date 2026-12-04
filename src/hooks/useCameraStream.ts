import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraStatus = 'idle' | 'requesting' | 'active' | 'off' | 'error';
export type CameraQualityPreset = 'fullhd' | 'hd' | 'standard';

interface UseCameraStreamOptions {
  autoStart?: boolean;
  audio?: boolean;
  fallbackToVideoOnly?: boolean;
  initialQuality?: CameraQualityPreset;
}

const QUALITY_TARGETS: Record<
  CameraQualityPreset,
  { width: number; height: number; frameRate: number }
> = {
  fullhd: { width: 1920, height: 1080, frameRate: 30 },
  hd: { width: 1280, height: 720, frameRate: 30 },
  standard: { width: 854, height: 480, frameRate: 24 },
};

export function useCameraStream({
  autoStart = true,
  audio = false,
  fallbackToVideoOnly = true,
  initialQuality = 'hd',
}: UseCameraStreamOptions = {}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>(
    autoStart ? 'requesting' : 'off',
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mirrored, setMirrored] = useState(true);
  const [micMuted, setMicMutedState] = useState(false);
  const [hasAudioTrack, setHasAudioTrack] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [qualityPreset, setQualityPresetState] =
    useState<CameraQualityPreset>(initialQuality);
  const [actualResolution, setActualResolution] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const qualityRef = useRef<CameraQualityPreset>(initialQuality);
  qualityRef.current = qualityPreset;

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setStream(null);
    setHasAudioTrack(false);
    setActualResolution(null);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const cams = all.filter((d) => d.kind === 'videoinput');
      setDevices(cams);
      if (cams.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(cams[0].deviceId);
      }
    } catch {
      // Ignore enumerate failure
    }
  }, [selectedDeviceId]);

  const updateResolutionFromStream = useCallback((mediaStream: MediaStream) => {
    const track = mediaStream.getVideoTracks()[0];
    if (!track) {
      setActualResolution(null);
      return;
    }
    try {
      const settings = track.getSettings();
      if (settings.width && settings.height) {
        setActualResolution({
          width: settings.width,
          height: settings.height,
        });
      }
    } catch {
      // Ignore getSettings failure
    }
  }, []);

  const startCamera = useCallback(
    async (
      deviceIdOverride?: string,
      qualityOverride?: CameraQualityPreset,
    ) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setErrorMessage(
          'Browser does not support camera access on this context.',
        );
        return;
      }

      stopTracks();
      setStatus('requesting');
      setErrorMessage(null);

      const targetDeviceId = deviceIdOverride ?? selectedDeviceId;
      const preset = qualityOverride ?? qualityRef.current;
      const target = QUALITY_TARGETS[preset];

      const videoConstraints: MediaTrackConstraints = targetDeviceId
        ? {
            deviceId: { exact: targetDeviceId },
            width: { ideal: target.width },
            height: { ideal: target.height },
            frameRate: { ideal: target.frameRate },
          }
        : {
            facingMode: 'user',
            width: { ideal: target.width },
            height: { ideal: target.height },
            frameRate: { ideal: target.frameRate },
          };

      const audioConstraints: boolean | MediaTrackConstraints = audio
        ? {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          }
        : false;

      const requestMedia = async (
        vConstraints: boolean | MediaTrackConstraints,
      ): Promise<MediaStream> => {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: vConstraints,
            audio: audioConstraints,
          });
        } catch (audioErr) {
          if (audio && fallbackToVideoOnly) {
            return await navigator.mediaDevices.getUserMedia({
              video: vConstraints,
              audio: false,
            });
          }
          throw audioErr;
        }
      };

      try {
        let nextStream: MediaStream;
        try {
          nextStream = await requestMedia(videoConstraints);
        } catch (constraintErr) {
          const errName =
            constraintErr instanceof Error ? constraintErr.name : '';
          if (
            errName === 'OverconstrainedError' ||
            errName === 'NotFoundError' ||
            errName === 'ConstraintNotSatisfiedError'
          ) {
            nextStream = await requestMedia({
              facingMode: 'user',
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }).catch(() => requestMedia(true));
          } else {
            throw constraintErr;
          }
        }

        nextStream.getVideoTracks().forEach((t) => {
          if ('contentHint' in t) {
            try {
              t.contentHint = 'motion';
            } catch {
              // Ignore unsupported contentHint
            }
          }
        });

        nextStream.getAudioTracks().forEach((t) => {
          t.enabled = !micMuted;
        });

        streamRef.current = nextStream;
        setStream(nextStream);
        setHasAudioTrack(nextStream.getAudioTracks().length > 0);
        updateResolutionFromStream(nextStream);

        if (videoRef.current) {
          videoRef.current.srcObject = nextStream;
          await videoRef.current.play().catch(() => undefined);
        }

        setStatus('active');
        await refreshDevices();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to access camera.';
        setStatus('error');
        setErrorMessage(
          message.includes('Permission') || message.includes('NotAllowed')
            ? 'Camera permission blocked. Allow camera access in your browser bar and retry.'
            : 'Camera not detected or currently used by another app.',
        );
      }
    },
    [
      audio,
      fallbackToVideoOnly,
      micMuted,
      refreshDevices,
      selectedDeviceId,
      stopTracks,
      updateResolutionFromStream,
    ],
  );

  const setQualityPreset = useCallback(
    async (nextQuality: CameraQualityPreset) => {
      setQualityPresetState(nextQuality);
      qualityRef.current = nextQuality;
      if (status !== 'active' || !streamRef.current) return;

      const videoTrack = streamRef.current.getVideoTracks()[0];
      const target = QUALITY_TARGETS[nextQuality];
      if (videoTrack?.applyConstraints) {
        try {
          await videoTrack.applyConstraints({
            width: { ideal: target.width },
            height: { ideal: target.height },
            frameRate: { ideal: target.frameRate },
          });
          updateResolutionFromStream(streamRef.current);
          return;
        } catch {
          // Fallback to clean camera restart if applyConstraints is rejected
        }
      }
      await startCamera(undefined, nextQuality);
    },
    [startCamera, status, updateResolutionFromStream],
  );

  const setMicMuted = useCallback((muted: boolean) => {
    setMicMutedState(muted);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
      });
    }
  }, []);

  const toggleMic = useCallback(() => {
    setMicMuted(!micMuted);
  }, [micMuted, setMicMuted]);

  const turnOffCamera = useCallback(() => {
    stopTracks();
    setStatus('off');
  }, [stopTracks]);

  const toggleCamera = useCallback(() => {
    if (status === 'active' || status === 'requesting') {
      turnOffCamera();
    } else {
      startCamera();
    }
  }, [startCamera, status, turnOffCamera]);

  const switchDevice = useCallback(
    (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      if (status === 'active') {
        startCamera(deviceId);
      }
    },
    [startCamera, status],
  );

  // Attach stream whenever videoRef mounts/remounts
  const attachVideoRef = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    setVideoEl(el);
    if (el && streamRef.current) {
      el.srcObject = streamRef.current;
      el.play().catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (autoStart) {
      startCamera();
    }
    return () => {
      stopTracks();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    attachVideoRef,
    videoEl,
    stream,
    status,
    errorMessage,
    mirrored,
    setMirrored,
    micMuted,
    setMicMuted,
    toggleMic,
    hasAudioTrack,
    devices,
    selectedDeviceId,
    switchDevice,
    qualityPreset,
    setQualityPreset,
    actualResolution,
    startCamera,
    turnOffCamera,
    toggleCamera,
  };
}
