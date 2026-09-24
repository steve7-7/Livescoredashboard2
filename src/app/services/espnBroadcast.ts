// Broadcast names are optional on ESPN competitions. Scoreboard and summary
// payloads use the same shapes; keep the published listing when either source
// has it, without guessing a channel from the league or match location.

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function publishedEspnBroadcast(competition: unknown): string | undefined {
  const comp = record(competition);
  if (!comp) return undefined;
  const names: string[] = [];
  const add = (value: unknown) => {
    if (typeof value !== 'string') return;
    const name = value.trim();
    if (name && !names.includes(name)) names.push(name);
  };

  for (const item of Array.isArray(comp.broadcasts) ? comp.broadcasts : []) {
    const broadcast = record(item);
    if (!broadcast) continue;
    if (Array.isArray(broadcast.names)) broadcast.names.forEach(add);
    add(broadcast.text);
  }

  // ESPN sometimes supplies only geoBroadcasts. These are provider listings,
  // not a guarantee that a channel is available in the viewer's region.
  if (names.length === 0) {
    for (const item of Array.isArray(comp.geoBroadcasts) ? comp.geoBroadcasts : []) {
      const media = record(record(item)?.media);
      if (media) add(media.shortName || media.displayName);
    }
  }
  return names.length ? names.join(', ') : undefined;
}
