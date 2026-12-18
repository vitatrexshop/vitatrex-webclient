import { Injectable, Injector, isDevMode } from '@angular/core';
import {
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpInterceptor,
  HttpErrorResponse,
} from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { TranslateService } from '@ngx-translate/core';
import { ToastService } from '../services/toast.service';
import { ApiErrorResponse } from '../models/api-response.model';

/**
 * Maps HTTP status codes to i18n keys.
 * Resolved lazily via Injector to avoid circular DI between HttpClient and TranslateService.
 */
const ERROR_KEY_BY_STATUS: Record<number, string> = {
  400: 'HTTP_ERRORS.E400',
  401: 'HTTP_ERRORS.E401',
  403: 'HTTP_ERRORS.E403',
  404: 'HTTP_ERRORS.E404',
  409: 'HTTP_ERRORS.E409',
  422: 'HTTP_ERRORS.E422',
  429: 'HTTP_ERRORS.E429',
  500: 'HTTP_ERRORS.E500',
  502: 'HTTP_ERRORS.E502',
  503: 'HTTP_ERRORS.E503',
};

const DEFAULT_ERROR_KEY = 'HTTP_ERRORS.DEFAULT';

@Injectable()
export class ErrorInterceptor implements HttpInterceptor {
  constructor(
    private readonly toastService: ToastService,
    private readonly injector: Injector
  ) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(req).pipe(
      catchError((error: HttpErrorResponse) => {
        const message = this.resolveMessage(error);
        this.toastService.show(message, 'error');

        // In production, suppress raw technical details from the console
        if (isDevMode()) {
          console.error('[ErrorInterceptor]', error);
        }

        return throwError(() => error);
      })
    );
  }

  private resolveMessage(error: HttpErrorResponse): string {
    const body = error.error as ApiErrorResponse | null;

    if (body?.message) {
      // If there are field-level validation errors, append the first one
      if (body.errors?.length) {
        const firstFieldError = body.errors[0].message;
        return `${body.message}: ${firstFieldError}`;
      }
      return body.message;
    }

    const key = ERROR_KEY_BY_STATUS[error.status] ?? DEFAULT_ERROR_KEY;
    return this.injector.get(TranslateService).instant(key);
  }
}
