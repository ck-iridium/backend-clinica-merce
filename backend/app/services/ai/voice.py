import struct
import base64
import logging
from typing import Optional
import google.generativeai as genai

logger = logging.getLogger("ai_agent_voice")


def _extract_wav_bytes(response_voice) -> Optional[bytes]:
    """Extrae el primer bloque de audio de la respuesta y añade cabecera WAV si es PCM crudo."""
    for candidate in getattr(response_voice, "candidates", []) or []:
        content = getattr(candidate, "content", None)
        parts = getattr(content, "parts", []) if content else []
        for part in parts:
            inline_data = getattr(part, "inline_data", None)
            if not inline_data:
                continue
            mime_type = getattr(inline_data, "mime_type", None)
            data_bytes = getattr(inline_data, "data", None)
            if mime_type and data_bytes and mime_type.startswith("audio/"):
                audio_bytes = data_bytes
                mime_lower = mime_type.lower()
                is_raw_pcm = ("l16" in mime_lower or "pcm" in mime_lower) and not audio_bytes.startswith(b"RIFF")
                if is_raw_pcm:
                    channels = 1
                    bit_depth = 16
                    sample_rate = 24000
                    header = b"RIFF"
                    header += struct.pack("<I", 36 + len(audio_bytes))
                    header += b"WAVEfmt "
                    header += struct.pack("<I", 16)
                    header += struct.pack("<H", 1)
                    header += struct.pack("<H", channels)
                    header += struct.pack("<I", sample_rate)
                    header += struct.pack("<I", sample_rate * channels * (bit_depth // 8))
                    header += struct.pack("<H", channels * (bit_depth // 8))
                    header += struct.pack("<H", bit_depth)
                    header += b"data"
                    header += struct.pack("<I", len(audio_bytes))
                    audio_bytes = header + audio_bytes
                return audio_bytes
    return None


def generate_gemini_tts(text: str, voice_gender: str, api_key: str, lang: str = "es") -> Optional[str]:
    """
    Sintetiza texto limpio en audio WAV usando Gemini 3.8 Flash TTS (single-pass)
    con directiva breve de acento regional (castellano de España por defecto)
    para evitar acento latino sin provocar fugas ni repeticiones.
    """
    try:
        import re
        from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError

        text_clean = re.sub(r"\[.*?\]", "", text or "")
        text_clean = re.sub(r"\*+", "", text_clean)
        text_clean = re.sub(r"_+", "", text_clean)
        text_clean = re.sub(r"#+", "", text_clean)
        text_clean = re.sub(r"\s+", " ", text_clean).strip()
        if not text_clean:
            return None

        lang_lower = str(lang or "es").lower().strip()
        if lang_lower.startswith("fr") or "fran" in lang_lower:
            accent_prefix = "Say in a natural Parisian French accent"
        elif lang_lower.startswith("en") or "ingl" in lang_lower:
            accent_prefix = "Say in a natural British English accent"
        else:
            accent_prefix = "Say in a natural Madrid Spanish accent"

        safe_quote_text = text_clean.replace('"', "'")
        tts_prompt = f'{accent_prefix}: "{safe_quote_text}"'

        genai.configure(api_key=api_key)
        voice_name = "Algieba" if voice_gender == "male" else "Zephyr"

        generation_config = {
            "response_modalities": ["AUDIO"],
            "speech_config": {
                "voice_config": {
                    "prebuilt_voice_config": {
                        "voice_name": voice_name
                    }
                }
            },
        }

        model_voice = genai.GenerativeModel(
            model_name="gemini-3.8-flash-tts",
            generation_config=generation_config,
        )

        def _call_model(model_instance) -> Optional[bytes]:
            with ThreadPoolExecutor(max_workers=1) as executor:
                future = executor.submit(model_instance.generate_content, tts_prompt)
                resp = future.result(timeout=10)
                return _extract_wav_bytes(resp)

        audio_bytes: Optional[bytes] = None
        try:
            audio_bytes = _call_model(model_voice)
        except FuturesTimeoutError:
            logger.warning("Gemini TTS excedió el timeout de 10s.")
            return None
        except Exception as model_err:
            logger.warning(f"gemini-3.8-flash-tts falló ({model_err}), reintentando con fallback...")
            fallback_model = genai.GenerativeModel(
                model_name="gemini-3.8-flash-lite-tts",
                generation_config=generation_config,
            )
            try:
                audio_bytes = _call_model(fallback_model)
            except Exception:
                return None

        if not audio_bytes:
            return None

        # Guarda de duración: si el WAV supera ampliamente lo esperado para el nº de palabras,
        # reintentar una vez para descartar un bucle interno puntual del modelo TTS.
        word_count = max(1, len(text_clean.split()))
        max_expected_sec = word_count * 0.65 + 4.0
        duration_sec = max(0.0, len(audio_bytes) - 44) / 48000.0
        if duration_sec > max_expected_sec:
            logger.warning(
                f"Gemini TTS devolvió {duration_sec:.2f}s para {word_count} palabras "
                f"(umbral {max_expected_sec:.2f}s); reintentando una vez..."
            )
            try:
                retry_bytes = _call_model(model_voice)
                if retry_bytes and len(retry_bytes) < len(audio_bytes):
                    audio_bytes = retry_bytes
            except Exception:
                pass

        return base64.b64encode(audio_bytes).decode("utf-8")
    except Exception as e:
        logger.error(f"Error generando TTS: {e}")
        return None
