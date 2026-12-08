"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, Square, Trash2 } from "lucide-react";
import { MAX_AUDIO_SECONDS } from "@/lib/upload/design-upload";

export interface RecordedVoiceNote {
  blob: Blob;
  durationSec: number;
  previewUrl: string;
}

interface VoiceRecorderButtonProps {
  disabled?: boolean;
  recording: RecordedVoiceNote | null;
  onRecorded: (note: RecordedVoiceNote) => void;
  onClear: () => void;
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? "";
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function VoiceRecorderButton({
  disabled = false,
  recording,
  onRecorded,
  onClear,
}: VoiceRecorderButtonProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number>(0);

  function cleanupRecorder() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    recorderRef.current = null;
  }

  useEffect(() => {
    return () => {
      cleanupRecorder();
    };
  }, []);

  function stopRecording() {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    } else {
      cleanupRecorder();
      setIsRecording(false);
    }
  }

  async function startRecording() {
    setErrorMsg(null);
    if (
      typeof MediaRecorder === "undefined" ||
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setErrorMsg("Browser tidak mendukung rekaman suara.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        const durationSec = Math.max(
          1,
          Math.min(MAX_AUDIO_SECONDS, Math.round((Date.now() - startedAtRef.current) / 1000))
        );
        cleanupRecorder();
        setIsRecording(false);
        if (blob.size > 0) {
          const previewUrl =
            typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : "";
          onRecorded({ blob, durationSec, previewUrl });
        }
      };

      recorder.start(250);
      timerRef.current = setInterval(() => {
        const sec = Math.round((Date.now() - startedAtRef.current) / 1000);
        setElapsedSec(sec);
        if (sec >= MAX_AUDIO_SECONDS) {
          stopRecording();
        }
      }, 500);
    } catch {
      cleanupRecorder();
      setIsRecording(false);
      setErrorMsg("Izin mikrofon ditolak atau tidak tersedia.");
    }
  }

  return (
    <div className="flex flex-col gap-1">
      {isRecording ? (
        <button
          type="button"
          onClick={stopRecording}
          aria-label="Hentikan rekaman suara"
          className="inline-flex min-h-[34px] items-center gap-1 rounded border border-rose-300 bg-rose-50 px-2 text-[11px] font-semibold text-rose-700"
        >
          <Square className="h-3 w-3 fill-current" />
          <span className="font-mono-data">{formatSec(elapsedSec)}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={startRecording}
          aria-label="Rekam voice note"
          title="Rekam voice note (maks 60 detik)"
          className="inline-flex min-h-[34px] items-center justify-center rounded border border-[#C9C9C0] bg-white px-2 text-[#141414] hover:border-[#141414] disabled:opacity-40"
        >
          <Mic className="h-3.5 w-3.5" />
        </button>
      )}

      {recording && !isRecording && (
        <div className="flex items-center gap-1.5 rounded border border-[#DFDFD8] bg-[#FAFAF8] px-2 py-1 text-[11px]">
          {recording.previewUrl ? (
            <audio controls src={recording.previewUrl} className="h-7 max-w-[165px]" />
          ) : (
            <span className="text-[#52524E]">Voice ({formatSec(recording.durationSec)})</span>
          )}
          <button
            type="button"
            onClick={onClear}
            aria-label="Hapus rekaman suara"
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-700 hover:underline"
          >
            <Trash2 className="h-3 w-3" />
            Hapus
          </button>
        </div>
      )}

      {errorMsg && <p className="text-[11px] text-rose-700">{errorMsg}</p>}
    </div>
  );
}
