import { inject } from '@angular/core';
import { CanMatchFn } from '@angular/router';
import { environment } from '../../../environments/environment';
import { SettingsService } from '../services/settings.service';

export function isProductionSiteLocked(): boolean {
  return Boolean(environment.siteLocked);
}

export const isSiteLockedGuard: CanMatchFn = () => {
  return inject(SettingsService).isSiteLocked;
};

export const isSiteUnlockedGuard: CanMatchFn = () => {
  return !inject(SettingsService).isSiteLocked;
};
