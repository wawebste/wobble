# Wobbly Pencil

A draw-and-guess party game for tablets. One tablet hosts, the others join with a 4-letter code or by scanning a QR code. It is a plain website, so GitHub Pages can host it for free.

## Put it on GitHub

1. Create a new **public** repository on GitHub.
2. Choose **Add file > Upload files** and drag in everything from this folder, not the folder itself. `index.html` must sit at the top level.
3. Go to **Settings > Pages**. Under **Branch**, pick `main` and `/ (root)`, then **Save**.
4. After a minute or two the page shows your address, such as `https://yourname.github.io/your-repo/`.

## Play

1. Open the address on the host's tablet, type a name and tap **Host a game**.
2. On each other tablet, scan the QR code, or open the same address and type the room code.
3. Pick word lists, drawing tools and rules on the host's tablet, then tap **Start game**.

The person choosing a word gets 30 seconds and can tap **Pause** to stop the clock. The host can pause too.

Keep the game open and in front on the host's tablet, because it runs the clock and the scores. If it closes, reopen the site there and tap **Resume it**.

**Points, typed guesses:** first right answer 3, second 2, everyone after that 1. The drawer gets 2 when anyone gets it.
**Points, out loud:** the person who got it gets 3 and the drawer gets 2.
**Teams:** one team point per right answer.

## Avatars

Tap the face on the home screen, or your own face in the lobby, to change it. Pick a head, eyes, mouth, hair or hat, extras and background, or draw on it with **Draw on it**. **Start from blank** there gives you an empty square to draw your own from scratch. Each tablet remembers its avatar. During the game, the whole screen takes the background color of whoever is drawing.

## Drawings on the winner screen

The game keeps every drawing, and they all scroll across the winner screen with the word and who drew it. Tap one on a tablet to see it bigger. They stay until the next game starts. Blank pages are skipped.

## Leaderboard

Every finished game adds to the leaderboard: wins, total points, best game and games played, for all time or just today. A game where nobody scores isn't counted. People are matched by name, so use the same name each time.

GitHub Pages can't store data, so the scores live on the tablets. When a tablet joins a room, the host sends it the leaderboard, and it gets an update after each game. Host from the same tablet when you can. If a different one hosts, pick one that was in the last game so it has the full history. Clearing a tablet's browser data erases its copy.

To start over, open **Leaderboard** and tap **Clear the leaderboard** on the host's tablet. Tablets in the room clear those games too.

## Show it on a TV

A TV can show the drawing, the clock and the scores while everyone plays on tablets. It only watches: it takes no seat, can't guess, and never receives the secret word. Up to 4 screens can watch one room.

**Steam Deck or Steam Machine:** open `https://wawebste.github.io/wobble/steam/` for the steps. In short, switch to Desktop Mode, open Konsole and run:

```
curl -fsSL https://wawebste.github.io/wobble/steam/install.sh | bash
```

This installs Google Chrome from Flathub if it isn't there, lets it read your controllers, and adds **Wobbly Pencil TV** to your Steam library. Then, in Gaming Mode:

1. Start **Wobbly Pencil TV** from **Non-Steam** in your library.
2. Enter the room code from the host's tablet with the controller. Up and down change the letter, right moves on.
3. Choose **Show the game**. Press B later to switch to another room.

If the controller does nothing, open its settings for Wobbly Pencil TV and pick a **Gamepad** layout. If the screen goes dark during a game, lengthen the dim and sleep times in the Steam device's settings. For library artwork, use the pictures saved in `Pictures/Wobbly Pencil`.

To remove it, run the same command with ` -s -- --remove` added after `bash`.

**Any other TV or computer:** open the game's address with `?tv` on the end in a web browser.

## Make it yours

Most things are in the host's screen: word lists, tools, colors, brush sizes, paper, stamps, game name, room color and rules. Changes save on that tablet.

To make them the default for every tablet, open **Save and share**, tap **Download setup.json**, and upload that file to the repository over the old one. New word lists you add there show up on every tablet the next time it opens the site. Otherwise, a tablet that already has its own saved changes keeps them until you tap **Go back to the site's setup** there.

You can also edit `setup.json` by hand. Write `couch|sofa` to accept either answer; the first one is shown to the drawer.

### Pictures beside words

The person choosing a word sees a small drawing next to it. All the built-in words have one, and words you add get one when the game recognizes them. To choose the picture yourself, type an emoji after the word, like `Grandma 👵`. Only the word is shown. You can turn pictures off in **Rules**.

| File | What it does |
| --- | --- |
| `setup.json` | Default word lists, drawing kit, name and rules |
| `style.css` | Colors, fonts and layout |
| `draw.js` | Drawing tools and toolbar |
| `avatar.js` | Avatar parts and colors |
| `steam/` | SteamOS installer, setup page and artwork |
| `pics.js`, `pics/` | The drawings shown beside words |
| `game.js` | Turns, scoring, answer checking |
| `relay.js` | The backup path when devices can't connect directly |
| `app.js` | Screens and connections |

## How tablets connect

The devices talk directly to each other. A free public service (PeerJS) introduces them, so every device needs internet access when it joins.

Some networks block direct connections. If one hasn't opened after 5 seconds, the game switches to a backup path through free public relay servers (HiveMQ, then EMQX). Everything sent that way, such as names, guesses and drawings, is encrypted with a key made from the room code. The key is only as strong as a 4-letter code, so treat it as privacy for a party game, not for secrets. These are free test services that can be slow or go offline.

To turn the backup off, add `<script>window.RELAY_BROKERS = [];</script>` in `index.html` above the line that loads `relay.js`.

If a tablet or TV can't join:

- Refresh the page on every device, starting with the host, so they all run the same version.
- Put every tablet on the same Wi-Fi. Guest, school and office networks often block tablets from reaching each other.
- Turn off any VPN.
- Use a current Chrome, Silk, Safari or Edge.

Anyone who has the site address and a room code can join, so use **Lock room** once everyone is in.

### Your own connection server (optional)

To use your own PeerJS server or a TURN relay for difficult networks, add this in `index.html` above the line that loads `app.js`:

```html
<script>
  window.PEER_OPTIONS = { host: 'your-server.example', port: 443, secure: true, path: '/' };
</script>
```

## Credits

Most of the pictures beside words are by [OpenMoji](https://openmoji.org/), the open-source emoji and icon project, license [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), with file sizes reduced. Files in `pics/` that start with `own-` were drawn for this game.

Includes PeerJS (MIT), qrcode-generator (MIT), and the fonts Bagel Fat One and Gabarito (SIL Open Font License).
