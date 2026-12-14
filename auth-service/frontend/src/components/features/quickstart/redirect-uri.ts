const exampleCallback = 'https://your-app.example.com/auth/callback';

const isLocalHost = (host: string) =>
  host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '[::1]';

export function chooseGuideRedirectUri(allowedUris: string[] = [], authHost: string) {
  const localGuide = isLocalHost(authHost);
  const uri = allowedUris.find((value) => {
    try {
      const parsed = new URL(value);
      return parsed.pathname === '/auth/callback' &&
        (localGuide || (parsed.protocol === 'https:' && !isLocalHost(parsed.hostname)));
    } catch {
      return false;
    }
  });

  return uri ? { uri, isExample: false } : { uri: exampleCallback, isExample: true };
}
