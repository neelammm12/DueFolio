export async function requestApi(path, { method = 'GET', body, signal } = {}) {
  let response
  try {
    response = await fetch('/api/' + path, {
      method, signal, credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Could not reach the server. Check your connection and try again.')
  }

  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const error = new Error(data?.error || 'The server could not complete this request. Try again.')
    error.status = response.status
    error.data = data
    throw error
  }
  return data
}
