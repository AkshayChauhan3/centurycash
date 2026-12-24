from google.api_core.exceptions import DeadlineExceeded
from google.auth.exceptions import DefaultCredentialsError
import pytest
from conftest import OLD

if not OLD:
    pytest.skip("read aloud moved to the web app", allow_module_level=True)

from app import speech  # noqa: E402


def test_note_uses_its_own_script():  # E26
    entry = {"type": "out", "amount_paise": 50050, "note": "ચા નાસ્તો"}
    assert speech.sentences(entry, "hi") == [
        ("hi", "नकद खर्च, 500 रुपये 50 पैसे."),
        ("gu", "ચા નાસ્તો"),
    ]
    assert speech.note_language("मिठाई and tea मिठाई", "gu") == "hi"
    assert speech.note_language("12/45", "gu") == "gu"
    assert len(speech.sentences({**entry, "note": ""}, "en")) == 1


def test_audio(ramesh, shop, monkeypatch):  # AC5
    monkeypatch.setattr(speech, "synthesize", lambda lang, text: f"[{lang}]".encode())
    entry = ramesh.add(shop, note="ચા")
    answer = ramesh.call("GET", f"/entries/{entry['id']}/speech?language=hi")
    assert answer.content == b"[hi][gu]"
    assert answer.headers["content-type"] == "audio/mpeg"
    assert ramesh.call("GET", f"/entries/{entry['id']}/speech").content == b"[en][gu]"


@pytest.mark.parametrize("error", [DeadlineExceeded("slow"), DefaultCredentialsError("no login")])
def test_speech_failure_is_clear(ramesh, shop, monkeypatch, error):  # E27
    def fail(*_):
        raise error

    monkeypatch.setattr(speech, "synthesize", fail)
    entry = ramesh.add(shop)
    ramesh.refused("SPEECH_UNAVAILABLE", "GET", f"/entries/{entry['id']}/speech")
