from app.core.passwords import PasswordHasher
from tests.conftest import SettingsFactory


async def test_hash_and_verify_round_trip(make_settings: SettingsFactory) -> None:
    hasher = PasswordHasher(make_settings())
    password_hash = await hasher.hash("correct horse battery staple")

    assert password_hash.startswith("$argon2id$")
    assert "correct horse" not in password_hash
    assert (await hasher.verify(password_hash, "correct horse battery staple")).is_valid


async def test_rejects_wrong_password(make_settings: SettingsFactory) -> None:
    hasher = PasswordHasher(make_settings())
    password_hash = await hasher.hash("right-password")

    assert not (await hasher.verify(password_hash, "wrong-password")).is_valid


async def test_rejects_malformed_hash(make_settings: SettingsFactory) -> None:
    hasher = PasswordHasher(make_settings())

    assert not (await hasher.verify("not-a-hash", "anything")).is_valid


async def test_same_password_produces_unique_salted_hashes(
    make_settings: SettingsFactory,
) -> None:
    hasher = PasswordHasher(make_settings())

    assert await hasher.hash("same") != await hasher.hash("same")


async def test_flags_hash_for_rehash_when_parameters_change(
    make_settings: SettingsFactory,
) -> None:
    old_hash = await PasswordHasher(make_settings()).hash("password")
    stronger = PasswordHasher(make_settings(password_hash_time_cost=2))

    result = await stronger.verify(old_hash, "password")

    assert result.is_valid
    assert result.needs_rehash
