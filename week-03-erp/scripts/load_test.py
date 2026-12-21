"""Lightweight concurrent load test for authentication, listings and analytics.

Run against a live server (never production):

    python scripts/load_test.py --base-url http://127.0.0.1:8000 \
        --email admin@example.com --password '...' --concurrency 50 --requests 2000
"""

import argparse
import asyncio
import statistics
import time
from collections import Counter
from collections.abc import Awaitable, Callable

import httpx

API = "/api/v1/auth"
ADMIN_READS = {
    "users": "/api/v1/users?search=user42",
    "attendance": "/api/v1/attendance",
    "customers": "/api/v1/analytics/customers",
}


def _report(name: str, latencies_ms: list[float], statuses: Counter[int], elapsed: float) -> None:
    ordered = sorted(latencies_ms)

    def percentile(p: float) -> float:
        return ordered[min(int(len(ordered) * p), len(ordered) - 1)]

    print(
        f"{name:<10} n={len(ordered):<5} rps={len(ordered) / elapsed:8.1f}  "
        f"mean={statistics.fmean(ordered):7.1f}ms  p50={statistics.median(ordered):7.1f}ms  "
        f"p95={percentile(0.95):7.1f}ms  "
        f"p99={percentile(0.99):7.1f}ms  max={ordered[-1]:7.1f}ms  statuses={dict(statuses)}"
    )


async def _run(
    name: str,
    total: int,
    concurrency: int,
    call: Callable[[int], Awaitable[httpx.Response]],
) -> None:
    semaphore = asyncio.Semaphore(concurrency)
    latencies: list[float] = []
    statuses: Counter[int] = Counter()

    async def one(index: int) -> None:
        async with semaphore:
            started = time.perf_counter()
            response = await call(index)
            latencies.append((time.perf_counter() - started) * 1000)
            statuses[response.status_code] += 1

    started = time.perf_counter()
    await asyncio.gather(*(one(i) for i in range(total)))
    _report(name, latencies, statuses, time.perf_counter() - started)


async def main(args: argparse.Namespace) -> None:
    limits = httpx.Limits(max_connections=args.concurrency)
    async with httpx.AsyncClient(base_url=args.base_url, limits=limits, timeout=30) as client:
        credentials = {"email": args.email, "password": args.password}

        async def do_login(_: int) -> httpx.Response:
            return await client.post(f"{API}/login", json=credentials)

        await _run("login", args.login_requests, args.concurrency, do_login)

        tokens = (await client.post(f"{API}/login", json=credentials)).json()
        headers = {"Authorization": f"Bearer {tokens['access_token']}"}

        async def do_me(_: int) -> httpx.Response:
            return await client.get(f"{API}/me", headers=headers)

        await _run("me", args.requests, args.concurrency, do_me)

        for name, url in ADMIN_READS.items():

            async def do_read(_: int, url: str = url) -> httpx.Response:
                return await client.get(url, headers=headers)

            await _run(name, args.admin_requests, args.concurrency, do_read)

        refresh_tokens = [
            (await client.post(f"{API}/login", json=credentials)).json()["refresh_token"]
            for _ in range(args.refresh_sessions)
        ]

        async def do_refresh(index: int) -> httpx.Response:
            return await client.post(
                f"{API}/refresh", json={"refresh_token": refresh_tokens[index]}
            )

        await _run("refresh", args.refresh_sessions, args.concurrency, do_refresh)

        async def do_health(_: int) -> httpx.Response:
            return await client.get("/health/ready")

        await _run("ready", args.requests, args.concurrency, do_health)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--email", required=True)
    parser.add_argument("--password", required=True)
    parser.add_argument("--concurrency", type=int, default=50)
    parser.add_argument("--requests", type=int, default=2000)
    parser.add_argument("--login-requests", type=int, default=100)
    parser.add_argument("--admin-requests", type=int, default=200)
    parser.add_argument("--refresh-sessions", type=int, default=200)
    asyncio.run(main(parser.parse_args()))
