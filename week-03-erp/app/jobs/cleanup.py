"""Inactive-user cleanup process, separate from the API.

python -m app.jobs.cleanup run        # once, now (manual use or an external scheduler)
python -m app.jobs.cleanup schedule   # keep running and clean up at the configured times
"""

import argparse
import asyncio
import logging
import signal
import sys
from datetime import datetime, timedelta
from typing import Final

from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.db.session import create_engine, create_session_factory
from app.jobs.scheduler import Schedule, run_on_schedule
from app.repositories import login_throttles as login_throttles_repo
from app.services.cleanup import CleanupResult, InactiveUserCleanup

logger = logging.getLogger(__name__)

_STATEMENT_TIMEOUT_MS: Final = 60_000


async def _main(command: str, settings: Settings) -> None:
    # The default statement timeout protects web requests; a batch may wait longer on a busy disk.
    engine = create_engine(
        settings.model_copy(update={"db_statement_timeout_ms": _STATEMENT_TIMEOUT_MS})
    )
    try:
        cleanup = InactiveUserCleanup(engine, settings)

        async def run(scheduled_for: datetime | None = None) -> CleanupResult:
            result = await cleanup.run(scheduled_for)
            await _delete_expired_throttles(engine, settings)
            return result

        if command == "run":
            await run()
        else:
            await run_on_schedule(
                run,
                Schedule.from_settings(settings),
                retry_seconds=settings.cleanup_retry_seconds,
                stop=_stop_on_termination(),
            )
    finally:
        await engine.dispose()


async def _delete_expired_throttles(engine: AsyncEngine, settings: Settings) -> None:
    """Housekeeping: ended login-throttle windows have no effect and would only pile up."""
    async with create_session_factory(engine)() as session:
        await login_throttles_repo.delete_expired(
            session, window=timedelta(seconds=settings.login_throttle_window_seconds)
        )
        await session.commit()


def _stop_on_termination() -> asyncio.Event:
    """Let a run in progress finish when the process manager asks the process to stop."""
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for signal_number in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(signal_number, stop.set)
        except NotImplementedError:  # Windows: Ctrl+C interrupts, and an open batch rolls back
            break
    return stop


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.jobs.cleanup", description=__doc__)
    parser.formatter_class = argparse.RawDescriptionHelpFormatter
    parser.add_argument("command", choices=["run", "schedule"])
    arguments = parser.parse_args()

    settings = get_settings()
    configure_logging(settings.log_level)
    try:
        asyncio.run(_main(arguments.command, settings))
    except KeyboardInterrupt:
        logger.info("cleanup process interrupted")
    except Exception:
        logger.exception("cleanup process failed")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
