'use client';

import { useState, useCallback, useEffect, useRef } from 'react';

interface UseCopilotSpeechOptions {
  isMuted: boolean;
  voiceGender: 'female' | 'male';
  audioLanguage: string;
}

// Persistent singletons to reuse across voice playbacks and bypass iOS Safari autoplay restrictions
const SILENT_WAV_DATA_URI = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAA==";
let persistentAudio: HTMLAudioElement | null = null;
let persistentAudioContext: AudioContext | null = null;
let persistentAnalyser: AnalyserNode | null = null;
let activeSource: AudioBufferSourceNode | null = null;
let activeFallbackTimer: ReturnType<typeof setTimeout> | null = null;
let activePlaybackId = 0;
let lastGlobalSpoken: { text: string; at: number } = { text: '', at: 0 };

export const getPersistentAnalyser = (ctx?: AudioContext | null): AnalyserNode | null => {
  if (typeof window === 'undefined') return null;
  const audioCtx = ctx || persistentAudioContext;
  if (!audioCtx) return null;
  if (!persistentAnalyser) {
    try {
      persistentAnalyser = audioCtx.createAnalyser();
      persistentAnalyser.fftSize = 64;
      persistentAnalyser.smoothingTimeConstant = 0.8;
    } catch (e) {
      console.warn("No se pudo crear AnalyserNode:", e);
      persistentAnalyser = null;
    }
  }
  return persistentAnalyser;
};

const getPersistentAudio = () => {
  if (typeof window === 'undefined') return null;
  if (!persistentAudio) {
    try {
      persistentAudio = new Audio();
      persistentAudio.src = SILENT_WAV_DATA_URI;
    } catch (e) {
      console.warn("No se pudo instanciar HTMLAudioElement en este entorno:", e);
      persistentAudio = null;
    }
  }
  return persistentAudio;
};

const getPersistentAudioContext = () => {
  if (typeof window === 'undefined') return null;
  if (!persistentAudioContext) {
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContextClass) {
        persistentAudioContext = new AudioContextClass();
      }
    } catch (e) {
      console.warn("No se pudo instanciar AudioContext en este entorno:", e);
      persistentAudioContext = null;
    }
  }
  return persistentAudioContext;
};

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const rawBase64 = base64.includes(';base64,') ? base64.split(';base64,')[1] : base64;
  const binaryString = window.atob(rawBase64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

// Soft futuristic harmonic chime via Web Audio API (no external files)
function playFuturisticChime(type: 'start' | 'end') {
  if (typeof window === 'undefined') return;
  try {
    const ctx = getPersistentAudioContext();
    if (!ctx || ctx.state === 'suspended') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    if (type === 'start') {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.11);
    } else {
      osc.frequency.setValueAtTime(783.99, now);
      osc.frequency.exponentialRampToValueAtTime(587.33, now + 0.12);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  } catch {
    // silent fallback
  }
}

export function useCopilotSpeech({ isMuted }: UseCopilotSpeechOptions) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const lastSpokenRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });

  const stopSpeaking = useCallback(() => {
    activePlaybackId += 1;
    setIsSpeaking(false);

    if (activeFallbackTimer) {
      clearTimeout(activeFallbackTimer);
      activeFallbackTimer = null;
    }
    if (activeSource) {
      try {
        activeSource.onended = null;
        activeSource.stop();
      } catch {}
      activeSource = null;
    }
    const audio = getPersistentAudio();
    if (audio) {
      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.currentTime = 0;
        if (audio.src !== SILENT_WAV_DATA_URI) {
          audio.src = SILENT_WAV_DATA_URI;
        }
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (isMuted && isSpeaking) {
      stopSpeaking();
    }
  }, [isMuted, isSpeaking, stopSpeaking]);

  const unlockAudioContext = useCallback(() => {
    if (isMuted || typeof window === 'undefined') return;
    try {
      const ctx = getPersistentAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const audio = getPersistentAudio();
      if (audio && audio.paused && !activeSource) {
        if (audio.src !== SILENT_WAV_DATA_URI) {
          audio.src = SILENT_WAV_DATA_URI;
        }
        audio.play().then(() => {
          audio.pause();
          audio.currentTime = 0;
        }).catch(() => {});
      }
    } catch (e) {
      console.warn("Error warming up audio context on user gesture:", e);
    }
  }, [isMuted]);

  const speakText = useCallback((text: string, audioBase64?: string | null, onEndCallback?: () => void) => {
    // Solo reproducir audio real generado por Gemini TTS; nunca usar voz sintética del navegador
    if (isMuted || typeof window === 'undefined' || !audioBase64) {
      setIsSpeaking(false);
      if (onEndCallback) onEndCallback();
      return;
    }

    const cleanText = (text || '').trim();
    if (!cleanText) {
      setIsSpeaking(false);
      if (onEndCallback) onEndCallback();
      return;
    }

    // Anti-duplicado global y por instancia: ignorar llamadas idénticas en menos de 3.5s
    const now = Date.now();
    if (
      (lastGlobalSpoken.text === cleanText && now - lastGlobalSpoken.at < 3500) ||
      (lastSpokenRef.current.text === cleanText && now - lastSpokenRef.current.at < 3500)
    ) {
      return;
    }
    lastGlobalSpoken = { text: cleanText, at: now };
    lastSpokenRef.current = { text: cleanText, at: now };

    stopSpeaking();
    const currentId = activePlaybackId;

    setIsSpeaking(true);
    playFuturisticChime('start');

    const wrappedEnd = () => {
      if (currentId !== activePlaybackId) return;
      playFuturisticChime('end');
      if (onEndCallback) onEndCallback();
    };

    const failSilently = () => {
      if (currentId !== activePlaybackId) return;
      setIsSpeaking(false);
      if (onEndCallback) onEndCallback();
    };

    let htmlPlayStarted = false;
    const playViaHTMLAudio = () => {
      if (htmlPlayStarted || currentId !== activePlaybackId) return;
      htmlPlayStarted = true;
      try {
        const audio = getPersistentAudio();
        if (!audio) {
          failSilently();
          return;
        }
        const mime = audioBase64.startsWith('UklGR') ? 'audio/wav' : 'audio/mp3';
        audio.onended = () => {
          audio.onended = null;
          audio.onerror = null;
          if (audio.src !== SILENT_WAV_DATA_URI) {
            audio.src = SILENT_WAV_DATA_URI;
          }
          if (currentId !== activePlaybackId) return;
          setIsSpeaking(false);
          wrappedEnd();
        };
        audio.onerror = () => {
          audio.onended = null;
          audio.onerror = null;
          failSilently();
        };
        audio.src = `data:${mime};base64,${audioBase64}`;
        audio.play().catch(failSilently);
      } catch {
        failSilently();
      }
    };

    try {
      const ctx = getPersistentAudioContext();
      if (ctx) {
        const arrayBuffer = base64ToArrayBuffer(audioBase64);

        const playBuffer = (buffer: AudioBuffer) => {
          if (currentId !== activePlaybackId) return;
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          const analyser = getPersistentAnalyser(ctx);
          if (analyser) {
            try {
              source.connect(analyser);
              analyser.connect(ctx.destination);
            } catch {
              source.connect(ctx.destination);
            }
          } else {
            source.connect(ctx.destination);
          }

          let ended = false;
          const finishPlayback = () => {
            if (ended || currentId !== activePlaybackId) return;
            ended = true;
            if (activeFallbackTimer) {
              clearTimeout(activeFallbackTimer);
              activeFallbackTimer = null;
            }
            if (activeSource === source) {
              activeSource = null;
            }
            setIsSpeaking(false);
            wrappedEnd();
          };

          source.onended = finishPlayback;
          const safetyMs = Math.max(1500, Math.ceil((buffer.duration || 3) * 1000) + 1200);
          if (activeFallbackTimer) clearTimeout(activeFallbackTimer);
          activeFallbackTimer = setTimeout(finishPlayback, safetyMs);

          activeSource = source;
          try {
            source.start(0);
          } catch {
            finishPlayback();
          }
        };

        const resumePromise =
          ctx.state === 'suspended'
            ? Promise.race([
                ctx.resume(),
                new Promise((_, reject) =>
                  setTimeout(() => reject(new Error('AudioContext resume timeout')), 1200)
                ),
              ])
            : Promise.resolve();

        let decodeHandled = false;
        resumePromise.then(() => {
          if (currentId !== activePlaybackId) return;
          ctx.decodeAudioData(
            arrayBuffer,
            (decodedBuffer) => {
              if (decodeHandled || currentId !== activePlaybackId) return;
              decodeHandled = true;
              playBuffer(decodedBuffer);
            },
            () => {
              if (decodeHandled || currentId !== activePlaybackId) return;
              decodeHandled = true;
              playViaHTMLAudio();
            }
          );
        }).catch(() => {
          if (decodeHandled || currentId !== activePlaybackId) return;
          decodeHandled = true;
          playViaHTMLAudio();
        });
        return;
      }
    } catch {
      playViaHTMLAudio();
      return;
    }

    playViaHTMLAudio();
  }, [isMuted, stopSpeaking]);

  return { speakText, stopSpeaking, unlockAudioContext, isSpeaking };
}
