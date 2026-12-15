# Wolf at the Table

An online version of One Night Ultimate Werewolf for 3 to 10 friends, with 3D characters, live voice and a narrator. The website runs on GitHub Pages. The game server runs on Cloudflare. Both fit in the free plans.

## Put it online

**1. Put this folder on GitHub.** Make a new repository and upload everything in this folder, keeping the folders as they are. On a free GitHub account the repository has to be public for GitHub Pages to work.

**2. Start the game server on Cloudflare.**

1. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com) and open **Workers & Pages**.
2. Choose **Create application**, then **Get started** next to **Import a repository**.
3. Pick your GitHub account and this repository.
4. Keep the project name exactly `wolf-at-the-table`. It has to match the `name` in `wrangler.jsonc`.
5. Leave the build command empty and the deploy command as `npx wrangler deploy`, then choose **Save and Deploy**.
6. When it's done, open the address that ends in `workers.dev`. It should say "The game server is running."

**3. Tell the website where the server is.** Open `docs/config.js`, put that address between the quotes after `SERVER_URL`, and save (commit) the file:

```js
SERVER_URL: 'https://wolf-at-the-table.yourname.workers.dev',
```

**4. Turn on the website.** In the GitHub repository go to **Settings → Pages**. Under **Build and deployment** choose **Deploy from a branch**, then `main` and `/docs`, and save. After a minute or so the same page shows your website's address.

Open that address, make a character, start a server, and send your friends the link.

Every change you push updates both halves by itself. The website can take up to ten minutes to show a change, because browsers keep old files for a while.

## Try it without friends

- **Practice alone** on the start screen plays a full round against dummy players. It needs no server. In **Settings → Dummies** you can choose how fast they play and which card you're dealt.
- **Online, alone:** start a server and add dummies from the same settings.
- **Two of you on one computer:** open the link in a second tab and choose **Join as a second player**.
- **Before putting it online:** run `npx serve docs` in this folder and open the address it prints. Opening `index.html` by double-clicking doesn't work, because browsers block that kind of page.

## Things you can change

| What | Where |
|---|---|
| The game's title | `TITLE` in `docs/config.js` |
| Which websites may use your server | `ALLOWED_ORIGINS` in `wrangler.jsonc`. `*` means any. To allow only yours, use `https://yourname.github.io` |
| The narrator's lines | `LINES` in `docs/shared/narration.js`. A changed line is recorded again the next time it's needed |
| Suggested decks | `SUGGESTED` in `docs/shared/roles.js` |

## Voice chat

Voices go straight from player to player, so they cost nothing and don't pass through your server. All microphones and speakers are cut at night.

Some networks (many offices and schools, some phone carriers) block direct connections. If a friend can't hear anyone, add Cloudflare's relay. It's free for the first 1,000 GB a month, but Cloudflare may ask for a payment card.

1. In the Cloudflare dashboard, find **Realtime**, then **TURN**, and create a key. It shows a key ID and an API token.
2. Open the `wolf-at-the-table` Worker, go to **Settings → Variables and Secrets**, and add two secrets: `TURN_KEY_ID` and `TURN_KEY_API_TOKEN`.

## The narrator

Cloudflare's voice model records each line the first time a game needs it, and the server keeps the recording. Recording all four voices uses about 8,000 of the 10,000 free units an account gets each day, once. If a recording can't be made, or the website runs without a server, each player's own device reads the line aloud instead.

Every player can switch the narrator on or off for their own device, under the speaker button. When you're all in one room, leave it on for one device.

If an iPhone stays silent, tap any button once: phones only allow sound after a tap.

## Playing in one room

Everyone who is asleep gets a silent game of matching cards, so a busy thumb says nothing about who is awake. It stops by itself when your role is called, and your cards are waiting where you left them afterwards.

- **It looks like a turn.** The panel, the table and the cards sit in the same places, and the screen takes on the table's own light, so the glow on your face doesn't change when you wake.
- **It sounds like nothing.** At night a device never makes a sound that only its owner would hear. The wind, the narrator and the sound of nightfall are the same for everyone.
- **It tells nobody.** Nothing about the matching game leaves the device, not even a score, because a low score would show who had been busy.
- When you've finished your role early, or only had something to look at, **Back to the cards** lets you go on playing while your time runs out.

The host can switch the matching cards off in **Settings → Time**. The night then looks like it did before, with the fog and the big clock.

## Rulings

Groups often play these points differently. This is how the game decides them:

- The night always lasts exactly as long as the settings say, also for roles that are lying in the center.
- Everyone with the most votes dies, ties included. If nobody gets more than one vote, nobody dies.
- You can't vote for yourself. A player who doesn't vote in time casts no vote. (That second part is a house rule: at a real table everyone has to point.)
- If the Hunter dies, the player they voted for dies too.
- No Werewolf among the players: the village wins if nobody dies. If the Minion is the only one who dies, nobody wins. If the Tanner dies, the Tanner and the Minion both win.
- If the Tanner dies and no Werewolf does, the Werewolves and the Minion lose.
- The Doppelgänger copies a card and uses its ability right away. She gets a longer turn for it, in every game that includes her. If someone moves her card, it keeps the role she copied. A Doppelgänger card that comes from the center counts as a Villager.
- The Drunk and the Doppelgänger have no choice about acting. If their time runs out, the game picks for them at random. Every other role simply does nothing.

## Good to know

- A dropped player keeps their seat and card, and gets both back on returning. If the host is gone for 20 seconds, the host role moves to someone else.
- An empty server is deleted after 15 minutes.
- Profiles live in the browser. **Use this profile elsewhere** on the start screen gives a recovery code that brings the name, picture and character to another device.
- People who join during a round watch until the next one. They see no secrets.

## What's in here

| Folder | Contents |
|---|---|
| `docs/` | The website |
| `docs/shared/` | The rules, timing and dummy players. The server and solo practice both run these same files |
| `server/` | The Cloudflare side: connections, saved rooms, recordings and profiles |
| `tools/` | Tests (`npm test`) and the scripts that packed the characters and the 3D library |

## Credits

- Characters and their basic movements: [KayKit Adventurers](https://github.com/KayKit-Game-Assets/kaykit-character-pack-adventures-1.0) by Kay Lousberg, CC0
- 3D: [Three.js](https://threejs.org), MIT License
- Lettering: Grenze and Grenze Gotisch by Omnibus-Type, SIL Open Font License

One Night Ultimate Werewolf is a game by Ted Alspach and Akihisa Okui, published by Bezier Games. This is an unofficial fan project with its own art, narration and wording, and it isn't connected to them.
