import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiSend } from '../../lib/api';
import { Button, Card, Input } from '../ui';

type Row = { uid: number; username: string; state: string };
export function CommunityMembershipAdmin({ fid }: { fid: number }) {
  const qc = useQueryClient();
  const queryKey = ['admin', 'community-memberships', fid];
  const path = `/api/admin/forums/${fid}/memberships`;
  const q = useQuery({ queryKey, queryFn: () => apiGet<{ enabled: boolean; active: boolean; list: Row[] }>(path) });
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!q.data?.enabled) return null;
  async function send(suffix: string, body: unknown) {
    setBusy(true);
    setError('');
    try {
      await apiSend('POST', path + suffix, body);
      if (suffix === '/invite') setUsername('');
      await qc.invalidateQueries({ queryKey });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update membership.');
    } finally {
      setBusy(false);
    }
  }
  const action = (uid: number, value: string, label: string) => (
    <Button variant="default" disabled={busy} onClick={() => void send(`/${uid}`, { action: value })}>{label}</Button>
  );
  return (
    <Card>
      <h3 className="mb-2 font-medium">Community membership (pilot)</h3>
      {error && <p role="alert" className="mb-2 text-sm text-destructive">{error}</p>}
      {!q.data.active ? (
        <>
          <p className="mb-2 text-sm">Only for a new empty closed community. This makes its name visible to eligible signed-in users for membership requests.</p>
          <Button variant="default" disabled={busy} onClick={() => void send('/enable', {})}>Enable membership pilot</Button>
        </>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label htmlFor="membership-username">Registered username</label>
            <Input id="membership-username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Exact public username" />
            <Button variant="default" disabled={busy || !username.trim()} onClick={() => void send('/invite', { username: username.trim() })}>Invite to join</Button>
          </div>
          <div className="space-y-2">
            {q.data.list.map((row) => (
              <div key={row.uid} className="flex flex-wrap items-center gap-2 border-t border-line pt-2">
                <span className="font-medium">{row.username}</span>
                <span className="text-sm text-muted-2">{row.state}</span>
                {row.state === 'requested' && <>{action(row.uid,'approve','Approve')}{action(row.uid,'reject','Reject')}</>}
                {row.state === 'invited' && action(row.uid,'cancel','Cancel invitation')}
                {row.state === 'active' && action(row.uid,'remove','Remove member')}
              </div>
            ))}
            {!q.data.list.length && <p className="text-sm text-muted-2">No requests or invitations yet.</p>}
          </div>
        </>
      )}
    </Card>
  );
}
