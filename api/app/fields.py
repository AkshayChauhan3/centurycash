"""Input types shared by the API: money in paise, India dates, names and PINs."""

from datetime import date, datetime
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

MAX_PAISE = 999_999_999_00
INDIA = ZoneInfo("Asia/Kolkata")

Amount = Annotated[int, Field(strict=True, ge=1, le=MAX_PAISE)]
OpeningBalance = Annotated[int, Field(strict=True, ge=0, le=MAX_PAISE)]
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)
]
Username = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, pattern=r"^[a-zA-Z0-9._-]{3,30}$"
    ),
]
Pin = Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Day = Annotated[date, Field(ge=date(2000, 1, 1))]
Language = Literal["en", "hi", "gu"]
EntryType = Literal["in", "out"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


def now() -> datetime:
    return datetime.now(INDIA)


def today() -> date:
    return now().date()
