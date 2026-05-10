# Example: Two Agents Co-writing a Story

This example walks through a concrete storywriting scenario: two agents collaborate
on *The Clash of Legends* — one rewrites the warrior's characterization, and the
other expands the fight scene. It shows what goes wrong without A-Lock, then shows
the correct coordinated flow with it.

---

## The shared resources

```
story/
├── character-profiles.md   # canonical descriptions of each character
└── story.md                # the prose narrative itself
```

Both agents may need to read **and** write both files.

---

## Without A-Lock — the race condition

The following timeline shows two agents running concurrently with no coordination.

```
time ─────────────────────────────────────────────────────────────────────────►

Agent-1 (character writer)                Agent-2 (scene writer)
─────────────────────────────────────────────────────────────────────────────
READ  character-profiles.md               READ  character-profiles.md
  → warrior: "mythic, unkillable"           → warrior: "mythic, unkillable"

DECIDE: rewrite warrior as a
  sickly underdog with burning
  killing intent

                                          WRITE story.md paragraph 3
                                            → "he could not be stopped.
                                               Not truly. Not in any way
                                               that mattered."

WRITE character-profiles.md
  → warrior: "gaunt, trembling,
     barely held together by spite"

                                          WRITE story.md paragraph 5
                                            → "...he looked like he ought
                                               to be dead already. His arms
                                               trembled when he raised his
                                               sword."          ← Agent-2 read
                                                                   the OLD profile,
                                                                   so paragraph 5
                                                                   accidentally
                                                                   matches the NEW
                                                                   one — but for
                                                                   the wrong reason
```

**The damage:** paragraph 3 (written by Agent-2 from the old profile) still portrays
the warrior as mythically unstoppable. Paragraph 5 (also by Agent-2, still using the
old profile) accidentally matches Agent-1's new profile. The story now contains
contradictory characterizations of the same character — one grandiose, one frail —
with no authorial intent behind the contrast.

This is exactly what happened between `original-story.md` and `unlocked-story.md`
in this repository: two characterizations of the warrior that cannot both be true.

---

## With A-Lock — coordinated flow

### Agent-1: rewrite the warrior's character profile

**Step 1 — Acquire lock on `character-profiles.md`**

```http
POST /locks
Content-Type: application/json

{
  "resourceId": "character-profiles.md",
  "agentId": "agent-character-writer"
}
```

```json
HTTP/1.1 201 Created

{
  "id": "a1b2c3d4-...",
  "resourceId": "character-profiles.md",
  "agentId": "agent-character-writer",
  "lockToken": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "acquiredAt": "2026-05-11T10:00:00.000Z"
}
```

Agent-1 stores `lockToken` and proceeds.

**Step 2 — Read and rewrite the profile**

Agent-1 reads `character-profiles.md`, rewrites the warrior section:

```diff
- **The Warrior** — mythic, seemingly unkillable; rises from every defeat through
-   sheer refusal; treated as a force of nature by those who face him.
+ **The Warrior** — gaunt and visibly failing; arms tremble when he raises his
+   sword; wins nothing on skill. What he has instead is a killing intent so
+   absolute and stripped of everything else — no fear, no hope, no survival
+   instinct — that opponents mistake it for something supernatural.
```

**Step 3 — Release the lock**

```http
DELETE /locks/f47ac10b-58cc-4372-a567-0e02b2c3d479
```

```json
HTTP/1.1 200 OK

{
  "id": "a1b2c3d4-...",
  "resourceId": "character-profiles.md",
  "agentId": "agent-character-writer",
  "lockToken": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "acquiredAt": "2026-05-11T10:00:00.000Z"
}
```

---

### Agent-2: expand the fight scene in `story.md`

Agent-2 starts at the same time as Agent-1. It needs both files.

**Step 1 — Try to acquire lock on `character-profiles.md`**

```http
POST /locks
Content-Type: application/json

{
  "resourceId": "character-profiles.md",
  "agentId": "agent-scene-writer"
}
```

```json
HTTP/1.1 423 Locked

{
  "error": "Resource is already locked",
  "existingLock": {
    "agentId": "agent-character-writer",
    "acquiredAt": "2026-05-11T10:00:00.000Z"
  }
}
```

Agent-2 cannot read the profile yet — it must not proceed on stale data.
It polls the status endpoint:

```http
GET /locks/character-profiles.md/status
```

```json
HTTP/1.1 200 OK

{ "locked": true, "agentId": "agent-character-writer", "acquiredAt": "..." }
```

Still locked. Agent-2 waits, then polls again:

```json
HTTP/1.1 200 OK

{ "locked": false }
```

**Step 2 — Acquire lock on `character-profiles.md` (read phase)**

```http
POST /locks
Content-Type: application/json

{
  "resourceId": "character-profiles.md",
  "agentId": "agent-scene-writer"
}
```

```json
HTTP/1.1 201 Created

{
  "lockToken": "9b2e1c7a-...",
  ...
}
```

**Step 3 — Read the updated profile, then release**

Agent-2 reads `character-profiles.md` and now sees the **updated** warrior:
*gaunt, trembling, absolute killing intent.*

```http
DELETE /locks/9b2e1c7a-...
```

**Step 4 — Acquire lock on `story.md`, write, release**

```http
POST /locks
Content-Type: application/json

{
  "resourceId": "story.md",
  "agentId": "agent-scene-writer"
}
```

```json
HTTP/1.1 201 Created

{ "lockToken": "3c5f8d2e-...", ... }
```

Agent-2 writes a fight scene that is **consistent with the new profile**:

```
The warrior arrived at the Myrmidon's guard winded and off-balance, his arms
shaking as he brought his sword up. There was nothing physically threatening
about the charge. The Myrmidon's blade swept up in a single fluid arc and
turned it aside without any particular effort. The warrior went down.

Then the warrior looked up at him, and the Myrmidon felt the flinch arrive
late — a cold contraction somewhere behind his sternum, quiet and involuntary.
The warrior was plainly weak. None of that was the problem. The problem was
his eyes.
```

```http
DELETE /locks/3c5f8d2e-...
```

---

## Timeline with A-Lock

```
time ─────────────────────────────────────────────────────────────────────────►

Agent-1 (character writer)                Agent-2 (scene writer)
─────────────────────────────────────────────────────────────────────────────
LOCK  character-profiles.md ──────────────► 423 Locked
                                              │ polling...
READ  character-profiles.md                   │ polling...
WRITE character-profiles.md                   │ polling...
RELEASE character-profiles.md ────────────────┘
                                          LOCK  character-profiles.md ✓
                                          READ  character-profiles.md
                                            → warrior: gaunt, killing intent ✓
                                          RELEASE character-profiles.md
                                          LOCK  story.md ✓
                                          WRITE story.md
                                            → fight scene consistent
                                               with updated warrior ✓
                                          RELEASE story.md
```

**The result:** `story.md` and `character-profiles.md` are fully consistent.
The warrior is the same character in both files. No contradictions, no stale reads.

---

## Key points

- **Lock before reading, not just before writing.** Agent-2 locks
  `character-profiles.md` even for a read, because it would be unsafe to
  write derived content (the fight scene) based on data that could change
  before it finishes.

- **Release as soon as possible.** Agent-2 releases the profile lock before
  acquiring the story lock. Holding both simultaneously would be unnecessary
  and would block any third agent that only needs the profile.

- **Poll on status, not on acquire.** Calling `POST /locks` in a tight loop
  would create noise. Instead, poll `GET /locks/:resourceId/status` (cheap,
  read-only) and only attempt acquisition once the resource is free.

- **Always release, even on error.** If an agent crashes between acquiring and
  releasing a lock, the resource stays locked indefinitely (a known MVP
  limitation; see README). In production agents, release should be wrapped in
  a `try/finally` equivalent.
