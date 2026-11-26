from pathlib import Path
import secrets, string
root=Path(__file__).resolve().parent
env=root/".env"
if env.exists():
    print(".env already exists; keeping current administrator settings.")
else:
    alphabet=string.ascii_letters+string.digits+"!@#$%_-"
    password="".join(secrets.choice(alphabet) for _ in range(20))
    secret=secrets.token_urlsafe(48)
    env.write_text(
        "NARKHAD_ADMIN_USER=borhan\n"
        f"NARKHAD_ADMIN_PASSWORD={password}\n"
        f"NARKHAD_SECRET={secret}\n"
        "REFRESH_SECONDS=300\n",
        encoding="utf-8"
    )
    print("\\nNARKHAD administrator credentials (save them securely):")
    print("Username: borhan")
    print("Password: "+password)
    print("\\nThese credentials are stored in .env. Never upload .env to GitHub.")
