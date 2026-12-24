import { requestContext } from '@/lib/api/trainer2/access';
import { DraftAccessError } from '@/lib/api/trainer2/principal';
import { readTrainingEvidence, selection } from '@/lib/api/trainer2/training-evidence';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' };
  const query = new URL(request.url).searchParams;
  const selected = selection.safeParse(query.get('mode') === 'latest' ? 'latest' : query.has('plan') ? { planId: query.get('plan') } : query.getAll('id'));
  if (!selected.success) return Response.json({ error: 'INVALID_SELECTION' }, { headers, status: 400 });
  try {
    const { db, principal } = await requestContext(request, 'read', false);
    return Response.json(await readTrainingEvidence(db, principal, selected.data), { headers });
  } catch (error) {
    return Response.json({ error: 'EVIDENCE_UNAVAILABLE' }, { headers, status: error instanceof DraftAccessError ? 403 : 503 });
  }
}
