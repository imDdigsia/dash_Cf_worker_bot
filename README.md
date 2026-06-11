# Cloudflare DNS Telegram Bot

A Telegram bot for managing Cloudflare DNS records. Runs on Cloudflare Workers with KV storage.

## Features

- Authenticate by Telegram user ID whitelist (KV-backed)
- List all Cloudflare zones
- View, create, edit, delete DNS records
- Toggle Cloudflare proxy (orange cloud) on/off
- Search records by name
- Supports: A, AAAA, CNAME, TXT, MX, NS, SRV
- Paginated record lists
- Clean Telegram inline keyboard UI

## Project Structure

```
├── src/
│   ├── index.js        # Worker entry, routing, session state
│   ├── telegram.js     # Telegram Bot API client
│   ├── cloudflare.js   # Cloudflare REST API client
│   ├── auth.js         # User authorization via KV
│   ├── menus.js        # Inline keyboard builders
│   └── validators.js   # DNS record input validation
├── wrangler.jsonc      # Wrangler configuration
└── README.md           # This file
```

## Prerequisites

- [Node.js](https://nodejs.org/) 18+
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/)
- A [Cloudflare](https://cloudflare.com) account
- A Telegram bot token from [@BotFather](https://t.me/BotFather)
- A Cloudflare API Token with **DNS:Edit** permission

## Setup

### 1. Install Wrangler

```bash
npm install -g wrangler
```

### 2. Login to Cloudflare

```bash
wrangler login
```

### 3. Create KV Namespaces

```bash
wrangler kv namespace create AUTHORIZED_USERS
```

Copy the returned ID. Then create the second namespace:

```bash
wrangler kv namespace create CONFIG
```

Copy the returned ID. Then create preview namespaces (for `wrangler dev`):

```bash
wrangler kv namespace create AUTHORIZED_USERS --preview
wrangler kv namespace create CONFIG --preview
```

### 4. Update wrangler.jsonc

Replace the placeholder IDs in `wrangler.jsonc` with the actual IDs from the previous step:

```json
"kv_namespaces": [
  {
    "binding": "AUTHORIZED_USERS",
    "id": "<ACTUAL_AUTHORIZED_USERS_ID>",
    "preview_id": "<ACTUAL_AUTHORIZED_USERS_PREVIEW_ID>"
  },
  {
    "binding": "CONFIG",
    "id": "<ACTUAL_CONFIG_ID>",
    "preview_id": "<ACTUAL_CONFIG_PREVIEW_ID>"
  }
]
```

### 5. Set Secrets

```bash
echo "<YOUR_TELEGRAM_BOT_TOKEN>" | wrangler secret put TELEGRAM_BOT_TOKEN
echo "<YOUR_CLOUDFLARE_API_TOKEN>" | wrangler secret put CF_API_TOKEN
```

### 6. Add Yourself as Authorized User

After deploying, add your Telegram user ID to the whitelist:

```bash
wrangler kv key put --binding=AUTHORIZED_USERS --preview false "allowed_users" '[5077142734]'
```

Replace `<YOUR_TELEGRAM_USER_ID>` with your numeric Telegram ID. You can get it from [@userinfobot](https://t.me/userinfobot).

To add multiple users:

```bash
wrangler kv key put --binding=AUTHORIZED_USERS --preview false "allowed_users" '[111111,222222,333333]'
```

### 7. Set Webhook

Deploy first, then configure the webhook URL. The URL will be:

```
https://cloudflare-dns-bot.<YOUR_CLOUDFLARE_SUBDOMAIN>.workers.dev/webhook
```

Set the webhook:

```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://cloudflare-dns-bot.<YOUR_CLOUDFLARE_SUBDOMAIN>.workers.dev/webhook"
```

Verify the webhook:

```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getWebhookInfo"
```

## Deployment

### Deploy to Cloudflare Workers

```bash
wrangler deploy
```

### Local Development

```bash
wrangler dev
```

Then use a tunnel (e.g., `cloudflared tunnel`) or set the webhook to your local URL.

## Commands

| Command | Description |
|---------|-------------|
| `/start` | Show main menu |
| `/listzones` | List all zones |

## Usage Flow

1. Start the bot with `/start`
2. Tap **List Zones** to see your Cloudflare zones
3. Tap a zone to see available actions
4. **View Records** - browse paginated DNS records
5. **Create Record** - select type, enter name, content, TTL
6. Tap a record to see details and actions (Edit, Delete, Toggle Proxy)
7. **Search Records** - filter records by name

## Record Types Supported

| Type | Content Format | Example |
|------|---------------|---------|
| A    | IPv4 address  | `192.0.2.1` |
| AAAA | IPv6 address  | `2001:db8::1` |
| CNAME| Hostname      | `example.com` |
| TXT  | Text          | `v=spf1 include:_spf.google.com ~all` |
| MX   | Hostname      | `mail.example.com` |
| NS   | Hostname      | `ns1.example.com` |
| SRV  | `prio weight port target` | `10 5 5060 sip.example.com` |

## Cloudflare API Token Permissions

The API Token requires these permissions:

| Permission | Scope |
|------------|-------|
| Zone / DNS / Edit | All zones |
| Zone / Zone / Read | All zones |

## Troubleshooting

**Webhook returns 404**: Ensure the worker route includes `/webhook` or update the webhook URL.

**Unauthorized message**: Add your Telegram user ID to the KV whitelist (see step 6 above).

**API errors**: Verify your CF_API_TOKEN has the correct permissions and has not expired.

**Webhook not working**: Use `getWebhookInfo` to check for errors, then re-set the webhook.