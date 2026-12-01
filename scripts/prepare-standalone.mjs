import { cp } from 'node:fs/promises';

// Serve the built browser assets locally; no CDN is used on the room's server.
await cp('.next/static', '.next/standalone/.next/static', { recursive: true });
