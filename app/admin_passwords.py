from hashlib import scrypt
from secrets import compare_digest, token_bytes


def _derive(password: str, salt: bytes) -> bytes:
    return scrypt(password.encode("utf-8"), salt=salt, n=2**15, r=8, p=3, maxmem=64 * 1024**2, dklen=32)


def hash_panel_password(password: str) -> str:
    salt = token_bytes(16)
    return f"scrypt-v1:{salt.hex()}:{_derive(password, salt).hex()}"


def verify_panel_password(password: str, stored: str) -> bool:
    try:
        version, salt_hex, digest_hex = stored.split(":")
        salt, digest = bytes.fromhex(salt_hex), bytes.fromhex(digest_hex)
    except ValueError:
        return False
    if version != "scrypt-v1" or len(salt) != 16 or len(digest) != 32:
        return False
    return compare_digest(_derive(password, salt), digest)
