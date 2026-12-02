'use client';

import { useState, useCallback, useEffect } from 'react';

interface UseCopilotSpeechOptions {
  isMuted: boolean;
  voiceGender: 'female' | 'male';
  audioLanguage: string;
}

// Persistent singletons to reuse across voice playbacks and bypass iOS Safari autoplay restrictions
let persistentAudio: HTMLAudioElement | null = null;
let persistentAudioContext: AudioContext | null = null;
let persistentAnalyser: AnalyserNode | null = null;
let activeSource: AudioBufferSourceNode | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;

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
      // Preload a tiny silent base64 to unlock it initially
      persistentAudio.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAA==";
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

// Helper to convert base64 to ArrayBuffer safely stripping data URI headers if present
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

export function useCopilotSpeech({ isMuted, voiceGender, audioLanguage }: UseCopilotSpeechOptions) {
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Detiene inmediatamente cualquier locución activa (Web Audio, SpeechSynthesis o HTMLAudio)
  const stopSpeaking = useCallback(() => {
    setIsSpeaking(false);
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }
    if (activeUtterance) {
      activeUtterance = null;
    }
    if (activeSource) {
      try {
        activeSource.stop();
      } catch (e) {}
      activeSource = null;
    }
    const audio = getPersistentAudio();
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch (e) {}
    }
  }, []);

  // Si se silencia mientras habla, cancelar inmediatamente
  useEffect(() => {
    if (isMuted && isSpeaking) {
      stopSpeaking();
    }
  }, [isMuted, isSpeaking, stopSpeaking]);

  // Unlocks Web Audio context, SpeechSynthesis, and HTML5 Audio on user interaction gestures
  const unlockAudioContext = useCallback(() => {
    if (isMuted || typeof window === 'undefined') return;
    try {
      // 1. Prime SpeechSynthesis (crucial for iOS Safari fallback)
      if (window.speechSynthesis) {
        const silentUtterance = new SpeechSynthesisUtterance('');
        silentUtterance.volume = 0;
        window.speechSynthesis.speak(silentUtterance);
      }
      
      // 2. Prime AudioContext (preferred for base64 playback)
      const ctx = getPersistentAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      // 3. Prime HTMLAudioElement (backup for base64 playback)
      const audio = getPersistentAudio();
      if (audio) {
        audio.play().then(() => {
          audio.pause();
        }).catch(() => {});
      }
    } catch (e) {
      console.warn("Error warming up audio context on user gesture:", e);
    }
  }, [isMuted]);

  const fallbackSpeak = useCallback((text: string, onEndCallback?: () => void) => {
    if (isMuted || typeof window === 'undefined' || !window.speechSynthesis) {
      setIsSpeaking(false);
      if (onEndCallback) onEndCallback();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      activeUtterance = utterance; // Keep active utterance reference to prevent GC cutoffs!

      const voices = window.speechSynthesis.getVoices();
      const langPrefix = audioLanguage.split('-')[0].toLowerCase();
      const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));

      let selectedVoice: SpeechSynthesisVoice | null = null;
      if (langVoices.length > 0) {
        selectedVoice = langVoices.find((v) => {
          const name = v.name.toLowerCase();
          if (voiceGender === 'male') {
            return name.includes('male') || name.includes('david') || name.includes('george') ||
              name.includes('paul') || name.includes('daniel') || name.includes('microsoft');
          } else {
            return name.includes('female') || name.includes('zira') || name.includes('helena') ||
              name.includes('hortense') || name.includes('samantha') || name.includes('elene') ||
              name.includes('google') || name.includes('hazel') || name.includes('natural');
          }
        }) ?? null;
        if (!selectedVoice) {
          selectedVoice = langVoices[0];
        }
      }

      if (selectedVoice) {
        utterance.voice = selectedVoice;
        utterance.lang = selectedVoice.lang;
      } else {
        utterance.lang = audioLanguage;
      }

      utterance.rate = 0.98;
      utterance.pitch = voiceGender === 'male' ? 0.90 : 1.12;

      let called = false;
      const triggerCallback = () => {
        if (!called) {
          called = true;
          setIsSpeaking(false);
          if (activeUtterance === utterance) {
            activeUtterance = null;
          }
          if (onEndCallback) onEndCallback();
        }
      };

      utterance.onend = triggerCallback;
      utterance.onerror = triggerCallback;
      utterance.onboundary = (e) => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('copilot-voice-vibration', {
              detail: { charIndex: e.charIndex, name: e.name },
            })
          );
        }
      };

      // Safety fallback in case onend doesn't fire
      const wordCount = text.split(/\s+/).length;
      const backupDelay = Math.max(2000, wordCount * 180 + 1000);
      setTimeout(triggerCallback, backupDelay);

      setIsSpeaking(true);
    playFuturisticChime('start');

    const wrappedEnd = () => {
      playFuturisticChime('end');
      if (onEndCallback) onEndCallback();
    };
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('Speech synthesis fail:', e);
      setIsSpeaking(false);
      if (onEndCallback) onEndCallback();
    }
  }, [isMuted, voiceGender, audioLanguage]);

  // Plays Gemini's native base64 audio response using the best available unlocked channel
  const speakText = useCallback((text: string, audioBase64?: string | null, onEndCallback?: () => void) => {
    if (isMuted || typeof window === 'undefined') {
      setIsSpeaking(false);
      if (onEndCallback) onEndCallback();
      return;
    }

    // Cancel existing SpeechSynthesis immediately
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }

    // Stop active buffer source if playing
    if (activeSource) {
      try {
        activeSource.stop();
      } catch (e) {}
      activeSource = null;
    }

    // Stop active HTMLAudioElement if playing
    const audio = getPersistentAudio();
    if (audio) {
      try {
        audio.pause();
      } catch (e) {}
    }

    setIsSpeaking(true);
    playFuturisticChime('start');

    const wrappedEnd = () => {
      playFuturisticChime('end');
      if (onEndCallback) onEndCallback();
    };

    if (audioBase64) {
      // Helper function to fallback to HTML5 Audio if Web Audio API fails
      let fallbackTriggered = false;
      const triggerFallbackOnce = () => {
        if (fallbackTriggered) return;
        fallbackTriggered = true;
        fallbackSpeak(text, wrappedEnd);
      };

      const playViaHTMLAudio = () => {
        try {
          if (audio) {
            audio.src = "data:audio/mp3;base64," + audioBase64;
            audio.onended = () => {
              setIsSpeaking(false);
              wrappedEnd();
            };
            audio.onerror = (e) => {
              console.warn("HTMLAudioElement playback error, falling back to speech synthesis:", e);
              triggerFallbackOnce();
            };
            // Note: NO .load() call because it resets/revokes gesture state on iOS Safari
            audio.play().catch(err => {
              console.warn("HTMLAudioElement blocked, falling back to speech synthesis:", err);
              triggerFallbackOnce();
            });
          } else {
            triggerFallbackOnce();
          }
        } catch (err) {
          console.warn("Fallo en fallback de HTMLAudioElement:", err);
          triggerFallbackOnce();
        }
      };

      try {
        // Try Web Audio API first (most reliable on iOS Safari once context is running)
        const ctx = getPersistentAudioContext();
        if (ctx) {
          const arrayBuffer = base64ToArrayBuffer(audioBase64);

          const playBuffer = (buffer: AudioBuffer) => {
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            const analyser = getPersistentAnalyser(ctx);
            if (analyser) {
              try {
                source.connect(analyser);
                analyser.connect(ctx.destination);
              } catch (e) {
                source.connect(ctx.destination);
              }
            } else {
              source.connect(ctx.destination);
            }

            let ended = false;
            const finishPlayback = () => {
              if (ended) return;
              ended = true;
              if (activeSource === source) {
                activeSource = null;
              }
              setIsSpeaking(false);
              if (onEndCallback) onEndCallback();
            };

            source.onended = finishPlayback;
            const safetyMs = Math.max(1500, Math.ceil((buffer.duration || 3) * 1000) + 1200);
            setTimeout(finishPlayback, safetyMs);

            activeSource = source;
            try {
              source.start(0);
            } catch (startErr) {
              console.warn("AudioBufferSourceNode start error:", startErr);
              finishPlayback();
            }
          };

          // Evitar que ctx.resume() quede colgado si expiró el gesto de usuario tras una petición lenta
          const resumePromise =
            ctx.state === 'suspended'
              ? Promise.race([
                  ctx.resume(),
                  new Promise((_, reject) =>
                    setTimeout(() => reject(new Error('AudioContext resume timeout')), 1200)
                  ),
                ])
              : Promise.resolve();

          resumePromise.then(() => {
            // Safari historically required callback-style decodeAudioData
            try {
              ctx.decodeAudioData(
                arrayBuffer,
                (decodedBuffer) => {
                  playBuffer(decodedBuffer);
                },
                (err) => {
                  console.warn("decodeAudioData callback error, falling back to HTMLAudioElement:", err);
                  playViaHTMLAudio();
                }
              );
            } catch (decErr) {
              // Promise-based decodeAudioData fallback
              ctx.decodeAudioData(arrayBuffer)
                .then((decodedBuffer) => {
                  playBuffer(decodedBuffer);
                })
                .catch((err) => {
                  console.warn("decodeAudioData promise error, falling back to HTMLAudioElement:", err);
                  playViaHTMLAudio();
                });
            }
          }).catch((err) => {
            console.warn("Could not resume AudioContext, falling back to HTMLAudioElement:", err);
            playViaHTMLAudio();
          });
          return;
        }
      } catch (err) {
        console.warn("Web Audio API failed, falling back to HTMLAudioElement:", err);
        playViaHTMLAudio();
        return;
      }
    }

    fallbackSpeak(text, onEndCallback);
  }, [isMuted, fallbackSpeak]);

  return { speakText, stopSpeaking, unlockAudioContext, isSpeaking };
}
