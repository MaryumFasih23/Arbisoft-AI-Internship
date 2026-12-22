"""Daily cleanup, separate from the API: removes inactive users, deactivates staff with too
little activity on the previous business day, and deletes expired sessions.

python -m app.jobs.cleanup run        # once, now (ad hoc, or from cron)
python -m app.jobs.cleanup schedule   # keep running and clean up at the configured times
"""

import argparse
import asyncio
import logging
import signal
import sys
from datetime import datetime
from typing import Final

from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.db.session import create_engine
from app.jobs.scheduler import Schedule, run_on_schedule
from app.services.cleanup import CleanupResult, InactiveUserCleanup
from app.services.retention import purge_expired_data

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
            await purge_expired_data(engine, settings)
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
