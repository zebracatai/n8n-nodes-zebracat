# n8n-nodes-zebracat

The [Zebracat](https://www.zebracat.ai/?utm_source=github&utm_medium=referral&utm_campaign=dev-listings) node for [n8n](https://n8n.io). Zebracat is an AI video generator with an API: give it an idea, a script or a link to an article, and it plans a short video with voiceover and captions, tells you the price, and makes it once you say yes. With this node, text to video becomes one step in any n8n workflow, so you can run faceless YouTube Shorts, TikTok and Reels channels on autopilot, turn new blog posts into videos, or make a video for every product in a sheet.

API reference: [docs.zebracat.ai](https://docs.zebracat.ai)

## Install

In n8n, open **Settings > Community Nodes**, select **Install a community node**, and enter:

```
n8n-nodes-zebracat
```

Newer self-hosted n8n versions install only n8n-verified community nodes from that screen. Until this node is verified, start n8n with `N8N_UNVERIFIED_PACKAGES_ENABLED=true` to install it there.

Self-hosted from the command line instead: run `npm install n8n-nodes-zebracat` in `~/.n8n/nodes`, then restart n8n. n8n's [community node guide](https://docs.n8n.io/integrations/community-nodes/installation/) has the details.

## Sign in

Pick one when you add the credential in n8n:

- **Your Zebracat account**: add a **Zebracat OAuth2 API** credential, select **Connect**, and sign in on the Zebracat page that opens. Videos spend your plan's credits. Needs n8n 2.49.0 or later (on n8n 3, 3.2.2 or later).
- **An API key**: make a key on the [Developers page](https://studio.zebracat.ai/developers), then add a **Zebracat API** credential and paste it. Videos are paid from the API balance on that page.

Planning and quotes are free with both.

## Operations

The **Zebracat** node works on videos:

| Operation | What it does | Spends money? |
|---|---|---|
| Create | Plans a video from an idea, your script, or a link. Options: shape (9:16, 16:9, 1:1), length, kind of footage, spoken language, quality, voice. | No |
| Quote | The exact price of a planned video, or an estimate for a brief before anything is created. | No |
| Generate | Makes a planned video, only if the exact price is known, your balance or credits cover it, and it is at or under the price limit you set. | Yes, up to your limit |
| Get | The video's stage, plan, price and, once made, the MP4 link and the link to open it in the Zebracat editor. | No |
| Wait | Checks the video until the plan is ready or the MP4 is finished, then passes it on. | No |

The **Zebracat Trigger** node starts a workflow when a video's plan is ready, the plan has a question, a video starts, finishes or fails, or your API balance runs low. n8n registers its webhook with Zebracat when you activate the workflow and removes it when you deactivate it. Every delivery's signature is checked.

The node can also be used as a tool by n8n's AI Agent.

## Example workflow

A video from every new row in a sheet, posted only after the price is checked:

1. **Google Sheets Trigger**: a new row with a topic.
2. **Zebracat > Create**: brief `{{ $json.topic }}`, shape vertical, 30 seconds.
3. **Zebracat > Wait**: until the plan is ready.
4. **Zebracat > Generate**: a price limit in US dollars, such as 30. The plan's `priceUsd` says what this video costs; above the limit nothing is made. Signed in with your account, the limit and the price (`priceCredits`) are in credits.
5. **Zebracat > Wait**: until the video is finished.
6. Send `videoUrl` wherever it should go: Slack, Drive, YouTube.

To keep a person in the loop, put an approval step (Slack, email or a form) between Wait and Generate, and show the plan's `title` and `priceUsd` (`priceCredits` with your account).

## Output

Create, Get, Generate and Wait return one flat item per video:

| Field | Meaning |
|---|---|
| `id` | The video ID. Pass it to Quote, Generate, Get and Wait. |
| `phase` | `planning`, `needs_input`, `plan_ready`, `generating`, `rendering`, `completed`, `failed` or `cancelled` |
| `title`, `seconds`, `mediaType`, `language` | The plan |
| `planVersion` | The plan version that Generate films |
| `priceUsd`, `priceCredits`, `priceExplained`, `balanceCoversPrice` | The price, once the plan is ready. `priceUsd` is empty when you sign in with your account. |
| `question` | The plan's question, when `phase` is `needs_input` |
| `videoUrl` | The MP4, once `completed` |
| `editorUrl` | Opens the video in the Zebracat editor |
| `error` | Why it failed |

## Compatibility

Built with n8n's node CLI and tested on n8n 2.x. Needs Node.js 20.15 or later.

## Development

```
npm install
npm run lint
npm test
npm run dev   # n8n with this node loaded and hot reload
```

## Links

- [Zebracat](https://www.zebracat.ai/?utm_source=github&utm_medium=referral&utm_campaign=dev-listings): AI video generator
- [API docs](https://docs.zebracat.ai)
- [Zebracat API page](https://www.zebracat.ai/api?utm_source=github&utm_medium=referral&utm_campaign=dev-listings)
- [n8n community nodes](https://docs.n8n.io/integrations/#community-nodes)

## License

[MIT](LICENSE.md)
