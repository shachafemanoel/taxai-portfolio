import asyncio

from fastapi.testclient import TestClient

import accounting_agent.app as app_module
from accounting_agent.schemas import AccountingProposal


def payload() -> dict[str, object]:
    return {"request_id": "request-1"}


def test_missing_provider_configuration_returns_typed_failure(monkeypatch) -> None:
    async def missing(_payload):
        raise RuntimeError("not configured")

    monkeypatch.setattr(app_module, "run_proposal", missing)
    response = TestClient(app_module.app).post("/propose", json=payload())
    assert response.status_code == 503
    assert response.json()["error_code"] == "AGENT_NOT_CONFIGURED"


def test_timeout_returns_typed_failure(monkeypatch) -> None:
    async def slow(_payload):
        await asyncio.sleep(0.05)
        return AccountingProposal(status="needs_input", summary_he="late")

    monkeypatch.setattr(app_module, "run_proposal", slow)
    monkeypatch.setattr(app_module, "PROPOSAL_TIMEOUT_SECONDS", 0.001)
    response = TestClient(app_module.app).post("/propose", json=payload())
    assert response.status_code == 504
    assert response.json()["error_code"] == "AGENT_TIMEOUT"
