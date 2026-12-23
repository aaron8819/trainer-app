import { requestContext } from '@/lib/api/trainer2/access';
import { DraftAccessError } from '@/lib/api/trainer2/principal';
import { trainingExport } from '@/lib/api/trainer2/training-export';

export const runtime = 'nodejs';
export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' };
  try {
    const { db, principal } = await requestContext(request, 'read', false);
    const data = await trainingExport(db, principal);
    return Response.json(data, { headers: { ...headers,
      'Content-Disposition': 'attachment; filename="trainer2-training-v1.json"',
      'X-Content-Type-Options': 'nosniff' } });
  } catch (error) {
    return Response.json({ error: 'EXPORT_UNAVAILABLE' }, { status: error instanceof DraftAccessError ? 403 : 503, headers });
  }
}
