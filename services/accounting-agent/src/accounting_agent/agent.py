import logging
import os
import time

import instructor
from atomic_agents import AgentConfig, AtomicAgent
from atomic_agents.context import SystemPromptGenerator
from google import genai
from instructor import Mode

from .schemas import AccountingProposal, AccountingProposalInput
from .critic import review_proposal

logger = logging.getLogger("accounting_agent.telemetry")


def create_accounting_agent() -> AtomicAgent[AccountingProposalInput, AccountingProposal]:
    """Create a stateless, Instructor-wrapped Gemini advisory agent."""
    api_key = os.environ.get("GEMINI_API_KEY", "")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured")
    client = instructor.from_genai(genai.Client(api_key=api_key), mode=Mode.GENAI_TOOLS)
    agent = AtomicAgent[AccountingProposalInput, AccountingProposal](
        config=AgentConfig(
            client=client,
            model=os.environ.get("ACCOUNTING_AGENT_MODEL", "gemini-2.5-flash"),
            system_prompt_generator=SystemPromptGenerator(
                background=[
                    "You are a read-only Israeli bookkeeping assistant for a self-employed business.",
                    "You may propose changes but never claim to approve, file, export, or write accounting data.",
                    "Deterministic VAT, deduction, period, permission, and export checks are authoritative.",
                ],
                steps=[
                    "Review only the supplied evidence and deterministic summaries.",
                    "Identify conflicts and missing evidence before suggesting fields or matches.",
                    "Prefer needs_input over guessing.",
                    "Return concise Hebrew explanations and confidence values.",
                ],
                output_instructions=[
                    "Return only the AccountingProposal schema.",
                    "Every field proposal must name supporting evidence labels.",
                    "Every proposed action requires later user confirmation.",
                    "Do not repeat raw financial payloads in the summary.",
                ],
            ),
            mode=Mode.GENAI_TOOLS,
            assistant_role="model",
            model_api_parameters={"temperature": 0.1},
        )
    )
    started_at = {"value": 0.0}

    def on_kwargs(**_kwargs: object) -> None:
        started_at["value"] = time.perf_counter()

    def on_response(_response: object, **_kwargs: object) -> None:
        logger.info("proposal_completed duration_ms=%d", int((time.perf_counter() - started_at["value"]) * 1000))

    def on_error(error: Exception, **_kwargs: object) -> None:
        logger.warning("proposal_failed error_type=%s", type(error).__name__)

    agent.register_hook("completion:kwargs", on_kwargs)
    agent.register_hook("completion:response", on_response)
    agent.register_hook("completion:error", on_error)
    agent.register_hook("parse:error", on_error)
    return agent


async def run_proposal(payload: AccountingProposalInput) -> AccountingProposal:
    """Run one stateless advisory proposal with bounded Instructor retries."""
    agent = create_accounting_agent()
    last_error: Exception | None = None
    for attempt in range(2):
        try:
            proposal = await agent.run_async(payload)
            critique = review_proposal(proposal)
            if not critique.accepted:
                return AccountingProposal(
                    status="typed_failure",
                    summary_he="ההצעה נעצרה בבדיקת הבטיחות.",
                    conflicts=critique.reasons,
                    error_code="CRITIC_REJECTED",
                )
            return proposal
        except Exception as error:
            last_error = error
            if attempt == 0:
                await __import__("asyncio").sleep(0.25)
    assert last_error is not None
    raise last_error
