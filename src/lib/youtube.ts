/* Lê o link do YouTube (vídeo comum, youtu.be ou Shorts); qualquer outro endereço não é aceito */
export const youtubeVideoOf = (value?: string): { id: string; vertical: boolean } | null => {
  try {
    const url = new URL(String(value || '').trim());
    const host = url.hostname.replace(/^(www|m)\./, '');
    const parts = url.pathname.split('/').filter(Boolean);
    let id: string | null | undefined;
    if (host === 'youtu.be') id = parts[0];
    else if (host === 'youtube.com') id = ['shorts', 'embed', 'live'].includes(parts[0]) ? parts[1] : url.searchParams.get('v');
    return id && /^[\w-]{11}$/.test(id) ? { id, vertical: parts[0] === 'shorts' } : null;
  } catch {
    return null;
  }
};
