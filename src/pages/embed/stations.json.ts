import type { APIRoute } from 'astro';
import { buildStationsPayload } from '../../lib/embed/payload';

export const prerender = true;

export const GET: APIRoute = () =>
  new Response(JSON.stringify(buildStationsPayload()), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=300',
    },
  });
