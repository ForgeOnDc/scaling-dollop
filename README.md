# LMS-FORUM

Cloudflare Worker + D1 + R2 forum for Lady Manners School.

## Deploy
```
npm install -g wrangler
wrangler login
wrangler d1 create lms_forum_db        # copy the database_id into wrangler.toml
wrangler r2 bucket create lms-forum-media
wrangler d1 execute lms_forum_db --remote --file=schema.sql
wrangler deploy
```

Owner account is created automatically on first request:
- username: `David`
- password: `INTB-XAG6-CQH9-5T53`

To run with `cloudflared` locally: `wrangler dev` then `cloudflared tunnel --url http://localhost:8787`.
