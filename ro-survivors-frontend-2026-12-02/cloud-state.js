// A different account or a browser with no baseline must choose a direction first.
export function direction(base, localHash, remoteRevision, hasCharacters) {
  if (!base) return "choose";
  if (remoteRevision < base.revision || remoteRevision === 0) return "choose";
  const dirty = base.hash !== localHash;
  if (remoteRevision !== base.revision) return dirty ? "conflict" : "download";
  return !dirty ? "same" : hasCharacters ? "upload" : "choose";
}

export async function fingerprint(save) {
  const data = Object.fromEntries(Object.entries(save.data).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0));
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
