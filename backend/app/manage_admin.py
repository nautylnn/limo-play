from argparse import ArgumentParser
from getpass import getpass

from pydantic import ValidationError

from .access import Credentials
from .account_store import AccountStore, Conflict
from .settings import get_settings


def main() -> None:
    parser = ArgumentParser(description="Create a Limo Play administrator from the server console.")
    parser.add_argument("username")
    args = parser.parse_args()
    password = getpass("Admin password (at least 8 characters): ")
    if password != getpass("Confirm password: "):
        parser.exit(1, "Passwords do not match.\n")
    try:
        credentials = Credentials(username=args.username, password=password)
        store = AccountStore(get_settings())
        store.initialize()
        store.create_account(credentials.username, credentials.password, role="admin")
    except ValidationError:
        parser.exit(1, "Use 3–32 lowercase letters, numbers or underscores and an 8–128 character password.\n")
    except Conflict as error:
        parser.exit(1, str(error) + "\n")
    print("Administrator created.")


if __name__ == "__main__":
    main()
