# Diagrams

## Entity relationship

Each message has exactly one sender and one receiver, and both point to a user. A user can send and receive many messages. A conversation is not stored separately: it is the set of messages exchanged between two user ids.

```mermaid
erDiagram
    USER ||--o{ MESSAGE : sends
    USER ||--o{ MESSAGE : receives
    USER {
        string id PK
        string name
        string avatar
    }
    MESSAGE {
        string id PK
        string senderId FK
        string receiverId FK
        string content
        string createdAt
        string updatedAt "optional, set on edit"
    }
```

Design notes:

- Ids are strings, so readable seed ids (`maryum`) and generated ids (UUIDs from a real backend) fit the same type.
- Dates are ISO 8601 strings in UTC. They sort correctly as text and survive JSON round trips.
- `updatedAt` only exists after an edit, so "edited" is derived from its presence instead of a separate flag.
- Adding group chats later would mean a `conversations` table and a `conversationId` on messages, without changing users.

## Application architecture

Data flows in one direction. Components never call the API directly: they dispatch thunks, thunks call the API, reducers update the store, and selectors feed the new state back to components.

```mermaid
flowchart LR
    subgraph UI[React components]
        P[ProfilePage] --> C[ChatPage]
        C --> L[MessageList / MessageBubble]
        C --> M[MessageComposer / MessageEditor]
    end

    subgraph Store[Redux store]
        T[Thunks<br/>fetch, send, edit, delete]
        R[Reducers<br/>usersSlice, messagesSlice]
        S[(State)]
        Sel[Selectors]
    end

    subgraph API[API layer]
        I{{MessengerApi}}
        H[httpApi<br/>Fetch + JSON Server]
        LS[localApi<br/>localStorage demo]
    end

    M -- dispatch --> T
    L -- dispatch --> T
    T -- calls --> I
    I --> H
    I --> LS
    T -- fulfilled / rejected actions --> R
    R --> S
    S --> Sel
    Sel -- useAppSelector --> L
    Sel -- useAppSelector --> C
```

`src/api/index.ts` picks the adapter: `httpApi` when `VITE_API_URL` is set (local development with JSON Server), `localApi` otherwise (the static GitHub Pages build).
