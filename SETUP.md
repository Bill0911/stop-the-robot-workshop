# Setup

## You need

- [Node.js](https://nodejs.org) 22.9 or newer (check with `node -v`). There are no packages to install.
- An API key for the chat, from [OpenRouter](https://openrouter.ai) or the service you set in `LLM_BASE_URL`.
- Only to let other devices join: [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/).

## Steps

1. Get the code:

   ```sh
   git clone https://github.com/Bill0911/stop-the-robot-workshop.git
   cd stop-the-robot-workshop
   ```

2. Copy the settings template (`copy` instead of `cp` in the Windows command prompt):

   ```sh
   cp .env.example .env
   ```

3. In `.env`, set `WORKSHOP_CODE` (what players type to join), `ADMIN_KEY` (make it long) and `LLM_API_KEY`.
   Never commit `.env`.

4. Start the game:

   ```sh
   npm start
   ```

5. Play at http://localhost:8788. The host screen is http://localhost:8788/admin.

To let players join from their own devices, keep the game running and start this in a second terminal:

```sh
cloudflared tunnel --url http://localhost:8788
```

Then paste the `https://` link it prints into the host screen and press "Make QR code".

## Check it works

`npm test` runs the tests. When the game starts, the terminal should say `Chat:  live`. If it says `OFF`,
`LLM_API_KEY` is missing from `.env`.

For the rules, scoring and how to run a session, see [README.md](README.md).
