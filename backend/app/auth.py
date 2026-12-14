"""Email + password login with JWT bearer tokens and three roles: sme, installer, gov."""
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import User

_bearer = HTTPBearer(auto_error=False)


# The accounts behind the one-click "View as" switch (made by scripts.seed).
DEMO_ACCOUNTS = {"installer": "installer@demo.suriajohor.my", "gov": "gov@demo.suriajohor.my"}


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    return bcrypt.checkpw(pw.encode(), hashed.encode())


def create_token(user: User) -> str:
    s = get_settings()
    payload = {"sub": str(user.id), "role": user.role,
               "exp": datetime.now(timezone.utc) + timedelta(hours=s.jwt_expiry_hours)}
    return jwt.encode(payload, s.jwt_secret, algorithm="HS256")


def create_bill_token(bill_id: int) -> str:
    """Proof that the caller is the one who uploaded this bill (works without an account)."""
    s = get_settings()
    exp = datetime.now(timezone.utc) + timedelta(hours=s.jwt_expiry_hours)
    return jwt.encode({"bill": bill_id, "exp": exp}, s.jwt_secret, algorithm="HS256")


def bill_token_matches(token: str | None, bill_id: int) -> bool:
    if not token:
        return False
    try:
        return jwt.decode(token, get_settings().jwt_secret, algorithms=["HS256"]).get("bill") == bill_id
    except jwt.PyJWTError:
        return False


def current_user_optional(creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
                          db: Session = Depends(get_db)) -> User | None:
    if creds is None:
        return None
    try:
        payload = jwt.decode(creds.credentials, get_settings().jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    if "sub" not in payload:  # e.g. a bill token is not a login
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    return db.get(User, int(payload["sub"]))


def current_user(user: User | None = Depends(current_user_optional)) -> User:
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Login required")
    return user


def require_role(*roles: str):
    def checker(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Requires role: {', '.join(roles)}")
        return user
    return checker
