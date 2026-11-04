import asyncio
import logging
import os

from fastapi import FastAPI
from fastapi.responses import JSONResponse

from .agent import run_proposal
from .schemas import AccountingProposal, AccountingProposalInput

logging.basicConfig(level=logging.INFO)
app = FastAPI(title="Osek Accounting Proposal Service", docs_url=None, redoc_url=None)
PROPOSAL_TIMEOUT_SECONDS = float(os.environ.get("PROPOSAL_TIMEOUT_SECONDS", "25"))


@app.get("/health")
async def health() -> dict[str, str]:
    """Return a payload-free health signal."""
    return {"status": "ok"}


@app.post("/propose", response_model=AccountingProposal)
async def propose(payload: AccountingProposalInput) -> AccountingProposal | JSONResponse:
    """Produce a read-only accounting proposal; Cloud Run IAM authenticates callers."""
    try:
        return await asyncio.wait_for(run_proposal(payload), timeout=PROPOSAL_TIMEOUT_SECONDS)
    except TimeoutError:
        return JSONResponse(
            status_code=504,
            content=AccountingProposal(
                status="typed_failure",
                summary_he="הסוכן לא השלים את הבדיקה בזמן.",
                error_code="AGENT_TIMEOUT",
            ).model_dump(),
        )
    except RuntimeError:
        return JSONResponse(
            status_code=503,
            content=AccountingProposal(
                status="typed_failure",
                summary_he="שירות ההצעות אינו מוגדר כרגע.",
                error_code="AGENT_NOT_CONFIGURED",
            ).model_dump(),
        )
    except Exception as error:
        logging.getLogger("accounting_agent.telemetry").warning("request_failed error_type=%s", type(error).__name__)
        return JSONResponse(
            status_code=502,
            content=AccountingProposal(
                status="typed_failure",
                summary_he="לא ניתן היה להפיק הצעה כעת.",
                error_code="AGENT_PROVIDER_FAILURE",
            ).model_dump(),
        )
