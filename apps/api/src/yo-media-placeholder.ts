// UI reservation only. Do not add a file input, upload action, or remote URL
// before safe storage, authorization, content moderation and limits exist.
export function mediaPlaceholder(kind: 'attachments' | 'community-photo'): string {
  const button = (label: string) => '<button type="button" class="secondary" disabled style="cursor:not-allowed;opacity:.65">'+label+'</button>';
  const controls = kind === 'community-photo'
    ? button('🖼️ Ավելացնել գլխավոր նկար')
    : button('📎 Կցել ֆայլ') + button('🖼️ Կցել նկար');
  return '<div role="group" aria-label="'+(kind === 'community-photo'?'Համայնքի գլխավոր նկար':'Կցորդներ')+'" style="margin:12px 0"><div style="display:flex;flex-wrap:wrap;gap:8px">'+controls+'</div><p><small>Ֆայլերի և նկարների բեռնումը առայժմ չի սպասարկվում։</small></p></div>';
}
