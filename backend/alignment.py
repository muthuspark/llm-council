"""Explicit stakeholder preferences; never inferred human agreement."""
from pydantic import BaseModel, Field, model_validator, ConfigDict, StrictInt


class Stakeholder(BaseModel):
    model_config = ConfigDict(extra='forbid')
    name: str = Field(min_length=1, max_length=80, pattern=r'\S')
    weights: list[StrictInt] = Field(min_length=2, max_length=5)

    @model_validator(mode='after')
    def validate_priorities(self):
        self.name = self.name.strip()
        if '\x00' in self.name or any(type(w) is not int or not 0 <= w <= 10 for w in self.weights):
            raise ValueError('Use plain names and whole priorities from 0 to 10.')
        if not any(self.weights):
            raise ValueError('Give every stakeholder at least one priority above zero.')
        return self


class AlignmentRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    source_index: int = Field(ge=0, strict=True)
    expected_revision: int = Field(ge=0, strict=True)
    profiles: list[Stakeholder] = Field(min_length=2, max_length=6)

    @model_validator(mode='after')
    def unique_names(self):
        if len({p.name.casefold() for p in self.profiles}) != len(self.profiles):
            raise ValueError('Use distinct stakeholder names.')
        return self
