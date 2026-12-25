export async function api(method, url, body) {
  let res;
  try {
    res = await fetch(`/api${url}`, { method, headers: { 'content-type': 'application/json', 'x-app': 'calc' }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error('The server cannot be reached. Check that it is running.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || (res.status >= 500 ? 'The server cannot be reached. Check that it is running.' : `Request failed (${res.status}).`));
    error.status = res.status;
    error.details = data.details;
    throw error;
  }
  return data;
}

export function download(name, content, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
