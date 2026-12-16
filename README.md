# n8n-nodes-zebracat

The [Zebracat](https://www.zebracat.ai/?utm_source=github&utm_medium=referral&utm_campaign=dev-listings) node for [n8n](https://n8n.io). Zebracat is an AI video generator with an API: give it an idea, a script or a link to an article, and it plans a short video with voiceover and captions, tells you the price, and makes it once you say yes. With this node, text to video becomes one step in any n8n workflow, so you can run faceless YouTube Shorts, TikTok and Reels channels on autopilot, turn new blog posts into videos, or make a video for every product in a sheet.

API reference: [docs.zebracat.ai](https://docs.zebracat.ai)

## Install

The node is coming to npm and the n8n community nodes list soon. Until then, self-hosted n8n can install it from GitHub by hand (Node.js 20 or newer):

```bash
cd ~
git clone https://github.com/zebracatai/n8n-nodes-zebracat.git
cd n8n-nodes-zebracat && npm ci && npm run build && npm pack
mkdir -p ~/.n8n/nodes && cd ~/.n8n/nodes
npm install ~/n8n-nodes-zebracat/n8n-nodes-zebracat-*.tgz
```

Restart n8n and search the nodes panel for **Zebracat**. In Docker, the nodes folder is `/home/node/.n8n/nodes` inside the container. n8n's [manual install guide](https://docs.n8n.io/integrations/community-nodes/installation/manual-install/) has the details.

## Credentials

1. Sign in to Zebracat and open the [Developers page](https://studio.zebracat.ai/developers).
2. Make an API key. It starts with `sk-`.
3. In n8n, add a **Zebracat API** credential and paste the key.

Videos made with a key are paid from the API balance on the Developers page. Planning and quotes are free.

## Operations

The **Zebracat** node works on videos:

| Operation | What it does | Spends money? |
|---|---|---|
| Create | Plans a video from an idea, your script, or a link. Options: shape (9:16, 16:9, 1:1), length, kind of footage, spoken language, quality, voice. | No |
| Quote | The exact price of a planned video, or an estimate for a brief before anything is created. | No |
| Generate | Makes a planned video, only if the exact price is known, your balance covers it, and it is at or under the price limit you set. | Yes, up to your limit |
| Get | The video's stage, plan, price and, once made, the MP4 link and the link to open it in the Zebracat editor. | No |
| Wait | Checks the video until the plan is ready or the MP4 is finished, then passes it on. | No |

The **Zebracat Trigger** node starts a workflow when a video's plan is ready, the plan has a question, a video starts, finishes or fails, or your API balance runs low. n8n registers its webhook with Zebracat when you activate the workflow and removes it when you deactivate it. Every delivery's signature is checked.

The node can also be used as a tool by n8n's AI Agent.

## Example workflow

A video from every new row in a sheet, posted only after the price is checked:

1. **Google Sheets Trigger**: a new row with a topic.
2. **Zebracat > Create**: brief `{{ $json.topic }}`, shape vertical, 30 seconds.
3. **Zebracat > Wait**: until the plan is ready.
4. **Zebracat > Generate**: price limit 3 (US dollars).
5. **Zebracat > Wait**: until the video is finished.
6. Send `videoUrl` wherever it should go: Slack, Drive, YouTube.

To keep a person in the loop, put an approval step (Slack, email or a form) between Wait and Generate, and show the plan's `title` and `priceUsd`.

## Output

Create, Get, Generate and Wait return one flat item per video:

| Field | Meaning |
|---|---|
| `id` | The video ID. Pass it to Quote, Generate, Get and Wait. |
| `phase` | `planning`, `needs_input`, `plan_ready`, `generating`, `rendering`, `completed`, `failed` or `cancelled` |
| `title`, `seconds`, `mediaType`, `language` | The plan |
| `planVersion` | The plan version that Generate films |
| `priceUsd`, `priceCredits`, `priceExplained`, `balanceCoversPrice` | The price, once the plan is ready |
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
