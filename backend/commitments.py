"""Prospective human decisions and append-only observation journals."""
from datetime import date
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator, field_validator


class PlainRecord(BaseModel):
    model_config = ConfigDict(extra='forbid')

    @field_validator('review_on', mode='before', check_fields=False)
    @classmethod
    def calendar_date(cls, value):
        if value is not None:
            if not isinstance(value, str) or len(value) != 10 or date.fromisoformat(value).isoformat() != value:
                raise ValueError('Use a calendar date in YYYY-MM-DD format.')
        return value

    @model_validator(mode='after')
    def clean_text(self):
        for key in type(self).model_fields:
            value = getattr(self, key)
            if isinstance(value, str):
                if not value.strip() or '\x00' in value:
                    raise ValueError('Use non-empty plain text without null characters.')
                setattr(self, key, value.strip())
        return self


class CommitmentRequest(PlainRecord):
    source_index: int = Field(ge=0, strict=True)
    choice: str = Field(min_length=1, max_length=500)
    rationale: str = Field(min_length=1, max_length=4000)
    owner: str = Field(min_length=1, max_length=120)
    action: str = Field(min_length=1, max_length=2000)
    tripwire: str = Field(min_length=1, max_length=2000)
    review_on: date


class ReviewRequest(PlainRecord):
    expected_revision: int = Field(ge=1, strict=True)
    observations: str = Field(min_length=1, max_length=12000)
    disposition: Literal['continue', 'reconsider', 'close']
    review_on: date | None = None

    @model_validator(mode='after')
    def next_review(self):
        if self.disposition != 'close' and self.review_on is None:
            raise ValueError('Set the next review date for an open commitment.')
        if self.disposition == 'close' and self.review_on is not None:
            raise ValueError('A closed commitment has no next review date.')
        return self


class OutcomeLessonRequest(PlainRecord):
    expected_revision: int = Field(ge=1, strict=True)
    review_index: int = Field(ge=0, strict=True)
    title: str = Field(min_length=1, max_length=120)
    expected: str = Field(min_length=1, max_length=2000)
    interpretation: str = Field(min_length=1, max_length=2000)
    applies_when: str = Field(min_length=1, max_length=1000)
    exceptions: str = Field(min_length=1, max_length=1000)
    lesson: str = Field(min_length=1, max_length=3000)


def commitment_state(record, today):
    latest = record['reviews'][-1] if record['reviews'] else None
    if latest and latest['disposition'] == 'close':
        return 'closed'
    if latest and latest['disposition'] == 'reconsider':
        return 'reconsider'
    review_on = latest['review_on'] if latest else record['review_on']
    return 'due' if review_on <= today else 'upcoming'
