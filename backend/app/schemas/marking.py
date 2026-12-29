from pydantic import BaseModel, Field

Text = Field("", max_length=100)


class Marking(BaseModel):
    consignee: str = Field("", max_length=300)
    carrier: str = Text
    flight: str = Text
    mawb: str = Text
    hawb: str = Text
    destination: str = Text
