from datetime import timedelta
from ipaddress import IPv4Address, IPv6Address, IPv6Network

from sqlalchemy import case, delete, exists, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LoginThrottle

type ClientAddress = IPv4Address | IPv6Address


def _throttle_key(address: ClientAddress) -> ClientAddress:
    """One IPv6 subscriber controls a whole /64 network, so its addresses count together."""
    if isinstance(address, IPv6Address):
        return address.ipv4_mapped or IPv6Network((address, 64), strict=False).network_address
    return address


async def is_throttled(
    session: AsyncSession, address: ClientAddress, *, max_failures: int, window: timedelta
) -> bool:
    return bool(
        await session.scalar(
            select(
                exists().where(
                    LoginThrottle.client == _throttle_key(address),
                    LoginThrottle.failures >= max_failures,
                    LoginThrottle.window_started_at > func.now() - window,
                )
            )
        )
    )


async def record_failure(
    session: AsyncSession, address: ClientAddress, *, window: timedelta
) -> None:
    """Count a failed login atomically, starting a new window if the last one has passed."""
    has_ended = LoginThrottle.window_started_at <= func.now() - window
    await session.execute(
        insert(LoginThrottle)
        .values(client=_throttle_key(address))
        .on_conflict_do_update(
            index_elements=["client"],
            set_={
                "failures": case((has_ended, 1), else_=LoginThrottle.failures + 1),
                "window_started_at": case(
                    (has_ended, func.now()), else_=LoginThrottle.window_started_at
                ),
            },
        )
    )


async def delete_expired(session: AsyncSession, *, window: timedelta) -> None:
    await session.execute(
        delete(LoginThrottle).where(LoginThrottle.window_started_at <= func.now() - window)
    )
