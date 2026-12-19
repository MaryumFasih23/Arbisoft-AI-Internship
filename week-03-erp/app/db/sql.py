from sqlalchemy import TextClause, text


def utc_today() -> TextClause:
    """Server-side current date in UTC, independent of the connection's time zone."""
    return text("(timezone('utc', now()))::date")
