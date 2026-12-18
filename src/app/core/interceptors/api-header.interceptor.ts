import { Injectable, Injector } from '@angular/core';
import {
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpInterceptor,
} from '@angular/common/http';
import { Observable } from 'rxjs';
import { LanguageService } from '../services/language.service';

/**
 * Attaches standard request headers to every outgoing HTTP call:
 *   • Content-Type: application/json
 *   • Accept-Language: active language ('ar' | 'en')
 *
 * Uses lazy Injector lookup for LanguageService to avoid circular DI during HttpClient init.
 */
@Injectable()
export class ApiHeaderInterceptor implements HttpInterceptor {
  constructor(private readonly injector: Injector) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const hasContentType = req.headers.has('Content-Type');
    let lang = 'ar';
    try {
      lang = this.injector.get(LanguageService).currentLang || 'ar';
    } catch {
      lang = 'ar';
    }

    const cloned = req.clone({
      setHeaders: {
        ...(hasContentType ? {} : { 'Content-Type': 'application/json' }),
        'Accept-Language': lang,
      },
    });

    return next.handle(cloned);
  }
}
