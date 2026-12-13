"""Read a TNB electricity bill photo/PDF with Claude and return structured fields.

Only the extracted numbers are kept; the image is discarded after reading
(PDPA: no bill images are stored). Without an API key, demo mode returns a
clearly labelled sample result so the flow can still be shown.
"""
from __future__ import annotations

import base64
import json
import logging

import anthropic

from ..config import get_settings

log = logging.getLogger(__name__)

BILL_SCHEMA = {
    "type": "object",
    "properties": {
        "is_tnb_bill": {"type": "boolean", "description": "True if this is a Malaysian TNB electricity bill"},
        "tariff_code": {
            "type": "string",
            "enum": ["LV_GENERAL", "LV_TOU", "MV_GENERAL", "MV_TOU", "DOMESTIC", "UNKNOWN"],
            "description": "Tariff category on the bill",
        },
        "billing_period": {"type": "string", "description": "Billing period as printed, e.g. '6 Jul - 31 Jul 2026'"},
        "billing_days": {"type": "integer", "description": "Number of days in the billing period, 0 if unknown"},
        "total_kwh": {"type": "number", "description": "Total energy used in kWh for the period"},
        "peak_kwh": {"type": "number", "description": "Peak-period kWh if ToU, else 0"},
        "offpeak_kwh": {"type": "number", "description": "Off-peak kWh if ToU, else 0"},
        "max_demand_kw": {"type": "number", "description": "Maximum demand in kW if shown, else 0"},
        "total_amount_rm": {"type": "number", "description": "Total current charges in RM"},
        "afa_rm_per_kwh": {"type": "number", "description": "AFA rate in RM/kWh if shown, else 0"},
        "premises_type": {"type": "string", "description": "Short description e.g. 'factory', 'shop lot', 'office'"},
        "confidence": {"type": "string", "enum": ["high", "medium", "low"]},
        "notes": {"type": "string", "description": "Anything unclear or unreadable"},
    },
    "required": ["is_tnb_bill", "tariff_code", "billing_period", "billing_days", "total_kwh", "peak_kwh",
                 "offpeak_kwh", "max_demand_kw", "total_amount_rm", "afa_rm_per_kwh", "premises_type",
                 "confidence", "notes"],
    "additionalProperties": False,
}

SYSTEM = (
    "You read Malaysian TNB electricity bills for a solar sizing tool. Extract the fields exactly as "
    "printed. Use 0 for numbers that are not shown, and say what was unclear in notes. Map the tariff: "
    "'Bukan Domestik Am Voltan Rendah' or 'Low Voltage General' -> LV_GENERAL; a low-voltage bill with "
    "peak/off-peak kWh -> LV_TOU; 'Voltan Sederhana' or 'Medium Voltage' with peak/off-peak kWh -> "
    "MV_TOU; other 'Voltan Sederhana' or 'Medium Voltage' -> MV_GENERAL; 'Domestik' -> "
    "DOMESTIC. Never output account numbers, names or addresses."
)

DEMO_RESULT = {
    "is_tnb_bill": True, "tariff_code": "LV_GENERAL", "billing_period": "Sample bill (demo mode)",
    "billing_days": 30, "total_kwh": 18500, "peak_kwh": 0, "offpeak_kwh": 0, "max_demand_kw": 0,
    "total_amount_rm": 9980.0, "afa_rm_per_kwh": 0.038, "premises_type": "factory", "confidence": "high",
    "notes": "Demo mode: no Claude API key configured, so this is a sample result.",
}

SUPPORTED_MEDIA = {"image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"}


class BillReadError(Exception):
    pass


def read_bill(content: bytes, media_type: str) -> tuple[dict, str]:
    """Returns (fields, method) where method is 'claude' or 'demo'."""
    s = get_settings()
    if not s.anthropic_api_key:
        return dict(DEMO_RESULT), "demo"
    if media_type not in SUPPORTED_MEDIA:
        raise BillReadError(f"Unsupported file type {media_type}. Upload a photo (JPG/PNG) or PDF.")

    data = base64.standard_b64encode(content).decode("utf-8")
    block_type = "document" if media_type == "application/pdf" else "image"
    client = anthropic.Anthropic(api_key=s.anthropic_api_key)
    try:
        response = client.beta.messages.create(
            model=s.claude_model,
            max_tokens=4000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            system=SYSTEM,
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": BILL_SCHEMA}},
            messages=[{
                "role": "user",
                "content": [
                    {"type": block_type, "source": {"type": "base64", "media_type": media_type, "data": data}},
                    {"type": "text", "text": "Extract the bill fields."},
                ],
            }],
        )
    except anthropic.APIStatusError as e:
        log.error("Claude API error %s: %s", e.status_code, e.message)
        raise BillReadError("The AI bill reader is unavailable right now. Enter the numbers manually.") from e
    except anthropic.APIConnectionError as e:
        raise BillReadError("Could not reach the AI bill reader. Check the internet connection.") from e

    if response.stop_reason == "refusal":
        raise BillReadError("The bill could not be read. Enter the numbers manually.")
    text = next((b.text for b in response.content if b.type == "text"), "")
    try:
        fields = json.loads(text)
    except json.JSONDecodeError as e:
        raise BillReadError("The bill could not be read clearly. Try a sharper photo.") from e
    if not fields.get("is_tnb_bill"):
        raise BillReadError("This doesn't look like a TNB electricity bill.")
    return fields, "claude"
