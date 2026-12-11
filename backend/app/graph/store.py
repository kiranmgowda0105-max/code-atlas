"""In-memory analysis store (no database needed for the prototype)."""
from __future__ import annotations

import threading
from collections import OrderedDict

from .model import CodeGraph

_MAX = 24
_lock = threading.Lock()
_graphs: "OrderedDict[str, CodeGraph]" = OrderedDict()


def put(g: CodeGraph) -> None:
    with _lock:
        _graphs[g.id] = g
        _graphs.move_to_end(g.id)
        while len(_graphs) > _MAX:
            _graphs.popitem(last=False)


def get(analysis_id: str) -> CodeGraph | None:
    with _lock:
        g = _graphs.get(analysis_id)
        if g is not None:
            _graphs.move_to_end(analysis_id)
        return g
