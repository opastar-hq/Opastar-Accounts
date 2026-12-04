import { createSelfHostedBackendAdapter } from '../adapters/selfHosted/selfHostedAdapter';
import { IdentityPlatformContainer } from './ports/infrastructure';

let cachedContainer: IdentityPlatformContainer | null = null;

export function getActiveBackendProvider(): IdentityPlatformContainer {
  if (cachedContainer) {
    return cachedContainer;
  }

  cachedContainer = createSelfHostedBackendAdapter(import.meta.env.VITE_API_BASE_URL);
  return cachedContainer;
}
