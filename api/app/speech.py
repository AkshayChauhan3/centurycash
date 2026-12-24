"""Reads an entry aloud with Google Cloud voices."""

import re
from functools import lru_cache
from uuid import UUID

from fastapi import APIRouter
from fastapi.responses import Response
from google.api_core.exceptions import GoogleAPIError
from google.auth.exceptions import GoogleAuthError
from google.cloud import texttospeech

from .auth import CurrentUser
from .entries import own_entry
from .errors import ApiError
from .fields import Language

router = APIRouter(prefix="/api/entries")

TIMEOUT_SECONDS = 10
VOICES = {"en": "en-IN-Wavenet-A", "hi": "hi-IN-Wavenet-A", "gu": "gu-IN-Wavenet-A"}
KINDS = {
    "en": {"in": "Cash in", "out": "Cash out"},
    "hi": {"in": "नकद जमा", "out": "नकद खर्च"},
    "gu": {"in": "રોકડ આવક", "out": "રોકડ જાવક"},
}
RUPEES = {"en": "rupees", "hi": "रुपये", "gu": "રૂપિયા"}
PAISE = {"en": "paise", "hi": "पैसे", "gu": "પૈસા"}
SCRIPTS = (("gu", r"[\u0A80-\u0AFF]"), ("hi", r"[\u0900-\u097F]"), ("en", r"[A-Za-z]"))


def note_language(note: str, chosen: str) -> str:
    """The language whose letters appear most. A Hindi voice cannot read Gujarati."""
    counts = {lang: len(re.findall(letters, note)) for lang, letters in SCRIPTS}
    best = max(counts, key=counts.__getitem__)
    return best if counts[best] else chosen


def sentences(entry: dict, chosen: str) -> list[tuple[str, str]]:
    rupees, paise = divmod(entry["amount_paise"], 100)
    text = f"{KINDS[chosen][entry['type']]}, {rupees} {RUPEES[chosen]}"
    if paise:
        text += f" {paise} {PAISE[chosen]}"
    parts = [(chosen, text + ".")]
    if entry["note"]:
        parts.append((note_language(entry["note"], chosen), entry["note"]))
    return parts


@lru_cache
def _client() -> texttospeech.TextToSpeechClient:
    return texttospeech.TextToSpeechClient()


def synthesize(language: str, text: str) -> bytes:
    voice = VOICES[language]
    return (
        _client()
        .synthesize_speech(
            input=texttospeech.SynthesisInput(text=text),
            voice=texttospeech.VoiceSelectionParams(language_code=voice[:5], name=voice),
            audio_config=texttospeech.AudioConfig(
                audio_encoding=texttospeech.AudioEncoding.MP3
            ),
            timeout=TIMEOUT_SECONDS,
        )
        .audio_content
    )


@router.get("/{entry_id}/speech")
def speak(entry_id: UUID, user: CurrentUser, language: Language | None = None):
    entry = own_entry(user, str(entry_id))
    try:
        audio = b"".join(
            synthesize(*part) for part in sentences(entry, language or user.voice_lang)
        )
    except (GoogleAPIError, GoogleAuthError) as error:
        raise ApiError(503, "SPEECH_UNAVAILABLE") from error
    return Response(audio, media_type="audio/mpeg")
