from dataclasses import dataclass

import anyio
from anyio import to_thread
from argon2 import PasswordHasher as Argon2Hasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import Settings


@dataclass(frozen=True, slots=True)
class VerificationResult:
    is_valid: bool
    needs_rehash: bool = False


class PasswordHasher:
    """Argon2id hashing executed off the event loop with bounded concurrency.

    Argon2 is deliberately CPU- and memory-hard; running it inline would block every other
    request on the worker. The capacity limiter caps peak memory at
    `max_concurrency * memory_cost` no matter how many logins arrive at once.
    """

    def __init__(self, settings: Settings) -> None:
        self._hasher = Argon2Hasher(
            time_cost=settings.password_hash_time_cost,
            memory_cost=settings.password_hash_memory_cost_kib,
            parallelism=settings.password_hash_parallelism,
        )
        self._limiter = anyio.CapacityLimiter(settings.password_hash_max_concurrency)
        # Verifying against this hash when a user does not exist keeps response time
        # independent of whether the email is registered (prevents user enumeration).
        self._dummy_hash = self._hasher.hash("timing-equalisation-placeholder")

    async def hash(self, password: str) -> str:
        return await to_thread.run_sync(self._hasher.hash, password, limiter=self._limiter)

    async def verify(self, password_hash: str, password: str) -> VerificationResult:
        return await to_thread.run_sync(
            self._verify_sync, password_hash, password, limiter=self._limiter
        )

    async def verify_dummy(self, password: str) -> None:
        await self.verify(self._dummy_hash, password)

    def _verify_sync(self, password_hash: str, password: str) -> VerificationResult:
        try:
            self._hasher.verify(password_hash, password)
        except (VerificationError, InvalidHashError):
            return VerificationResult(is_valid=False)
        return VerificationResult(
            is_valid=True, needs_rehash=self._hasher.check_needs_rehash(password_hash)
        )
