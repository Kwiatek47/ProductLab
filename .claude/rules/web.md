---
paths:
  - "apps/web/**"
---

# Frontend (`apps/web`)

- Whiteboard buduj tylko na React Flow. Nie dodawaj innej biblioteki do diagramów ani canvasu.
- Style pisz tylko w Tailwind CSS. Nie dodawaj CSS-in-JS ani biblioteki komponentów bez zgody autora.
- Nie umieszczaj kluczy API w kodzie frontendu ani w jego zmiennych środowiskowych. Wszystko, co trafia do bundla, jest publiczne.
- `web` rozmawia tylko z `api`. Nie łączy się z PostgreSQL ani Redis.
- Typy danych wymienianych z `api` (odpowiedzi HTTP, zdarzenia WebSocket) muszą być zgodne z kontraktami ze specyfikacji w `docs/specs/`.
