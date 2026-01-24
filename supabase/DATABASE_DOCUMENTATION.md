# Database Documentation

This document describes the current database schema for the project. It is based on the applied Supabase migrations.

## Tables

### 1. `users`
Stores information about unique users in the system.

| Column | Type | Default | Nullable | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | uuid | `gen_random_uuid()` | NO | Primary Key |
| `name` | text | - | NO | User's full name |
| `email` | text | - | YES | User's email address |
| `pix_key` | text | - | YES | User's PIX key for payments |
| `created_at` | timestamptz | `now()` | YES | Timestamp of creation |
| `updated_at` | timestamptz | `now()` | YES | Timestamp of last update |

---

### 2. `user_providers`
Links users to external providers (e.g., Telegram, WhatsApp, Email). A user can have multiple providers.

| Column | Type | Default | Nullable | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | uuid | `gen_random_uuid()` | NO | Primary Key |
| `user_id` | uuid | - | YES | FK referencing `users.id` (Cascade Delete) |
| `provider` | text | - | NO | Provider name (e.g., 'telegram') |
| `provider_id` | text | - | NO | Unique ID from the provider |
| `username` | text | - | YES | Username on the provider platform |
| `metadata` | jsonb | `{}` | YES | Additional data from provider |
| `created_at` | timestamptz | `now()` | YES | Timestamp of creation |

**Constraints:**
- Unique constraint on `(provider, provider_id)`

---

### 3. `groups`
Represents a group where expenses are shared.

| Column | Type | Default | Nullable | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | uuid | `gen_random_uuid()` | NO | Primary Key |
| `provider` | text | - | NO | Provider creating the group (e.g., 'telegram') |
| `external_id` | text | - | NO | ID of the group in the external provider |
| `title` | text | - | YES | Title of the group |
| `created_at` | timestamptz | `now()` | YES | Timestamp of creation |
| `updated_at` | timestamptz | `now()` | YES | Timestamp of last update |

**Constraints:**
- Unique constraint on `(provider, external_id)`

---

### 4. `group_members`
Association table linking users to groups.

| Column | Type | Default | Nullable | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | uuid | `gen_random_uuid()` | NO | Primary Key |
| `group_id` | uuid | - | YES | FK referencing `groups.id` (Cascade Delete) |
| `user_id` | uuid | - | YES | FK referencing `users.id` (Cascade Delete) |
| `joined_at` | timestamptz | `now()` | YES | Timestamp when user joined |

**Constraints:**
- Unique constraint on `(group_id, user_id)`

---

### 5. `messages`
Stores messages received from providers, linked to users and groups.

| Column | Type | Default | Nullable | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | uuid | `gen_random_uuid()` | NO | Primary Key |
| `content` | text | - | NO | Message content |
| `type` | text | - | NO | Message type (e.g., 'text', 'image') |
| `provider` | text | - | NO | Provider name |
| `provider_user_id` | text | - | NO | Sender ID from provider |
| `provider_group_id` | text | - | YES | Group ID from provider (if applicable) |
| `user_id` | uuid | - | YES | FK referencing `users.id` (Set Null on Delete) |
| `group_id` | uuid | - | YES | FK referencing `groups.id` (Set Null on Delete) |
| `created_at` | timestamptz | `now()` | YES | Timestamp of creation |

---

### 6. `expenses`
Records expenses paid by a user within a group.

| Column | Type | Default | Nullable | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | uuid | `gen_random_uuid()` | NO | Primary Key |
| `group_id` | uuid | - | NO | FK referencing `groups.id` (Cascade Delete) |
| `paid_by_user_id` | uuid | - | NO | FK referencing `users.id` (Who paid) |
| `description` | text | - | NO | Description of the expense |
| `amount_cents` | int | - | NO | Amount in cents (must be > 0) |
| `category` | text | NULL | YES | Category: 'food', 'transport', 'accommodation', 'entertainment', 'shopping', 'services', 'health', 'other' |
| `created_at` | timestamptz | `now()` | YES | Timestamp of creation |
| `updated_at` | timestamptz | `now()` | YES | Timestamp of last update |

---

### 7. `settlements`
Represents a final transfer/payment between two users to settle debts.

| Column | Type | Default | Nullable | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | uuid | `gen_random_uuid()` | NO | Primary Key |
| `group_id` | uuid | - | NO | FK referencing `groups.id` (Cascade Delete) |
| `from_user_id` | uuid | - | NO | FK referencing `users.id` (Payer) |
| `to_user_id` | uuid | - | NO | FK referencing `users.id` (Receiver) |
| `amount_cents` | int | - | NO | Amount in cents (must be > 0) |
| `status` | text | 'pending' | NO | 'pending', 'paid', or 'cancelled' |
| `paid_at` | timestamptz | - | YES | Timestamp when payment was completed |
| `pix_code` | text | - | YES | PIX code string for payment |
| `created_at` | timestamptz | `now()` | YES | Timestamp of creation |
| `updated_at` | timestamptz | `now()` | YES | Timestamp of last update |

## Relationships Diagram

- **One User** can have **Many User Providers**.
- **One User** can belong to **Many Groups** (via `group_members`).
- **One Group** can have **Many Members**.
- **One Group** can have **Many Messages**.
- **One Group** can have **Many Expenses**.
- **One Group** can have **Many Settlements**.
- **Messages** link to **Users** (Sender) and **Groups** (Context).
- **Expenses** link to **Users** (Payer) and **Groups**.
- **Settlements** link to two **Users** (Payer/Receiver) and **Groups**.
