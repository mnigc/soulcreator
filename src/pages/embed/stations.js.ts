import type { APIRoute } from 'astro';
import widgetSource from '../../lib/embed/widget.js?raw';
import { buildStationsPayload } from '../../lib/embed/payload';

export const prerender = true;

export const GET: APIRoute = () => {
  const code = widgetSource.replace('__EM_STATIONS_FALLBACK__', JSON.stringify(buildStationsPayload()));
  return new Response(code, {
    headers: {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
