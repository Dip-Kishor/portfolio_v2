# Setup steps (no card needed)
1. wrangler.jsonc: replace PASTE_KV_ID_HERE with your KV namespace ID.
2. GitHub OAuth app: set Homepage URL to https://v2.dipkishor.com.np and Redirect URI to https://v2.dipkishor.com.np/auth/callback
3. git add -A ; git commit -m "GitHub login" ; git pull --rebase ; git push
4. GitHub repo > Settings > Pages: remove the custom domain and unpublish. Cloudflare DNS: delete any old "v2" record.
5. Workers & Pages > Create application > import the repository. Name: portfolio. Deploy command: npx wrangler deploy.
6. Worker > Settings > Variables and Secrets > Add. Type: Secret. Name: GITHUB_CLIENT_SECRET. Deploy.
7. Open https://v2.dipkishor.com.np/admin and sign in.
