"""Дава (или отнема) админ права.

    python -m scripts.make_admin user@example.com
    python -m scripts.make_admin user@example.com --revoke

Правото се пази в app_metadata на потребителя в Supabase Auth (клиентът не може да го
променя). Потребителят трябва да излезе и да влезе отново, за да получи нов токен.
"""

import argparse
import sys

from dotenv import load_dotenv

from app.core.supabase import get_supabase_admin


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]  # cp1252 на Windows
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("email")
    parser.add_argument("--revoke", action="store_true")
    args = parser.parse_args()

    load_dotenv()
    admin = get_supabase_admin()
    user_id = admin.find_user_id(args.email)
    if user_id is None:
        raise SystemExit(f"Няма потребител с имейл {args.email}. Първо влезте веднъж в сайта.")
    admin.update_app_metadata(user_id, {"admin": not args.revoke})
    print(f"{args.email}: admin={not args.revoke}")


if __name__ == "__main__":
    main()
