import { getActiveBackendProvider } from '../core/provider';
import { IdentityPlatformContainer } from '../core/ports/infrastructure';

export function useBackend(): IdentityPlatformContainer {
  return getActiveBackendProvider();
}
