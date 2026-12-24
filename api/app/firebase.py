"""The one place that connects to Firebase."""

import os
from collections.abc import Callable
from functools import lru_cache
from typing import Any

import firebase_admin
from firebase_admin import firestore
from google.api_core.exceptions import Aborted
from google.auth.credentials import AnonymousCredentials
from google.cloud.firestore import Client, Transaction

from .errors import ApiError


def is_local() -> bool:
    return "FIRESTORE_EMULATOR_HOST" in os.environ


@lru_cache
def get_app() -> firebase_admin.App:
    # No default project: a missing setting must fail, not reach the wrong data.
    # The local Firebase needs no login. The real one uses the machine's Google identity.
    return firebase_admin.initialize_app(
        credential=AnonymousCredentials() if is_local() else None,
        options={"projectId": os.environ["GOOGLE_CLOUD_PROJECT"]},
    )


def get_db() -> Client:
    return firestore.client(get_app())


def in_transaction[T](work: Callable[[Transaction], T]) -> T:
    """Run work as all-or-nothing. It may run again if someone else saved first."""
    transaction = get_db().transaction(max_attempts=10)
    try:
        return firestore.transactional(work)(transaction)
    except Aborted as error:
        raise ApiError(503, "BUSY") from error
    except ValueError as error:
        # The library reports "too many attempts" as a plain ValueError.
        if isinstance(error.__cause__, Aborted):
            raise ApiError(503, "BUSY") from error
        raise


def read(doc: Any, transaction: Transaction | None = None) -> dict | None:
    return doc.get(transaction=transaction).to_dict()
