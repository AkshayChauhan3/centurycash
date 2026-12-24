"""The one place that connects to Firebase."""

import os
from functools import lru_cache

import firebase_admin
from firebase_admin import firestore
from google.auth.credentials import AnonymousCredentials
from google.cloud.firestore import Client


@lru_cache
def get_app() -> firebase_admin.App:
    # No default project: a missing setting must fail, not reach the wrong data.
    # The local Firebase needs no login. The real one uses the machine's Google identity.
    is_local = "FIRESTORE_EMULATOR_HOST" in os.environ
    return firebase_admin.initialize_app(
        credential=AnonymousCredentials() if is_local else None,
        options={"projectId": os.environ["GOOGLE_CLOUD_PROJECT"]},
    )


def get_db() -> Client:
    return firestore.client(get_app())
