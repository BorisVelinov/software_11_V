"""Записва OpenAPI схемата, от която фронтендът генерира типовете си."""

import json
import sys
from pathlib import Path

from app.main import app
from app.schemas.social import Conversation, Notification

# Клиентът чете тези редове направо от Supabase (Realtime), не през API-то.
REALTIME_MODELS = (Conversation, Notification)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]  # cp1252 на Windows
    target = Path(sys.argv[1] if len(sys.argv) > 1 else "../frontend/openapi.json")
    schema = app.openapi()
    components = schema["components"]["schemas"]
    for model in REALTIME_MODELS:
        document = model.model_json_schema(
            mode="serialization", ref_template="#/components/schemas/{model}"
        )
        for name, definition in document.pop("$defs", {}).items():
            components.setdefault(name, definition)
        components[model.__name__] = document
    text = json.dumps(schema, ensure_ascii=False, indent=2)
    target.write_text(text + "\n", encoding="utf-8", newline="\n")
    print(f"Записано: {target}")


if __name__ == "__main__":
    main()
