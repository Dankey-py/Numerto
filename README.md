# Numerto

A code-breaking duel for 2 to 4 players, in Swiss poster style.

**Play:** https://numerto.org

Every player hides a secret code. On your turn you guess a rival's code and learn one number: how many digits are right **and** in the right place. Nothing else.

```
Secret 4024
  4444 → 2   the 4s in slots 1 and 4 are in place
  0442 → 0   every digit is in the code, none in place
  4099 → 2   two in place, but you never learn which two
```

Crack a vault and its owner is out. The last vault standing wins.

## Modes

| Mode | Players |
|---|---|
| **Solo** | You against 1 to 3 bots |
| **Pass & play** | 2 to 4 people on one device, with a curtain between turns |
| **Host online** | Open a room and share the 5-letter code or invite link |
| **Join online** | Enter a room code |

You can play 1v1, 1v1v1 or 1v1v1v1, and mix people and bots freely. With three or more players, the host chooses **free aim** (pick your target each turn) or **ring** (always hit the next player).

### The bots

| Bot | Level | How it plays |
|---|---|---|
| Dicey | Random | Guesses at random and forgets almost everything |
| Penny | Noob | Counts digits first, then guesses sloppily |
| Combo | Pro | Always guesses a code that fits every clue |
| Abacus | Mega pro | Picks the guess that splits the remaining codes best |

## House rules (the host sets these)

- **Digit range:** any span from 0–9 down to two digits, e.g. only 1–6
- **Code length:** 3, 4 or 5
- **Repeats:** allowed or not
- **Think time:** none, 30, 20, 10 or 5 seconds per turn
- **Blood mode:** everyone gets 1 to 5 hearts. You lose a heart when you miss every digit too many guesses in a row (the host picks 2 to 6) or when your clock runs out. Each lost heart cuts your think time by 20%, down to a 3-second floor. Out of hearts means you bleed out.
- **Skills:** streaks of guesses with at least one hit earn skill balls. They drop into your skill column; on your turn, drag one onto any rival to throw it. Hold three at most, and wait two rounds between throws.
  - ×3 **Smoke** (煙): their next result is hidden from them
  - ×4 **Blindfold** (目隠し): one of their clues goes dark
  - ×5 **Jam** (封): they skip a turn
  - past ×5, every second pick earns another
- **Clues:** private (only the guesser and the defender see results) or open table
- **Assist:** a tracker grid that greys out digits the clues have ruled out

There are presets: Classic, Dice (1–6), Blitz (10 s, 3 hearts) and Blood bath (5 s, 2 hearts).

## Controls

| Key | Action |
|---|---|
| `0`–`9` | type a digit |
| `←` `→` | move between slots |
| `↑` `↓` or scroll | roll a slot |
| `Enter` | lock in |
| `[` `]` | switch target |
| `Esc` | clear |

## Online play

No game server is involved. Players reach each other in one of two ways, picked automatically:

1. **Direct:** a peer-to-peer WebRTC link through [PeerJS](https://peerjs.com/) and its free public broker, using public STUN servers (Cloudflare, Twilio, Google, Xiaomi) so the two networks can find each other.
2. **Relay:** if no direct link opens within 4 seconds (strict routers, mobile data, blocked STUN), the guest switches to a relay through public [Nostr](https://nostr.com/) relays (`nos.lol`, `relay.primal.net`, `nostr.mom`, `relay.damus.io`). Both sides only make outgoing secure WebSocket connections, so this works through any router. Messages are encrypted with AES-GCM under a key stretched from the room code, so the relays only see noise. They are sent as ephemeral events, which relays forward but don't store.

- The host's browser runs the match and sends each player only what they are allowed to see. A guest's code goes to the host's browser, so play with people you trust.
- If a guest drops, a bot plays their seat until they reconnect from the same tab.
- URL switches for testing: `?net=direct` (WebRTC only), `?net=relay` (relay only), `?net=bc` (two tabs of one browser, no network).
- `RELAY_LIVE=1 npx vitest run src/lib/net/relay.live.test.ts` checks each public relay end to end.

## Development

Needs Node 20.19 or later (22 recommended).

```bash
npm install
npm run dev      # dev server
npm test         # engine and bot tests
npm run check    # type check
npm run build    # production build in dist/
```

Built with Svelte 5, TypeScript and Vite. Every push to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

```
src/lib/engine/   rules, code space, match state machine, bots (no UI)
src/lib/net/      transports: PeerJS (direct), Nostr relay (fallback), BroadcastChannel (tests)
src/lib/ui/       screens and components
src/lib/session.svelte.ts   ties the match to the screens and the network
tools/sim/        simulations used to tune the bots
```

## License

MIT
