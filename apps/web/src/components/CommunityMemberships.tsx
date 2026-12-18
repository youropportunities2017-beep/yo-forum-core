import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { apiGet, apiSend } from '../lib/api';
import { useAuth } from '../store/auth';

type Row = { fid: number; name: string; brief: string; state: string | null };

export function CommunityMemberships() {
  const me = useAuth((s) => s.me);
  const refresh = useAuth((s) => s.refresh);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const queryKey = ['my-community-memberships', me?.uid];
  const query = useQuery({
    queryKey,
    queryFn: () => apiGet<{ enabled: boolean; list: Row[] }>('/api/my/community-memberships'),
    enabled: Boolean(me && me.gid >= 100),
  });
  if (!me || me.gid < 100 || !query.data?.enabled) return null;
  async function action(fid: number, value: string) {
    setBusy(true);
    setError('');
    try {
      await apiSend('POST', `/api/my/community-memberships/${fid}`, { action: value });
      await qc.invalidateQueries({ queryKey });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update membership.');
    } finally {
      setBusy(false);
    }
  }
  const button = (fid: number, value: string, label: string) => (
    <button type="button" disabled={busy} onClick={() => void action(fid, value)} className="rounded border border-brand px-3 py-1 text-sm text-brand disabled:opacity-50">{label}</button>
  );
  return (
    <section className="zh-card mb-4 space-y-3 p-4">
      <h2 className="font-medium">Community memberships</h2>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!query.data.list.length && <p className="text-sm text-muted-2">No communities are accepting membership requests.</p>}
      {query.data.list.map((item) => (
        <div key={item.fid} className="space-y-2 border-t border-zh-line pt-3">
          <p className="font-medium">{item.name}</p>
          {item.brief && <p className="text-sm text-muted-2">{item.brief}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {item.state === null && button(item.fid, 'request', 'Request to join')}
            {item.state === 'invited' && <><span>Invitation received</span>{button(item.fid, 'accept', 'Accept')}{button(item.fid, 'decline', 'Decline')}</>}
            {item.state === 'requested' && <><span>Awaiting approval</span>{button(item.fid, 'cancel', 'Withdraw request')}</>}
            {item.state === 'active' && <><Link className="text-brand underline" to={`/forum/${item.fid}`}>Open community</Link>{button(item.fid, 'leave', 'Leave')}</>}
            {item.state && !['invited', 'requested', 'active'].includes(item.state) && <span className="text-sm text-muted-2">{item.state}</span>}
          </div>
        </div>
      ))}
    </section>
  );
}
