import express, { Router, type Router as ExpressRouter } from "express";
import { AppError, ERROR_CODES } from "@twiggy/shared";
import { getEnv } from "../../config/env.js";
import { requireAuth } from "../../middleware/auth.js";
import { authRateLimiter } from "../../middleware/rateLimit.js";
import { logger } from "../../utils/logger.js";

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
]);

const EXT_BY_MIME: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};

const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const MAX_DURATION_SECONDS = 35;

export const voiceRouter: ExpressRouter = Router();

voiceRouter.use(requireAuth);
voiceRouter.use(authRateLimiter);

voiceRouter.post(
  "/transcribe",
  express.raw({
    type: ["audio/*", "application/octet-stream"],
    limit: "4mb",
  }),
  async (req, res, next) => {
    try {
      const env = getEnv();
      const rawContentType = (req.headers["content-type"] ?? "")
        .split(";")[0]!
        .trim()
        .toLowerCase();
      if (!ALLOWED_AUDIO_MIMES.has(rawContentType)) {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          `Unsupported audio format '${rawContentType || "unknown"}'. Allowed: webm, ogg, mp4, mpeg, wav.`,
          400,
        );
      }

      const audioBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (audioBuffer.byteLength < 100 || audioBuffer.byteLength > MAX_AUDIO_BYTES) {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          "Audio recording is empty or exceeds the 4 MB maximum upload limit.",
          400,
        );
      }

      const durationHeader = Number(req.headers["x-voice-duration-sec"] ?? "0");
      if (Number.isFinite(durationHeader) && durationHeader > MAX_DURATION_SECONDS) {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          `Voice recording exceeds maximum allowed duration of ${MAX_DURATION_SECONDS} seconds.`,
          400,
        );
      }

      const langHeader = String(req.headers["x-voice-lang"] ?? "auto")
        .trim()
        .toLowerCase();
      const whisperLang = langHeader.startsWith("hi")
        ? "hi"
        : langHeader.startsWith("en")
          ? "en"
          : undefined;

      const groqKey = env.GROQ_API_KEY?.trim();
      if (!groqKey) {
        throw new AppError(
          ERROR_CODES.LLM_UNAVAILABLE,
          "Server-side voice transcription requires GROQ_API_KEY. Use browser Web Speech dictation or type directly.",
          503,
        );
      }

      const ext = EXT_BY_MIME[rawContentType] ?? "webm";
      const formData = new FormData();
      const blob = new Blob([new Uint8Array(audioBuffer)], { type: rawContentType });
      formData.append("file", blob, `voice-clip.${ext}`);
      formData.append("model", "whisper-large-v3-turbo");
      formData.append("response_format", "verbose_json");
      if (whisperLang) {
        formData.append("language", whisperLang);
      }

      const upstream = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqKey}`,
        },
        body: formData,
        signal: AbortSignal.timeout(15000),
      });

      if (!upstream.ok) {
        const errBody = await upstream.text().catch(() => "");
        logger.warn({
          userId: req.auth?.userId,
          status: upstream.status,
          event: "voice_transcription_upstream_error",
          snippet: errBody.slice(0, 120),
        });
        throw new AppError(
          upstream.status === 429 ? ERROR_CODES.RATE_LIMITED : ERROR_CODES.LLM_UNAVAILABLE,
          upstream.status === 429
            ? "Voice transcription rate limit reached. Please retry shortly or type directly."
            : "Voice transcription service is temporarily unavailable.",
          upstream.status === 429 ? 429 : 503,
        );
      }

      const data = (await upstream.json()) as {
        text?: string;
        language?: string;
        duration?: number;
      };

      const cleanedText = (data.text ?? "").trim();
      if (!cleanedText) {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          "No intelligible speech detected in recording. Please try speaking closer to the microphone.",
          422,
        );
      }

      res.status(200).json({
        text: cleanedText,
        language: data.language ?? whisperLang ?? "auto",
        durationSeconds: typeof data.duration === "number" ? data.duration : null,
      });
    } catch (err) {
      next(err);
    }
  },
);
