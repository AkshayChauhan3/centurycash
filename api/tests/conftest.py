"""Tests always use the local Firebase. "demo-" projects can never reach a real one."""

import os

PROJECT = "demo-hisab"

os.environ["GOOGLE_CLOUD_PROJECT"] = PROJECT
os.environ["FIRESTORE_EMULATOR_HOST"] = "127.0.0.1:8080"
os.environ["FIREBASE_AUTH_EMULATOR_HOST"] = "127.0.0.1:9099"
