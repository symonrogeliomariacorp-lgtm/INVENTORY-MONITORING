export async function apiRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const performFetch = () =>
    fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

  let response = await performFetch();
  if (response.status === 404 || response.status === 502 || response.status === 503) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    response = await performFetch();
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof (data as {error?: string}).error === 'string'
        ? (data as {error: string}).error
        : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function downloadAuthorizedBackup(backupId: string, token: string): Promise<void> {
  const response = await fetch(`/api/backups/${encodeURIComponent(backupId)}/download`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error((err as {error?: string}).error || 'Failed to download backup file.');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fc-home-center-${backupId}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
