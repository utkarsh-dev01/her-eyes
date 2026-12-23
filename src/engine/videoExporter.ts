import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4ArrayBufferTarget } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmArrayBufferTarget } from 'webm-muxer';
import type {
  ExportCapabilities,
  ExportOptions,
  ExportProgress,
  ExportQuality,
  ExportResult,
  SymbolSettings,
  VideoMetadata,
} from '../types/studio';
import { createSymbolRendererContext, renderSymbolFrame } from './symbolRenderer';
import { buildExportFilename, computeExportDimensions } from './videoUtils';

const H264_CODECS = [
  'avc1.640033', // High Profile Level 5.1
  'avc1.64002a', // High Profile Level 4.2
  'avc1.640028', // High Profile Level 4.0
  'avc1.4d002a', // Main Profile Level 4.2
  'avc1.4d001f', // Main Profile Level 3.1
  'avc1.42001f', // Baseline Profile Level 3.1
];

const MEDIA_RECORDER_CANDIDATES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
];

function computeTargetBitrate(
  width: number,
  height: number,
  fps: number,
  quality: ExportQuality
): number {
  const pixelsPerSec = width * height * fps;
  // Symbol typography art has high spatial frequency edges; give generous bitrate for razor-sharp glyphs
  const bpp = quality === 'master' ? 0.28 : quality === 'high' ? 0.18 : 0.11;
  return Math.max(2_000_000, Math.min(28_000_000, Math.round(pixelsPerSec * bpp)));
}

async function findSupportedH264Config(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;

  for (const codec of H264_CODECS) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
      hardwareAcceleration: 'prefer-hardware',
    };
    try {
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported) {
        return config;
      }
      // Retry without hardware preference
      const swConfig: VideoEncoderConfig = { ...config, hardwareAcceleration: 'no-preference' };
      const swSupport = await VideoEncoder.isConfigSupported(swConfig);
      if (swSupport.supported) {
        return swConfig;
      }
    } catch {
      // Try next profile
    }
  }
  return null;
}

async function findSupportedWebmConfig(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<{ config: VideoEncoderConfig; muxerCodec: 'V_VP9' | 'V_VP8' } | null> {
  if (typeof VideoEncoder === 'undefined') return null;

  const candidates: Array<{ codec: string; muxerCodec: 'V_VP9' | 'V_VP8' }> = [
    { codec: 'vp09.00.10.08', muxerCodec: 'V_VP9' },
    { codec: 'vp8', muxerCodec: 'V_VP8' },
  ];

  for (const cand of candidates) {
    const config: VideoEncoderConfig = {
      codec: cand.codec,
      width,
      height,
      bitrate,
      framerate: fps,
    };
    try {
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported) {
        return { config, muxerCodec: cand.muxerCodec };
      }
    } catch {
      // Try next codec
    }
  }
  return null;
}

export async function detectExportCapabilities(): Promise<ExportCapabilities> {
  const webCodecsSupported =
    typeof window !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined';

  let h264Mp4Supported = false;
  let vp9WebmSupported = false;
  let vp8WebmSupported = false;

  if (webCodecsSupported) {
    const h264 = await findSupportedH264Config(1280, 720, 24, 6_000_000);
    h264Mp4Supported = Boolean(h264);

    try {
      const vp9 = await VideoEncoder.isConfigSupported({
        codec: 'vp09.00.10.08',
        width: 1280,
        height: 720,
        bitrate: 6_000_000,
        framerate: 24,
      });
      vp9WebmSupported = Boolean(vp9.supported);
    } catch {
      vp9WebmSupported = false;
    }

    try {
      const vp8 = await VideoEncoder.isConfigSupported({
        codec: 'vp8',
        width: 1280,
        height: 720,
        bitrate: 6_000_000,
        framerate: 24,
      });
      vp8WebmSupported = Boolean(vp8.supported);
    } catch {
      vp8WebmSupported = false;
    }
  }

  const mediaRecorderSupported = typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined';
  const mediaRecorderMimeTypes = mediaRecorderSupported
    ? MEDIA_RECORDER_CANDIDATES.filter((m) => {
        try {
          return MediaRecorder.isTypeSupported(m);
        } catch {
          return false;
        }
      })
    : [];

  let preferredEngine: ExportCapabilities['preferredEngine'] = 'unsupported';
  if (h264Mp4Supported) preferredEngine = 'webcodecs-mp4';
  else if (vp9WebmSupported || vp8WebmSupported) preferredEngine = 'webcodecs-webm';
  else if (mediaRecorderSupported) preferredEngine = 'mediarecorder';

  return {
    webCodecsSupported,
    h264Mp4Supported,
    vp9WebmSupported,
    vp8WebmSupported,
    mediaRecorderSupported,
    mediaRecorderMimeTypes,
    preferredEngine,
  };
}

function loadIsolatedVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;

    const cleanup = () => {
      video.removeEventListener('loadeddata', onLoaded);
      video.removeEventListener('error', onError);
    };

    const onLoaded = () => {
      cleanup();
      resolve(video);
    };

    const onError = () => {
      cleanup();
      reject(new Error('Failed to load source video for encoding.'));
    };

    video.addEventListener('loadeddata', onLoaded);
    video.addEventListener('error', onError);
    video.load();
  });
}

function seekVideoFrame(video: HTMLVideoElement, targetTime: number): Promise<void> {
  const clamped = Math.max(0, Math.min(Math.max(0, video.duration - 0.004), targetTime));

  if (Math.abs(video.currentTime - clamped) < 0.001 && video.readyState >= 2) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve(); // Continue gracefully instead of stalling export
      }
    }, 2500);

    const onSeeked = () => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve();
      }
    };

    const onError = () => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Video decoding failed while seeking a frame.'));
      }
    };

    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };

    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    video.currentTime = clamped;
  });
}

function checkAbort(signal: AbortSignal) {
  if (signal.aborted) {
    throw new DOMException('Export cancelled.', 'AbortError');
  }
}

async function encodeWithWebCodecs(
  video: HTMLVideoElement,
  metadata: VideoMetadata,
  settings: SymbolSettings,
  options: ExportOptions,
  width: number,
  height: number,
  bitrate: number,
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal
): Promise<ExportResult> {
  const startTime = performance.now();
  const fps = Math.max(12, Math.min(60, Math.round(options.fps)));
  const speed = options.respectSpeed ? settings.speed : 1.0;
  const outputDuration = Math.max(0.1, metadata.duration / speed);
  const totalFrames = Math.max(1, Math.round(outputDuration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);
  const keyFrameInterval = Math.max(1, Math.round(fps * 2));

  let useMp4 = options.container === 'mp4';
  let h264Config: VideoEncoderConfig | null = null;
  let webmConfig: { config: VideoEncoderConfig; muxerCodec: 'V_VP9' | 'V_VP8' } | null = null;

  if (useMp4) {
    h264Config = await findSupportedH264Config(width, height, fps, bitrate);
    if (!h264Config) {
      useMp4 = false;
    }
  }

  if (!useMp4) {
    webmConfig = await findSupportedWebmConfig(width, height, fps, bitrate);
    if (!webmConfig) {
      throw new Error('No supported WebCodecs encoder profile found for this resolution.');
    }
  }

  const engineLabel = useMp4
    ? 'WebCodecs · H.264 MP4'
    : `WebCodecs · ${webmConfig!.muxerCodec === 'V_VP9' ? 'VP9' : 'VP8'} WebM`;

  const mp4Target = useMp4 ? new Mp4ArrayBufferTarget() : null;
  const mp4Muxer = useMp4
    ? new Mp4Muxer({
        target: mp4Target!,
        video: {
          codec: 'avc',
          width,
          height,
        },
        fastStart: 'in-memory',
      })
    : null;

  const webmTarget = !useMp4 ? new WebmArrayBufferTarget() : null;
  const webmMuxer = !useMp4
    ? new WebmMuxer({
        target: webmTarget!,
        video: {
          codec: webmConfig!.muxerCodec,
          width,
          height,
          frameRate: fps,
        },
      })
    : null;

  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (mp4Muxer) mp4Muxer.addVideoChunk(chunk, meta);
      else if (webmMuxer) webmMuxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  const activeConfig = useMp4 ? h264Config! : webmConfig!.config;
  encoder.configure(activeConfig);

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = width;
  exportCanvas.height = height;
  const exportCtx = exportCanvas.getContext('2d', { alpha: false });
  if (!exportCtx) {
    encoder.close();
    throw new Error('Could not create export canvas context.');
  }
  const rendererCtx = createSymbolRendererContext();

  try {
    for (let i = 0; i < totalFrames; i++) {
      checkAbort(signal);
      if (encoderError) throw encoderError;

      const sourceTime = (i / fps) * speed;
      await seekVideoFrame(video, sourceTime);
      checkAbort(signal);

      renderSymbolFrame(
        video,
        video.videoWidth || metadata.width,
        video.videoHeight || metadata.height,
        exportCanvas,
        exportCtx,
        settings,
        rendererCtx
      );

      const frame = new VideoFrame(exportCanvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });

      // Backpressure so memory remains bounded on long clips
      while (encoder.encodeQueueSize > 8) {
        checkAbort(signal);
        await new Promise((r) => setTimeout(r, 8));
      }

      const isKeyFrame = i % keyFrameInterval === 0;
      encoder.encode(frame, { keyFrame: isKeyFrame });
      frame.close();

      onProgress({
        phase: 'encoding',
        currentFrame: i + 1,
        totalFrames,
        percent: Math.round(((i + 1) / totalFrames) * 95),
        elapsedMs: performance.now() - startTime,
        engineLabel,
      });
    }

    onProgress({
      phase: 'finalizing',
      currentFrame: totalFrames,
      totalFrames,
      percent: 98,
      elapsedMs: performance.now() - startTime,
      engineLabel,
    });

    await encoder.flush();
    if (encoderError) throw encoderError;

    let blob: Blob;
    let ext: 'mp4' | 'webm';
    let mimeType: string;

    if (mp4Muxer && mp4Target) {
      mp4Muxer.finalize();
      ext = 'mp4';
      mimeType = 'video/mp4';
      blob = new Blob([mp4Target.buffer], { type: mimeType });
    } else {
      webmMuxer!.finalize();
      ext = 'webm';
      mimeType = 'video/webm';
      blob = new Blob([webmTarget!.buffer], { type: mimeType });
    }

    return {
      blob,
      filename: buildExportFilename(metadata.name, ext),
      mimeType,
      width,
      height,
      fps,
      durationSec: outputDuration,
      totalFrames,
      engineLabel,
    };
  } finally {
    if (encoder.state !== 'closed') {
      encoder.close();
    }
  }
}

async function encodeWithMediaRecorder(
  video: HTMLVideoElement,
  metadata: VideoMetadata,
  settings: SymbolSettings,
  options: ExportOptions,
  width: number,
  height: number,
  bitrate: number,
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal
): Promise<ExportResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser does not support WebCodecs or MediaRecorder video export.');
  }

  const startTime = performance.now();
  const fps = Math.max(12, Math.min(60, Math.round(options.fps)));
  const speed = options.respectSpeed ? settings.speed : 1.0;
  const outputDuration = Math.max(0.1, metadata.duration / speed);
  const totalFrames = Math.max(1, Math.round(outputDuration * fps));

  const mimeType =
    MEDIA_RECORDER_CANDIDATES.find((m) => {
      try {
        return MediaRecorder.isTypeSupported(m);
      } catch {
        return false;
      }
    }) || '';

  const isMp4 = mimeType.includes('mp4');
  const ext: 'mp4' | 'webm' = isMp4 ? 'mp4' : 'webm';
  const engineLabel = `MediaRecorder Fallback · ${isMp4 ? 'MP4' : 'WebM'}`;

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = width;
  exportCanvas.height = height;
  const exportCtx = exportCanvas.getContext('2d', { alpha: false });
  if (!exportCtx) {
    throw new Error('Could not initialize export canvas.');
  }
  const rendererCtx = createSymbolRendererContext();

  await seekVideoFrame(video, 0);
  renderSymbolFrame(
    video,
    video.videoWidth || metadata.width,
    video.videoHeight || metadata.height,
    exportCanvas,
    exportCtx,
    settings,
    rendererCtx
  );

  const stream = exportCanvas.captureStream(fps);
  const recorderOptions: MediaRecorderOptions = { videoBitsPerSecond: bitrate };
  if (mimeType) recorderOptions.mimeType = mimeType;

  const recorder = new MediaRecorder(stream, recorderOptions);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  video.playbackRate = speed;

  return new Promise<ExportResult>((resolve, reject) => {
    let rafId = 0;
    let finished = false;

    const cleanup = () => {
      window.cancelAnimationFrame(rafId);
      video.pause();
      stream.getTracks().forEach((t) => t.stop());
      signal.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (finished) return;
      finished = true;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanup();
      reject(new DOMException('Export cancelled.', 'AbortError'));
    };

    signal.addEventListener('abort', onAbort);

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('MediaRecorder encountered an error while recording the symbol video.'));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      const finalMime = mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: finalMime });
      if (blob.size === 0) {
        reject(new Error('Recorded video output was empty.'));
        return;
      }
      resolve({
        blob,
        filename: buildExportFilename(metadata.name, ext),
        mimeType: finalMime,
        width,
        height,
        fps,
        durationSec: outputDuration,
        totalFrames,
        engineLabel,
      });
    };

    const drawLoop = () => {
      if (finished) return;
      renderSymbolFrame(
        video,
        video.videoWidth || metadata.width,
        video.videoHeight || metadata.height,
        exportCanvas,
        exportCtx,
        settings,
        rendererCtx
      );

      const progressRatio = Math.min(1, video.currentTime / Math.max(0.05, metadata.duration));
      onProgress({
        phase: progressRatio >= 1 ? 'finalizing' : 'encoding',
        currentFrame: Math.min(totalFrames, Math.round(progressRatio * totalFrames)),
        totalFrames,
        percent: Math.min(98, Math.round(progressRatio * 96)),
        elapsedMs: performance.now() - startTime,
        engineLabel,
      });

      if (video.ended || video.currentTime >= metadata.duration - 0.02) {
        if (recorder.state === 'recording') {
          recorder.stop();
        }
        return;
      }
      rafId = window.requestAnimationFrame(drawLoop);
    };

    video.onended = () => {
      if (!finished && recorder.state === 'recording') {
        recorder.stop();
      }
    };

    recorder.start(100);
    video
      .play()
      .then(() => {
        rafId = window.requestAnimationFrame(drawLoop);
      })
      .catch((err) => {
        if (!finished) {
          finished = true;
          cleanup();
          reject(err instanceof Error ? err : new Error('Could not play video for fallback export.'));
        }
      });
  });
}

export async function exportSymbolVideo(
  metadata: VideoMetadata,
  settings: SymbolSettings,
  options: ExportOptions,
  capabilities: ExportCapabilities,
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal
): Promise<ExportResult> {
  const { width, height } = computeExportDimensions(
    metadata.width,
    metadata.height,
    options.resolution
  );
  const bitrate = computeTargetBitrate(width, height, options.fps, options.quality);

  onProgress({
    phase: 'preparing',
    currentFrame: 0,
    totalFrames: Math.max(1, Math.round((metadata.duration / (options.respectSpeed ? settings.speed : 1)) * options.fps)),
    percent: 0,
    elapsedMs: 0,
    engineLabel: 'Initializing encoder',
  });

  const isolatedVideo = await loadIsolatedVideo(metadata.url);

  try {
    checkAbort(signal);

    if (capabilities.webCodecsSupported && (capabilities.h264Mp4Supported || capabilities.vp9WebmSupported || capabilities.vp8WebmSupported)) {
      try {
        return await encodeWithWebCodecs(
          isolatedVideo,
          metadata,
          settings,
          options,
          width,
          height,
          bitrate,
          onProgress,
          signal
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        // Gracefully fall back to MediaRecorder if WebCodecs fails at runtime
        if (capabilities.mediaRecorderSupported) {
          return await encodeWithMediaRecorder(
            isolatedVideo,
            metadata,
            settings,
            options,
            width,
            height,
            bitrate,
            onProgress,
            signal
          );
        }
        throw err;
      }
    }

    return await encodeWithMediaRecorder(
      isolatedVideo,
      metadata,
      settings,
      options,
      width,
      height,
      bitrate,
      onProgress,
      signal
    );
  } finally {
    isolatedVideo.pause();
    isolatedVideo.removeAttribute('src');
    isolatedVideo.load();
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
