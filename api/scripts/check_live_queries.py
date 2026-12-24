"""Runs every kind of entry query once, to prove that the live indexes are ready.

The local Firebase never reports a missing index, so run this after deploying them:
    cd api && GOOGLE_CLOUD_PROJECT=<project id> uv run python -m scripts.check_live_queries
It only reads.
"""

from itertools import product

from google.api_core.exceptions import FailedPrecondition
from google.cloud.firestore import Query

from app.totals import entry_query, totals


def main() -> None:
    missing = 0
    for account, user, kind in product((None, "x"), (None, "x"), (None, "in")):
        filters = {"account_id": account, "user_id": user, "type": kind}
        listing = (
            entry_query(**filters)
            .order_by("date", direction=Query.DESCENDING)
            .order_by("created_at", direction=Query.DESCENDING)
            .limit(1)
        )
        for name, run in (("list", listing.get), ("totals", lambda: totals(**filters))):
            try:
                run()
            except FailedPrecondition as error:
                missing += 1
                print(f"NOT READY {name} {filters}: {error.message}")
    print("All indexes are ready." if not missing else f"{missing} queries need an index.")
    raise SystemExit(bool(missing))


if __name__ == "__main__":
    main()
