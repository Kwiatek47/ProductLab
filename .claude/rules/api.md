---
paths:
  - "apps/api/**"
---

# Backend (`apps/api`)

- Jedna domena to jeden moduł NestJS, na przykład `auth`, `sessions`, `tasks`.
- Do bazy sięgaj tylko przez Prisma. Schemat zmieniaj tylko przez nową migrację Prisma. Nie edytuj migracji, które już istnieją.
- OpenAI i ElevenLabs wywołuj tylko z dedykowanego modułu, jednego na dostawcę. Pozostały kod nie importuje ich SDK. Dzięki temu testy mogą podmienić dostawcę.
- Testy nie wywołują prawdziwych API OpenAI ani ElevenLabs. Używaj mocków.
- Waliduj dane wejściowe każdego endpointu HTTP i każdego zdarzenia WebSocket.
- Klucze i hasła czytaj tylko ze zmiennych środowiskowych. Każdą nową zmienną dopisz do `.env.example` bez wartości.
- Nie zapisuj w logach kluczy API, haseł ani pełnych nagrań głosu.
