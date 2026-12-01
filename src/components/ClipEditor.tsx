import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ChangeEvent } from "react";
import {
  Clapperboard,
  Clock3,
  Download,
  Film,
  ImagePlus,
  Info,
  LoaderCircle,
  Music2,
  Pause,
  Play,
  ShieldCheck,
  Scissors,
  Trash2,
  Type,
  Upload,
  Volume2,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";

type EditorPanel = "clip" | "text" | "audio" | "brand";
type OutputFormat = "portrait" | "landscape" | "square";
type CaptionPosition = "top" | "center" | "bottom";

const outputFormats: Record<OutputFormat, { label: string; ratio: string; width: number; height: number }> = {
  portrait: { label: "9:16", ratio: "9 / 16", width: 1080, height: 1920 },
  landscape: { label: "16:9", ratio: "16 / 9", width: 1920, height: 1080 },
  square: { label: "1:1", ratio: "1 / 1", width: 1080, height: 1080 },
};

const editorPanels: { id: EditorPanel; label: string; icon: typeof Scissors }[] = [
  { id: "clip", label: "Clip", icon: Scissors },
  { id: "text", label: "Text", icon: Type },
  { id: "audio", label: "Audio", icon: Music2 },
  { id: "brand", label: "Logo", icon: ImagePlus },
];

function formatTime(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainder = safeSeconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function makeExportName(filename: string | undefined) {
  const baseName = filename?.replace(/\.[^.]+$/, "").trim() || "short-video";
  return `${baseName}-clip.webm`;
}

export function ClipEditor() {
  const [activePanel, setActivePanel] = useState<EditorPanel>("clip");
  const [outputFormat, setOutputFormat] = useState<OutputFormat>("portrait");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [musicUrl, setMusicUrl] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [clipStart, setClipStart] = useState(0);
  const [clipEnd, setClipEnd] = useState(0);
  const [caption, setCaption] = useState("");
  const [captionPosition, setCaptionPosition] = useState<CaptionPosition>("bottom");
  const [captionScale, setCaptionScale] = useState(6);
  const [musicVolume, setMusicVolume] = useState(72);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState("");

  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const musicInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const audioGraphRef = useRef<{
    context: AudioContext;
    destination: MediaStreamAudioDestinationNode;
    musicSource: MediaElementAudioSourceNode | null;
  } | null>(null);

  useEffect(() => {
    if (!videoUrl) return;
    const url = videoUrl;
    return () => URL.revokeObjectURL(url);
  }, [videoUrl]);

  useEffect(() => {
    if (!musicUrl) return;
    const url = musicUrl;
    return () => URL.revokeObjectURL(url);
  }, [musicUrl]);

  useEffect(() => {
    if (!logoUrl) return;
    const url = logoUrl;
    return () => URL.revokeObjectURL(url);
  }, [logoUrl]);

  useEffect(() => {
    return () => {
      const graph = audioGraphRef.current;
      if (graph) void graph.context.close();
    };
  }, []);

  const loadVideo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      setExportMessage("Choose a video file to start editing.");
      return;
    }
    setVideoFile(file);
    setVideoUrl(URL.createObjectURL(file));
    setThumbnail(null);
    setDuration(0);
    setCurrentTime(0);
    setClipStart(0);
    setClipEnd(0);
    setExportMessage("");
  };

  const loadMusic = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      setExportMessage("Choose an audio file for your background music.");
      return;
    }
    setMusicFile(file);
    setMusicUrl(URL.createObjectURL(file));
    setExportMessage("");
  };

  const loadLogo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setExportMessage("Choose an image file for your logo.");
      return;
    }
    setLogoFile(file);
    setLogoUrl(URL.createObjectURL(file));
    setExportMessage("");
  };

  const handleMetadata = () => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    setDuration(video.duration);
    setClipStart(0);
    setClipEnd(video.duration);
    setCurrentTime(0);
  };

  const handleLoadedData = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = 168;
    canvas.height = Math.max(64, Math.round((168 * video.videoHeight) / video.videoWidth));
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    setThumbnail(canvas.toDataURL("image/jpeg", 0.75));
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);
    const music = musicRef.current;
    if (music && !music.paused) {
      const musicTime = Math.max(0, video.currentTime - clipStart);
      if (Math.abs(music.currentTime - musicTime) > 0.5) music.currentTime = musicTime;
    }
    if (video.currentTime >= clipEnd && !video.paused) {
      video.pause();
      if (music) music.pause();
      setIsPlaying(false);
    }
  };

  const moveClipStart = (rawValue: number) => {
    const upperBound = Math.max(0, clipEnd - 0.1);
    const nextValue = Math.min(upperBound, Math.max(0, Number.isFinite(rawValue) ? rawValue : 0));
    setClipStart(nextValue);
    if (videoRef.current && videoRef.current.currentTime < nextValue) {
      videoRef.current.currentTime = nextValue;
      setCurrentTime(nextValue);
    }
  };

  const moveClipEnd = (rawValue: number) => {
    const lowerBound = clipStart + 0.1;
    const nextValue = Math.max(lowerBound, Math.min(duration, Number.isFinite(rawValue) ? rawValue : duration));
    setClipEnd(nextValue);
    if (videoRef.current && videoRef.current.currentTime > nextValue) {
      videoRef.current.currentTime = nextValue;
      setCurrentTime(nextValue);
    }
  };

  const movePlayhead = (values: number[]) => {
    const nextValue = values[0];
    const video = videoRef.current;
    if (typeof nextValue !== "number" || !video) return;
    video.currentTime = nextValue;
    setCurrentTime(nextValue);
  };

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    if (!video.paused) {
      video.pause();
      musicRef.current?.pause();
      return;
    }
    if (video.currentTime < clipStart || video.currentTime >= clipEnd) video.currentTime = clipStart;
    const music = musicRef.current;
    if (music && musicUrl) {
      music.volume = musicVolume / 100;
      music.currentTime = Math.max(0, video.currentTime - clipStart);
    }
    try {
      await video.play();
      if (music && musicUrl) await music.play();
    } catch {
      setExportMessage("This video could not be played in the browser. Try a different file.");
    }
  };

  const getAudioDestination = async () => {
    const video = videoRef.current;
    if (!video || typeof window.AudioContext === "undefined") return null;
    try {
      let graph = audioGraphRef.current;
      if (!graph) {
        const context = new window.AudioContext();
        const destination = context.createMediaStreamDestination();
        const videoSource = context.createMediaElementSource(video);
        videoSource.connect(context.destination);
        videoSource.connect(destination);
        graph = { context, destination, musicSource: null };
        audioGraphRef.current = graph;
      }
      const music = musicRef.current;
      if (music && !graph.musicSource) {
        const musicSource = graph.context.createMediaElementSource(music);
        musicSource.connect(graph.context.destination);
        musicSource.connect(graph.destination);
        graph.musicSource = musicSource;
      }
      await graph.context.resume();
      return graph.destination;
    } catch {
      return null;
    }
  };

  const handleExport = async () => {
    const video = videoRef.current;
    if (!video || !videoUrl || duration <= 0) {
      setExportMessage("Add a local video before exporting your clip.");
      return;
    }
    if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
      setExportMessage("Video export is not supported in this browser. Try the latest Chrome or Edge.");
      return;
    }

    setIsExporting(true);
    setExportMessage("");
    let activeRecorder: MediaRecorder | null = null;
    let animationFrame: number | null = null;
    let recordingStream: MediaStream | null = null;
    let stopAtEnd: (() => void) | null = null;

    try {
      const format = outputFormats[outputFormat];
      const canvas = document.createElement("canvas");
      canvas.width = format.width;
      canvas.height = format.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser could not prepare the video export.");

      let logoImage: HTMLImageElement | null = null;
      if (logoUrl) {
        logoImage = new Image();
        logoImage.src = logoUrl;
        if (!logoImage.complete) {
          await new Promise<void>((resolve, reject) => {
            if (!logoImage) return reject(new Error("Logo could not be loaded."));
            logoImage.onload = () => resolve();
            logoImage.onerror = () => reject(new Error("Logo could not be loaded."));
          });
        }
      }

      const seekToStart = () =>
        new Promise<void>((resolve) => {
          if (Math.abs(video.currentTime - clipStart) < 0.02) {
            resolve();
            return;
          }
          video.addEventListener("seeked", () => resolve(), { once: true });
          video.currentTime = clipStart;
        });
      await seekToStart();

      const drawFrame = () => {
        const sourceWidth = video.videoWidth;
        const sourceHeight = video.videoHeight;
        if (sourceWidth === 0 || sourceHeight === 0) return;

        const sourceRatio = sourceWidth / sourceHeight;
        const targetRatio = canvas.width / canvas.height;
        let cropX = 0;
        let cropY = 0;
        let cropWidth = sourceWidth;
        let cropHeight = sourceHeight;
        if (sourceRatio > targetRatio) {
          cropWidth = sourceHeight * targetRatio;
          cropX = (sourceWidth - cropWidth) / 2;
        } else {
          cropHeight = sourceWidth / targetRatio;
          cropY = (sourceHeight - cropHeight) / 2;
        }
        context.drawImage(video, cropX, cropY, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);

        if (caption.trim()) {
          const fontSize = (canvas.width * captionScale) / 100;
          const lineHeight = fontSize * 1.2;
          const maxWidth = canvas.width * 0.84;
          const words = caption.trim().split(/\s+/);
          const lines: string[] = [];
          let line = "";
          context.font = `700 ${fontSize}px Manrope, sans-serif`;
          words.forEach((word) => {
            const candidate = line ? `${line} ${word}` : word;
            if (line && context.measureText(candidate).width > maxWidth) {
              lines.push(line);
              line = word;
            } else {
              line = candidate;
            }
          });
          if (line) lines.push(line);
          const totalHeight = lines.length * lineHeight;
          const firstLineY =
            captionPosition === "top"
              ? canvas.height * 0.13
              : captionPosition === "center"
                ? (canvas.height - totalHeight) / 2 + lineHeight / 2
                : canvas.height * 0.86 - totalHeight + lineHeight / 2;
          const theme = getComputedStyle(document.documentElement);
          context.textAlign = "center";
          context.textBaseline = "middle";
          context.lineJoin = "round";
          context.lineWidth = Math.max(3, fontSize * 0.12);
          context.strokeStyle = theme.getPropertyValue("--preview-outline").trim();
          context.fillStyle = theme.getPropertyValue("--preview-overlay").trim();
          lines.forEach((textLine, index) => {
            const y = firstLineY + index * lineHeight;
            context.strokeText(textLine, canvas.width / 2, y, maxWidth);
            context.fillText(textLine, canvas.width / 2, y, maxWidth);
          });
        }

        if (logoImage?.complete && logoImage.naturalWidth > 0) {
          const logoWidth = canvas.width * 0.18;
          const logoHeight = logoWidth * (logoImage.naturalHeight / logoImage.naturalWidth);
          const margin = canvas.width * 0.055;
          const safeLogoHeight = Math.min(logoHeight, canvas.height * 0.15);
          const safeLogoWidth = safeLogoHeight * (logoImage.naturalWidth / logoImage.naturalHeight);
          context.drawImage(logoImage, canvas.width - safeLogoWidth - margin, margin, safeLogoWidth, safeLogoHeight);
        }
      };

      drawFrame();
      recordingStream = canvas.captureStream(30);
      const audioDestination = await getAudioDestination();
      audioDestination?.stream.getAudioTracks().forEach((track) => recordingStream?.addTrack(track));
      const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((candidate) =>
        MediaRecorder.isTypeSupported(candidate),
      );
      const recorderOptions: MediaRecorderOptions | undefined = mimeType ? { mimeType } : undefined;

      const recordingPromise = new Promise<Blob>((resolve, reject) => {
        const recorder = new MediaRecorder(recordingStream as MediaStream, recorderOptions);
        activeRecorder = recorder;
        const chunks: Blob[] = [];
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        recorder.onerror = () => reject(new Error("The video export stopped unexpectedly."));
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
        recorder.start(250);

        const paint = () => {
          drawFrame();
          animationFrame = window.requestAnimationFrame(paint);
        };
        paint();
        stopAtEnd = () => {
          if (video.currentTime >= clipEnd && recorder.state === "recording") {
            video.pause();
            musicRef.current?.pause();
            recorder.stop();
          }
        };
        video.addEventListener("timeupdate", stopAtEnd);
      });

      const music = musicRef.current;
      if (music && musicUrl) {
        music.volume = musicVolume / 100;
        music.currentTime = 0;
      }
      try {
        await video.play();
        if (music && musicUrl) await music.play();
      } catch {
        if (activeRecorder?.state === "recording") activeRecorder.stop();
        await recordingPromise;
        throw new Error("Playback could not start. Try previewing the video before exporting.");
      }

      const blob = await recordingPromise;
      if (blob.size === 0) throw new Error("The clip could not be exported. Try a different video.");
      const downloadUrl = URL.createObjectURL(blob);
      const downloadLink = document.createElement("a");
      downloadLink.href = downloadUrl;
      downloadLink.download = makeExportName(videoFile?.name);
      downloadLink.click();
      URL.revokeObjectURL(downloadUrl);
      setExportMessage("Your edited clip has been downloaded as a WebM video.");
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : "The clip could not be exported.");
    } finally {
      if (stopAtEnd) video.removeEventListener("timeupdate", stopAtEnd);
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
      if (activeRecorder?.state === "recording") activeRecorder.stop();
      if (recordingStream) recordingStream.getTracks().forEach((track) => track.stop());
      video.pause();
      if (musicRef.current) musicRef.current.pause();
      setIsPlaying(false);
      setIsExporting(false);
    }
  };

  const startPercent = duration > 0 ? (clipStart / duration) * 100 : 0;
  const clipWidthPercent = duration > 0 ? ((clipEnd - clipStart) / duration) * 100 : 100;
  const playheadPercent = duration > 0 ? (currentTime / duration) * 100 : 0;
  const previewStyle = { "--preview-ratio": outputFormats[outputFormat].ratio } as CSSProperties;

  return (
    <div className="studio-app">
      <header className="studio-header">
        <div className="brand-lockup" aria-label="Framecut home">
          <span className="brand-mark"><Clapperboard aria-hidden="true" /></span>
          <span className="brand-name">Framecut</span>
          <span className="brand-divider" />
          <span className="project-name">{videoFile?.name ?? "Untitled clip"}</span>
        </div>
        <div className="header-actions">
          <div className="device-status"><ShieldCheck aria-hidden="true" /><span>ON DEVICE</span></div>
          <Button className="export-button" onClick={handleExport} disabled={isExporting || !videoUrl}>
            {isExporting ? <LoaderCircle className="spin-icon" aria-hidden="true" /> : <Download aria-hidden="true" />}
            <span>{isExporting ? "Exporting" : "Export clip"}</span>
          </Button>
        </div>
      </header>

      <main className="editor-layout">
        <section className="preview-column" aria-label="Video preview">
          <div className="preview-topline">
            <div className="preview-title">
              <span className="live-dot" />
              <span>PREVIEW</span>
              {videoFile && <span className="preview-filename">{videoFile.name}</span>}
            </div>
            <div className="canvas-picker">
              <span className="canvas-label">FORMAT</span>
              <Select value={outputFormat} onValueChange={(value) => setOutputFormat(value as OutputFormat)}>
                <SelectTrigger aria-label="Output format" className="format-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="portrait">9:16 · Portrait</SelectItem>
                  <SelectItem value="landscape">16:9 · Landscape</SelectItem>
                  <SelectItem value="square">1:1 · Square</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="preview-stage">
            <div className="preview-window" style={previewStyle}>
              <video
                ref={videoRef}
                src={videoUrl ?? undefined}
                className={`preview-video${videoUrl ? "" : " preview-video--empty"}`}
                playsInline
                preload="metadata"
                onLoadedMetadata={handleMetadata}
                onLoadedData={handleLoadedData}
                onTimeUpdate={handleTimeUpdate}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
              />
              {videoUrl && caption.trim() && (
                <div className={`preview-caption preview-caption--${captionPosition}`} style={{ "--caption-scale": captionScale } as CSSProperties}>
                  {caption}
                </div>
              )}
              {videoUrl && logoUrl && <img className="preview-logo" src={logoUrl} alt="Logo overlay preview" />}
              {!videoUrl && (
                <div className="empty-preview">
                  <div className="empty-preview-mark"><Film aria-hidden="true" /></div>
                  <p className="empty-preview-title">Make a moment shorter.</p>
                  <p className="empty-preview-copy">Bring in a video from your device to begin.</p>
                  <Button className="upload-primary" onClick={() => videoInputRef.current?.click()}>
                    <Upload aria-hidden="true" /> Choose a video
                  </Button>
                  <span className="file-hint">MP4 · MOV · WEBM</span>
                </div>
              )}
            </div>
          </div>

          <div className="transport-bar">
            <div className="transport-time"><span>{formatTime(currentTime)}</span><span className="time-slash">/</span><span>{formatTime(duration)}</span></div>
            <Button
              variant="ghost"
              size="icon"
              className="play-button"
              onClick={togglePlayback}
              disabled={!videoUrl}
              aria-label={isPlaying ? "Pause video" : "Play video"}
              title={isPlaying ? "Pause video" : "Play video"}
            >
              {isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            </Button>
            <div className="transport-end"><Clock3 aria-hidden="true" /><span>{formatTime(Math.max(0, clipEnd - clipStart))}</span><span>selected</span></div>
          </div>
        </section>

        <aside className="inspector" aria-label="Editing tools">
          <div className="tool-tabs" role="tablist" aria-label="Edit tools">
            {editorPanels.map(({ id, label, icon: Icon }) => (
              <Button
                key={id}
                variant="ghost"
                className={`tool-tab${activePanel === id ? " tool-tab--active" : ""}`}
                role="tab"
                aria-selected={activePanel === id}
                onClick={() => setActivePanel(id)}
              >
                <Icon aria-hidden="true" />
                <span>{label}</span>
              </Button>
            ))}
          </div>

          <div className="inspector-content">
            {activePanel === "clip" && (
              <div className="tool-panel" role="tabpanel">
                <div className="panel-heading"><div><span className="eyebrow">SOURCE</span><h2>Clip settings</h2></div></div>
                <div className="panel-section">
                  <div className="section-label-row"><label className="field-label">Canvas format</label><span className="quiet-detail">Output</span></div>
                  <div className="format-grid">
                    {(Object.keys(outputFormats) as OutputFormat[]).map((format) => (
                      <Button
                        key={format}
                        variant="ghost"
                        className={`format-choice${outputFormat === format ? " format-choice--active" : ""}`}
                        aria-pressed={outputFormat === format}
                        onClick={() => setOutputFormat(format)}
                      >
                        <span className={`format-glyph format-glyph--${format}`} />
                        <span>{outputFormats[format].label}</span>
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="panel-section trim-section">
                  <div className="section-label-row"><span className="field-label">Trim range</span><span className="quiet-detail">Seconds</span></div>
                  <div className="time-fields">
                    <label className="time-field"><span>IN</span><Input type="number" min="0" max={Math.max(0, clipEnd - 0.1)} step="0.1" value={clipStart.toFixed(1)} disabled={!videoUrl} onChange={(event) => moveClipStart(Number(event.currentTarget.value))} aria-label="Clip start in seconds" /></label>
                    <span className="time-field-dash">—</span>
                    <label className="time-field"><span>OUT</span><Input type="number" min={clipStart + 0.1} max={duration} step="0.1" value={clipEnd.toFixed(1)} disabled={!videoUrl} onChange={(event) => moveClipEnd(Number(event.currentTarget.value))} aria-label="Clip end in seconds" /></label>
                  </div>
                  <p className="field-footnote">The selected range exports as one clip.</p>
                </div>

                <div className="panel-section source-section">
                  {videoFile ? (
                    <div className="asset-row">
                      <div className="asset-icon"><Film aria-hidden="true" /></div>
                      <div className="asset-copy"><strong>{videoFile.name}</strong><span>{formatFileSize(videoFile.size)} · {formatTime(duration)}</span></div>
                      <Button variant="ghost" size="icon" className="small-icon-button" onClick={() => videoInputRef.current?.click()} aria-label="Replace video" title="Replace video"><Upload aria-hidden="true" /></Button>
                    </div>
                  ) : (
                    <Button variant="outline" className="source-upload" onClick={() => videoInputRef.current?.click()}><Upload aria-hidden="true" />Add a video</Button>
                  )}
                </div>

                <div className="platform-note"><Info aria-hidden="true" /><p>Platform imports and direct publishing need each service’s official account connection.</p></div>
              </div>
            )}

            {activePanel === "text" && (
              <div className="tool-panel" role="tabpanel">
                <div className="panel-heading"><div><span className="eyebrow">OVERLAY</span><h2>Text on video</h2></div></div>
                <div className="panel-section">
                  <label className="field-label" htmlFor="caption-input">Caption</label>
                  <Input id="caption-input" value={caption} maxLength={70} placeholder="Add a short title" onChange={(event) => setCaption(event.currentTarget.value)} />
                  <div className="input-meta"><span>Up to 70 characters</span><span>{caption.length}/70</span></div>
                </div>
                <div className="panel-section">
                  <div className="section-label-row"><span className="field-label">Position</span></div>
                  <div className="position-switch" role="group" aria-label="Caption position">
                    {(["top", "center", "bottom"] as CaptionPosition[]).map((position) => (
                      <Button key={position} variant="ghost" className={captionPosition === position ? "position-choice position-choice--active" : "position-choice"} aria-pressed={captionPosition === position} onClick={() => setCaptionPosition(position)}>{position}</Button>
                    ))}
                  </div>
                </div>
                <div className="panel-section">
                  <div className="section-label-row"><span className="field-label">Text size</span><span className="quiet-detail">{captionScale}%</span></div>
                  <Slider value={[captionScale]} min={3} max={10} step={0.5} onValueChange={(values) => { const value = values[0]; if (typeof value === "number") setCaptionScale(value); }} aria-label="Text size" />
                </div>
                <div className="layer-preview"><Type aria-hidden="true" /><span>{caption.trim() || "Caption layer"}</span><span className="layer-tag">TEXT</span></div>
              </div>
            )}

            {activePanel === "audio" && (
              <div className="tool-panel" role="tabpanel">
                <div className="panel-heading"><div><span className="eyebrow">SOUND</span><h2>Background music</h2></div></div>
                <div className="panel-section">
                  <label className="field-label">Audio track</label>
                  {musicFile ? (
                    <div className="asset-row music-asset">
                      <div className="asset-icon asset-icon--warm"><Music2 aria-hidden="true" /></div>
                      <div className="asset-copy"><strong>{musicFile.name}</strong><span>{formatFileSize(musicFile.size)}</span></div>
                      <Button variant="ghost" size="icon" className="small-icon-button" onClick={() => { setMusicFile(null); setMusicUrl(null); }} aria-label="Remove music" title="Remove music"><X aria-hidden="true" /></Button>
                    </div>
                  ) : (
                    <Button variant="outline" className="source-upload" onClick={() => musicInputRef.current?.click()}><Music2 aria-hidden="true" />Choose a music file</Button>
                  )}
                  <p className="field-footnote">Audio files stored on this device can be mixed into your export.</p>
                </div>
                {musicUrl && (
                  <div className="panel-section">
                    <div className="section-label-row"><span className="field-label"><Volume2 aria-hidden="true" /> Music volume</span><span className="quiet-detail">{musicVolume}%</span></div>
                    <Slider value={[musicVolume]} min={0} max={100} step={1} onValueChange={(values) => { const value = values[0]; if (typeof value === "number") setMusicVolume(value); if (musicRef.current && typeof value === "number") musicRef.current.volume = value / 100; }} aria-label="Background music volume" />
                  </div>
                )}
                <div className="sound-note"><Music2 aria-hidden="true" /><span>Keep background music rights in mind when sharing.</span></div>
              </div>
            )}

            {activePanel === "brand" && (
              <div className="tool-panel" role="tabpanel">
                <div className="panel-heading"><div><span className="eyebrow">IDENTITY</span><h2>Logo overlay</h2></div></div>
                <div className="panel-section">
                  <label className="field-label">Brand mark</label>
                  {logoFile && logoUrl ? (
                    <div className="logo-file-preview">
                      <img src={logoUrl} alt="Selected brand logo" />
                      <div className="asset-copy"><strong>{logoFile.name}</strong><span>{formatFileSize(logoFile.size)}</span></div>
                      <Button variant="ghost" size="icon" className="small-icon-button" onClick={() => { setLogoFile(null); setLogoUrl(null); }} aria-label="Remove logo" title="Remove logo"><Trash2 aria-hidden="true" /></Button>
                    </div>
                  ) : (
                    <Button variant="outline" className="logo-upload" onClick={() => logoInputRef.current?.click()}><ImagePlus aria-hidden="true" /><span>Choose logo image</span></Button>
                  )}
                  <p className="field-footnote">A transparent PNG works best. Your logo is placed in the top-right corner.</p>
                </div>
                <div className="brand-stamp"><ImagePlus aria-hidden="true" /><span>BRAND LAYER</span><span className="brand-stamp-status">{logoFile ? "READY" : "EMPTY"}</span></div>
              </div>
            )}
          </div>

          <div className="inspector-footer">
            <span className="footer-status"><span className="status-indicator" />{videoFile ? "All edits on device" : "Ready for a video"}</span>
            <Button variant="ghost" size="icon" className="help-button" title="Local editing" aria-label="Local editing"><ShieldCheck aria-hidden="true" /></Button>
          </div>
        </aside>

        <section className="timeline" aria-label="Clip timeline">
          <div className="timeline-head">
            <div className="timeline-title"><span className="eyebrow">EDIT</span><h2>Timeline</h2></div>
            <div className="timeline-duration"><Clock3 aria-hidden="true" /><span>{formatTime(Math.max(0, clipEnd - clipStart))}</span><span>clip length</span></div>
          </div>
          <div className="timeline-ruler" aria-hidden="true">
            <span>00:00</span><span>{formatTime(duration * 0.25)}</span><span>{formatTime(duration * 0.5)}</span><span>{formatTime(duration * 0.75)}</span><span>{formatTime(duration)}</span>
          </div>
          <div className="timeline-track-row">
            <div className="track-label"><Film aria-hidden="true" /><span>VIDEO</span><span className="track-number">01</span></div>
            <div className={`video-track${videoUrl ? " video-track--loaded" : ""}`}>
              {videoUrl ? (
                <div className="video-clip" style={{ "--clip-start": `${startPercent}%`, "--clip-width": `${clipWidthPercent}%`, "--thumbnail": thumbnail ? `url(${thumbnail})` : "none" } as CSSProperties}>
                  <span className="clip-edge clip-edge--start" />
                  <span className="clip-label">{videoFile?.name ?? "Video clip"}</span>
                  <span className="clip-edge clip-edge--end" />
                </div>
              ) : <div className="track-empty">Import a video to build your timeline</div>}
              {videoUrl && <div className="playhead" style={{ left: `${playheadPercent}%` }}><span /></div>}
            </div>
          </div>
          <div className="timeline-track-row timeline-track-row--secondary">
            <div className="track-label track-label--muted"><Type aria-hidden="true" /><span>LAYERS</span><span className="track-number">02</span></div>
            <div className="layer-track">
              {caption.trim() && <div className="mini-layer mini-layer--text" style={{ left: `${startPercent}%`, width: `${clipWidthPercent}%` }}><Type aria-hidden="true" /><span>{caption}</span></div>}
              {musicFile && <div className="mini-layer mini-layer--audio" style={{ left: `${startPercent}%`, width: `${clipWidthPercent}%` }}><Music2 aria-hidden="true" /><span>{musicFile.name}</span></div>}
              {logoFile && <div className="mini-layer mini-layer--logo" style={{ left: `${startPercent}%`, width: `${clipWidthPercent}%` }}><ImagePlus aria-hidden="true" /><span>Logo</span></div>}
              {!caption.trim() && !musicFile && !logoFile && <span className="layer-empty">Text, music and logo appear here</span>}
            </div>
          </div>
          {videoUrl && <Slider className="timeline-seek" value={[Math.min(currentTime, duration)]} min={0} max={Math.max(duration, 0.1)} step={0.05} onValueChange={movePlayhead} aria-label="Seek through video" />}
          <div className="timeline-controls">
            <div className="timeline-current"><span className="playhead-dot" /><span>{formatTime(currentTime)}</span></div>
            <Button variant="ghost" size="icon" className="timeline-play" onClick={togglePlayback} disabled={!videoUrl} aria-label={isPlaying ? "Pause video" : "Play video"} title={isPlaying ? "Pause video" : "Play video"}>{isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</Button>
            <div className="timeline-trim"><Scissors aria-hidden="true" /><span>IN {formatTime(clipStart)}</span><span className="trim-divider">→</span><span>OUT {formatTime(clipEnd)}</span></div>
            <div className="timeline-export-note"><Download aria-hidden="true" /><span>WEBM EXPORT</span></div>
          </div>
          {exportMessage && <div className="export-message" role="status">{exportMessage}</div>}
        </section>
      </main>

      <input ref={videoInputRef} className="visually-hidden" type="file" accept="video/*" onChange={loadVideo} aria-label="Choose a video file" />
      <input ref={musicInputRef} className="visually-hidden" type="file" accept="audio/*" onChange={loadMusic} aria-label="Choose a music file" />
      <input ref={logoInputRef} className="visually-hidden" type="file" accept="image/*" onChange={loadLogo} aria-label="Choose a logo image" />
      <audio ref={musicRef} src={musicUrl ?? undefined} preload="auto" className="visually-hidden" />
    </div>
  );
}