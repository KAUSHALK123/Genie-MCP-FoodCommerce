"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, Square, Volume2, VolumeX, X } from "lucide-react";

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Strips Markdown, confirmation IDs, bearer strings, and JSON payloads before Web Speech TTS playback.
 */
export function sanitizeTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\{[\s\S]*?\}/g, " ")
    .replace(/\bconf_[A-Za-z0-9_-]{6,}\b/g, "confirmation code")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "")
    .replace(/[#*_`>|[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function VoiceDictationButton({
  disabled,
  onTranscribed,
  onError,
}: {
  disabled?: boolean;
  onTranscribed: (text: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [lang, setLang] = useState<"en-IN" | "hi-IN">("en-IN");
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [modeLabel, setModeLabel] = useState<"browser" | "whisper" | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const cancelledRef = useRef(false);

  const cleanupRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    recognitionRef.current = null;
    recorderRef.current = null;
    setRecording(false);
    setSeconds(0);
    setModeLabel(null);
  };

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore cleanup
      }
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      cleanupRecording();
    };
  }, []);

  const stopRecording = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        cleanupRecording();
      }
      return;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const cancelRecording = () => {
    cancelledRef.current = true;
    onError(null);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      cleanupRecording();
      return;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      cleanupRecording();
    }
  };

  const startMediaRecorderWhisper = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      onError(
        "Voice recording is not supported in this browser (no Web Speech API or MediaRecorder). Please type your message below.",
      );
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      onError(
        "Microphone permission denied or no microphone detected. Please allow mic access or type below.",
      );
      return;
    }

    streamRef.current = stream;
    chunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
    const recorder = new MediaRecorder(stream, { mimeType });
    recorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    const startedAt = Date.now();
    recorder.onstop = async () => {
      const elapsedSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const wasCancelled = cancelledRef.current;
      const recordedBlob = new Blob(chunksRef.current, { type: mimeType });
      cleanupRecording();

      if (wasCancelled || recordedBlob.size < 100) {
        return;
      }

      setTranscribing(true);
      onError(null);
      try {
        const res = await fetch("/api/backend/voice/transcribe", {
          method: "POST",
          headers: {
            "Content-Type": mimeType,
            "x-voice-lang": lang.startsWith("hi") ? "hi" : "en",
            "x-voice-duration-sec": String(elapsedSec),
          },
          body: recordedBlob,
        });
        const data = (await res.json()) as {
          text?: string;
          error?: { message?: string };
        };
        if (!res.ok || !data.text) {
          throw new Error(data.error?.message ?? "Could not transcribe voice clip.");
        }
        onTranscribed(data.text);
      } catch (err) {
        onError(err instanceof Error ? err.message : "Voice transcription failed.");
      } finally {
        setTranscribing(false);
      }
    };

    setModeLabel("whisper");
    setRecording(true);
    setSeconds(0);
    timerRef.current = setInterval(() => {
      setSeconds((prev) => {
        if (prev + 1 >= 30) {
          stopRecording();
          return 30;
        }
        return prev + 1;
      });
    }, 1000);
    recorder.start();
  };

  const handleStart = async () => {
    if (disabled || recording || transcribing) return;
    onError(null);
    cancelledRef.current = false;

    const SpeechCtor = getSpeechRecognitionCtor();
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        recognitionRef.current = rec;
        rec.lang = lang;
        rec.interimResults = false;
        rec.continuous = false;
        rec.maxAlternatives = 1;

        let captured = "";
        rec.onresult = (ev) => {
          const item = ev.results?.[0]?.[0]?.transcript;
          if (item) captured = item.trim();
        };
        rec.onerror = (ev) => {
          const code = ev.error ?? "speech_error";
          cleanupRecording();
          if (code === "not-allowed" || code === "service-not-allowed") {
            onError("Microphone access denied. Check browser permissions or type below.");
          } else if (code !== "aborted") {
            // Fall back smoothly to server Whisper recording when browser speech engine fails
            void startMediaRecorderWhisper();
          }
        };
        rec.onend = () => {
          const wasCancelled = cancelledRef.current;
          cleanupRecording();
          if (!wasCancelled && captured) {
            onTranscribed(captured);
          }
        };

        setModeLabel("browser");
        setRecording(true);
        setSeconds(0);
        timerRef.current = setInterval(() => {
          setSeconds((s) => s + 1);
        }, 1000);
        rec.start();
        return;
      } catch {
        cleanupRecording();
      }
    }

    await startMediaRecorderWhisper();
  };

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        disabled={recording || transcribing}
        onClick={() => setLang((prev) => (prev === "en-IN" ? "hi-IN" : "en-IN"))}
        title={`Voice language: ${lang === "en-IN" ? "English (India)" : "Hindi / Hinglish"}`}
        aria-label="Toggle voice language"
        className="font-mono-code h-9 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] px-2 text-[10px] font-bold text-[#57534E] hover:border-[#E85D04]/40 hover:text-[#1C1917] disabled:opacity-45"
      >
        {lang === "en-IN" ? "EN" : "HI"}
      </button>

      {recording ? (
        <div className="flex items-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-2 py-1 text-[11px] font-semibold text-[#B91C1C]">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#DC2626]" />
          <span className="font-mono-code">
            0:{String(seconds).padStart(2, "0")} {modeLabel === "whisper" ? "· HQ" : ""}
          </span>
          <button
            type="button"
            onClick={stopRecording}
            className="rounded-md bg-[#DC2626] p-1 text-white hover:bg-[#B91C1C]"
            aria-label="Stop recording"
            title="Stop recording & transcribe for review"
          >
            <Square className="h-3 w-3 fill-current" />
          </button>
          <button
            type="button"
            onClick={cancelRecording}
            className="rounded-md p-1 text-[#991B1B] hover:bg-white/60"
            aria-label="Cancel recording"
            title="Cancel recording"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled || transcribing}
          onClick={() => void handleStart()}
          aria-label={transcribing ? "Transcribing voice" : "Start voice input"}
          title="Speak your food request (editable before sending)"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] text-[#57534E] transition hover:border-[#E85D04]/50 hover:text-[#E85D04] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Mic className={`h-4 w-4 ${transcribing ? "animate-pulse text-[#E85D04]" : ""}`} />
        </button>
      )}
    </div>
  );
}

export function SpeakMessageControls({
  content,
  muted,
  onToggleMute,
}: {
  content: string;
  muted: boolean;
  onToggleMute: () => void;
}) {
  const [status, setStatus] = useState<"idle" | "speaking" | "paused">("idle");
  const [rate, setRate] = useState<number>(1.0);
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  if (!content.trim()) return null;
  if (!supported) {
    return (
      <span
        className="text-[10px] text-[#57534E]"
        title="Text-to-speech unsupported in this browser"
      >
        TTS unavailable
      </span>
    );
  }

  const handlePlay = () => {
    if (muted) return;
    const synth = window.speechSynthesis;
    if (status === "paused") {
      synth.resume();
      setStatus("speaking");
      return;
    }

    synth.cancel();
    const cleaned = sanitizeTextForSpeech(content);
    if (!cleaned) return;

    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.rate = rate;
    // Detect Devanagari or common Hinglish markers cleanly for voice selection
    const hasDevanagari = /[\u0900-\u097F]/.test(cleaned);
    const voices = synth.getVoices();
    const preferred =
      voices.find((v) =>
        hasDevanagari ? v.lang.toLowerCase().startsWith("hi") : v.lang.toLowerCase() === "en-in",
      ) ?? voices.find((v) => v.lang.toLowerCase().startsWith("en"));
    if (preferred) utter.voice = preferred;
    utter.lang = hasDevanagari ? "hi-IN" : "en-IN";

    utter.onend = () => setStatus("idle");
    utter.onerror = () => setStatus("idle");
    setStatus("speaking");
    synth.speak(utter);
  };

  const handlePause = () => {
    window.speechSynthesis.pause();
    setStatus("paused");
  };

  const handleStop = () => {
    window.speechSynthesis.cancel();
    setStatus("idle");
  };

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-[#57534E]">
      {status === "speaking" ? (
        <button
          type="button"
          onClick={handlePause}
          className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] px-2 py-0.5 font-medium text-[#1C1917] hover:border-[#E85D04]/40"
          aria-label="Pause voice playback"
        >
          <Pause className="h-3 w-3 text-[#E85D04]" />
          Pause
        </button>
      ) : (
        <button
          type="button"
          disabled={muted}
          onClick={handlePlay}
          className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] px-2 py-0.5 font-medium text-[#1C1917] hover:border-[#E85D04]/40 disabled:opacity-45"
          aria-label={status === "paused" ? "Resume voice playback" : "Read response aloud"}
        >
          {status === "paused" ? (
            <Play className="h-3 w-3 text-[#E85D04]" />
          ) : (
            <Volume2 className="h-3 w-3 text-[#E85D04]" />
          )}
          {status === "paused" ? "Resume" : "Listen"}
        </button>
      )}

      {status !== "idle" && (
        <button
          type="button"
          onClick={handleStop}
          className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] px-2 py-0.5 font-medium text-[#DC2626]"
          aria-label="Stop voice playback"
        >
          <Square className="h-2.5 w-2.5 fill-current" />
          Stop
        </button>
      )}

      <button
        type="button"
        onClick={() => setRate((r) => (r >= 1.25 ? 0.9 : Number((r + 0.15).toFixed(2))))}
        className="font-mono-code rounded-md px-1.5 py-0.5 text-[10px] hover:bg-[#F3EDE3]"
        aria-label="Change playback speed"
      >
        {rate.toFixed(1)}x
      </button>

      <button
        type="button"
        onClick={() => {
          if (!muted) window.speechSynthesis.cancel();
          setStatus("idle");
          onToggleMute();
        }}
        className="rounded-md p-1 hover:bg-[#F3EDE3]"
        aria-label={muted ? "Unmute speech output" : "Mute speech output"}
        title={muted ? "Unmute TTS" : "Mute TTS"}
      >
        {muted ? (
          <VolumeX className="h-3.5 w-3.5 text-[#DC2626]" />
        ) : (
          <Volume2 className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );
}
