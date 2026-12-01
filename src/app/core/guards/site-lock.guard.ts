import { CanMatchFn } from '@angular/router';
import { environment } from '../../../environments/environment';

/**
 * Returns true only when running a production build with siteLocked enabled.
 * Keeps local development unaffected while completely locking down production.
 */
export function isProductionSiteLocked(): boolean {
  return Boolean(environment.production && environment.siteLocked);
}

/** Matches locked/maintenance routes exclusively when production lock is active. */
export const isSiteLockedGuard: CanMatchFn = () => isProductionSiteLocked();

/** Blocks all storefront feature routes when production lock is active. */
export const isSiteUnlockedGuard: CanMatchFn = () => !isProductionSiteLocked();
