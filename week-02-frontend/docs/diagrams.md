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
