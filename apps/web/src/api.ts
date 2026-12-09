import type { AppType } from '@ignite/api';
import { hc } from 'hono/client';

export const api = hc<AppType>(window.location.origin).api;
