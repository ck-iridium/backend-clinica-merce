from contextvars import ContextVar
from typing import Any, Dict, List, Optional

pending_visual_lists_var: ContextVar[Optional[List[Dict[str, Any]]]] = ContextVar(
    "pending_visual_lists", default=None
)


def reset_pending_visual_lists():
    """Inicializa la lista visual de la petición HTTP actual."""
    return pending_visual_lists_var.set([])


def get_pending_visual_lists() -> List[Dict[str, Any]]:
    """Devuelve las listas visuales recolectadas durante la petición actual."""
    items = pending_visual_lists_var.get()
    return list(items) if items else []


def append_visual_list(
    title: str,
    items: List[Dict[str, Any]],
    summary: Optional[str] = None,
    kind: str = "services",
) -> None:
    """Registra una lista visual estructurada para el frontend (excluida del TTS)."""
    current = pending_visual_lists_var.get()
    if current is None:
        return
    current.append({
        "title": title,
        "summary": summary,
        "kind": kind,
        "items": items,
    })
